# Kvit — совместный учёт расходов

Веб-сервис для учёта общих расходов в поездках и компаниях: сбор трат (деление поровну и вручную), прозрачный расчёт балансов, упрощение переводов и фиксация возвратов долга.

- **Живой сервис:** https://kvit.cupworks.dev
- **Репозиторий:** https://github.com/shifttops/kvit

### Как попасть в тестовую группу «Поездка в Минск»

Тестовая группа с вымышленными участниками (**Саша**, **Петя**, **Дима**) и расходами из примера задания (`Ужин 6 000 ₽`, `Билеты 6 000 ₽`, `Такси 1 500 ₽`, итог `13 500 ₽`, 1 перевод `Дима → Пете 2 000 ₽`) предзаполняется при старте сервера:

1. **В один клик (рекомендуется):** откройте https://kvit.cupworks.dev и нажмите **«Войти как Саша (демо)»** → откройте группу **«Поездка в Минск»**.
2. **Через собственную регистрацию и приглашение:** зарегистрируйте новый аккаунт на `/register` и откройте инвайт-ссылку `https://kvit.cupworks.dev/invite/minsk-trip-demo-2026`.

---

## 01. Запуск, БД, тесты и размещение

### Локальный запуск всего стека в Docker

```bash
git clone https://github.com/shifttops/kvit.git
cd kvit
cp .env.example .env
docker compose up --build
```

Сервис откроется на `http://localhost:8088` (Nginx проксирует `/` → Next.js и `/api/*` → NestJS, включая real-time SSE). При старте `api` автоматически прогоняет 9 TypeORM-миграций и (при `SEED_DEMO=true`) идемпотентный демо-сид (`seed-demo.js`) под ролью-владельцем (`MIGRATION_DATABASE_URL`, `kvit`), после чего удаляет её из окружения (`unset MIGRATION_DATABASE_URL DB_APP_PASSWORD`) и запускает сервер под ограниченной least-privilege ролью `kvit_app` (`NOSUPERUSER NOBYPASSRLS`).

### Локальная разработка и тесты

Требуется Node.js 22+, `pnpm`, а также PostgreSQL (`127.0.0.1:5440`) и Redis (`127.0.0.1:6394`):

```bash
docker compose up -d postgres redis
pnpm install
pnpm migration:run
pnpm seed:demo

# Юнит-тесты расчётного ядра и пограничных случаев
pnpm --filter @kvit/api test

# Интеграционные и E2E-тесты: права доступа, CSRF, Минск + прямой SQL-тест Postgres RLS
pnpm --filter @kvit/api test:e2e

# Проверка типов, линтера и сборки обоих приложений
pnpm typecheck && pnpm lint && pnpm build
```

### Конфигурация и размещение

- Пример конфигурации без секретов — в [`.env.example`](.env.example). Реальный `.env` в `.gitignore` и никогда не попадает в репозиторий.
- **Продуктовое размещение:** выделенный VPS (Docker Compose [`compose.prod.yaml`](compose.prod.yaml): `postgres:16-alpine` с persistent volume, `redis:7-alpine` с `--requirepass`, `kvit-api`, `kvit-web`, внутренний `nginx:1.27-alpine` на `127.0.0.1`), перед контейнерами — Traefik v3 с HTTPS/HSTS (Cloudflare Origin Certificate) и DNS на `kvit.cupworks.dev` через Cloudflare (Full strict HTTPS). `/api/v1/health` (`@SkipThrottle()`) проверяет одновременно PostgreSQL и Redis (`503` при деградации любого из них).

---

## 02. Архитектура и стек

- **Монорепозиторий:** `pnpm` workspace с двумя изолированными приложениями:
  - `apps/api` — **NestJS 11 + TypeORM + PostgreSQL 16 + Redis 7 (`ioredis`)**. Строго `synchronize: false`; схема ведётся через **9 миграций** в [`apps/api/src/database/migrations/`](apps/api/src/database/migrations/) (1 таблица = 1 миграция + 3 миграции безопасности RLS: [`EnableGroupRls`](apps/api/src/database/migrations/1735460007000-EnableGroupRls.ts), [`HardenRlsAndPrivileges`](apps/api/src/database/migrations/1735460008000-HardenRlsAndPrivileges.ts) и [`InvitePreviewMembership`](apps/api/src/database/migrations/1735460009000-InvitePreviewMembership.ts)). Бизнес-логика разделена на модульные сервисы: `GroupsService` (список `GET /api/v1/groups` агрегируется одним SQL CTE с `SUM`/`COUNT` в Postgres без загрузки истории в память Node), `ExpensesService` (row-level lock `FOR UPDATE` при редактировании), `SettlementsService`, `InvitesService` и `GroupEventsService` (real-time SSE поверх Redis Pub/Sub для мгновенных обновлений у всех участников группы).
  - `apps/web` — **Next.js 15 (App Router) + TypeScript + Tailwind CSS 4 + shadcn/ui** по Feature-Sliced Design (`app → widgets → features → entities → shared`), TanStack Query + React Hook Form + Zod + `RequireAuthGate`/`GuestOnlyGate`.
- **Схема данных, RLS и API:** [`docs/architecture/overview.md`](docs/architecture/overview.md), [`docs/api/contract.md`](docs/api/contract.md), [`docs/knowledge/002-rls-and-redis-sessions.md`](docs/knowledge/002-rls-and-redis-sessions.md).

```
Форма расхода (₽ → копейки)
  → Nginx (same-origin /api/v1/*, CSP, X-Frame-Options: DENY)
  → CSRF Guard (Origin, Sec-Fetch-Site, JSON Content-Type) + RedisThrottlerStorage (Lua)
  → AuthGuard (Redis O(1) kvit:sess:<sha256>) + GroupMemberGuard (anti-IDOR) + ValidationPipe
  → ExpensesService.addExpense → RlsContextService.runAsUser (SET LOCAL app.current_user_id)
  → Postgres TX под ролью kvit_app (ENABLE + FORCE RLS): INSERT expenses + expense_shares
  → После COMMIT: GroupEventsService публикует zero-PII событие в Redis Pub/Sub → SSE обновляет всех подключённых участников
  → GET /groups/:id → calculateGroupSummary (а список GET /groups считается SQL CTE в Postgres)
```

### Рассмотренная альтернатива и выбор

Рассматривал **монолит на Next.js (Route Handlers / Server Actions + Prisma)** — он быстрее собирается в один контейнер. Выбрал **раздельный NestJS API + Next.js FSD** за единым Nginx по трём причинам: чёткая граница доменной логики, Guards/DTO и RLS-контекста отдельно от UI, удобное E2E-тестирование HTTP API и Postgres RLS через Supertest/TypeORM и готовность подключить мобильный клиент или Telegram Mini App к тому же `/api/v1/*` контракту.

---

## 03. Расчёты, допущения и безопасность

### Расчёты и упрощение переводов ([`balance-calculator.ts`](apps/api/src/ledger/balance-calculator.ts))

- **Целые копейки:** все суммы хранятся и считаются в `INTEGER` копейках (`100 = 1 ₽`), без `float`. Инвариант: сумма долей расхода всегда равна сумме расхода, сумма балансов группы всегда равна `0`.
- **Равное деление с остатком:** `floor(total / N)` и `+1` копейка первым `total % N` участникам, отсортированным по `userId` (детерминированно, без «потерянных» копеек — например, `100 ₽ / 3 → 33.34 / 33.33 / 33.33`).
- **Упрощение долгов:** для каждого участника считается `net = paid - share + settledOut - settledIn`. В фазе 1 схлопываются точные пары `должник X ↔ кредитор X`, в фазе 2 жадно сводятся крупнейший должник и крупнейший кредитор (не более `N − 1` переводов).
- **Возвраты долга:** запись в `settlements` обновляет балансы и историю операций, но **не меняет** общую сумму расходов группы.
- **Допущения:** одна валюта (`₽`), возврат долга может отметить любой участник группы (с фиксацией автора `recordedByUserId`), редактировать/удалять расход может его автор или создатель группы, менять настройки группы и сбрасывать инвайт-ссылку — только создатель.

### Безопасность (Defense-in-Depth) и как проверили

- **Аутентификация и Redis-сессии:** пароли хэшируются через Node `crypto.scrypt` (`N=32768`) + случайная соль + `timingSafeEqual` (с dummy-проверкой при несуществующем email и единым текстом ошибки). Токены сессий (32 байта) хранятся в **Redis 7** (`--requirepass` в prod) под ключом `kvit:sess:<sha256>` с нативным TTL и выдаются в `HttpOnly; SameSite=Lax; Secure` cookie; при повторном входе/регистрации старая сессия отзывается (защита от session fixation), нестроковые `j:`-cookie игнорируются, а `ENABLE_DEMO_LOGIN` по умолчанию отключён в production.
- **Изоляция групп на уровне приложения и БД (`FORCE RLS` + least-privilege):** поверх `GroupMemberGuard` на всех 5 групповых таблицах (`groups`, `group_members`, `expenses`, `expense_shares`, `settlements`) включены `ENABLE` и `FORCE ROW LEVEL SECURITY`, гранулярные политики по владельцу/автору/членству и `BEFORE UPDATE`-триггеры неизменяемости ключевых колонок (`42501`). Runtime API работает от least-privilege роли `kvit_app` (`NOSUPERUSER NOBYPASSRLS`), каждый запрос выполняется внутри `RlsContextService.runAsUser` (`SET LOCAL app.current_user_id`), а `RlsStartupCheckService` проверяет роль, отсутствие владения таблицами/привилегированных ролей, `FORCE RLS` и политики при запуске (fail-closed в prod и при `ENFORCE_RLS_ROLE=true`). Предпросмотр и вступление по инвайту идут через `SECURITY DEFINER`-функции `kvit_preview_invite` (гостям и посторонним отдаёт только `{ name, description, memberCount, alreadyMember: false }` без `groupId`, а текущему участнику — `alreadyMember: true` + `groupId`) и 1-аргументную `kvit_join_by_invite(text)` с привязкой к `app.current_user_id`; `GroupDetailDto.members` не раскрывает `email` участников. SSE-стримы `/api/v1/groups/:groupId/events` также защищены `GroupMemberGuard`, публикуют только zero-PII сигнал инвалидации и перепроверяют Redis-сессию на каждом heartbeat.
- **Периметр и конкурентность:** `PATCH /expenses/:id` берёт строчную блокировку `FOR UPDATE` (`pessimistic_write`) перед перезаписью долей; мутирующие cookie-запросы требуют валидный `Origin` или `Sec-Fetch-Site: same-origin`, отклоняют `cross-site`/`same-site`/чужой `Origin` (`403`) и любой `Content-Type` кроме `application/json` (`415`); распределённый rate limiting реализован в [`RedisThrottlerStorage`](apps/api/src/redis/redis-throttler.storage.ts) через атомарный Lua-скрипт (`@SkipThrottle()` на `/health`); включены `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`), `helmet`, `Cache-Control: no-store` на `/api/`, `Content-Security-Policy` + `X-Frame-Options: DENY` в Nginx и HSTS в Traefik.
- **Проверка:** 50 юнит-тестов (`balance-calculator.spec.ts`, `group-events.service.spec.ts`, `crypto.util.spec.ts`, `auth.service.spec.ts`, `health.controller.spec.ts`, `http-exception.filter.spec.ts`, `redis-throttler.storage.spec.ts`), 14 интеграционных HTTP/security/SSE/RLS тестов ([`access-control.spec.ts`](apps/api/test/access-control.spec.ts) — `401`, `403` IDOR, `400` подмена участника и `name: null`, CSRF `403`/`415`, `j:`-cookie, жизненный цикл auth/logout, отсутствие `email` и `groupId` у чужих, живой SSE-стриминг, сценарий Минска и SQL-агрегация списка; [`rls-isolation.spec.ts`](apps/api/test/rls-isolation.spec.ts) — подтверждает `0` строк для постороннего/невалидного UUID, запрет мутаций для обычного участника, `42501` на триггеры неизменяемости, RLS `WITH CHECK` и least-privilege гранты).
- **Что доработать для полноценного прода:** подтверждение email и сброс пароля, аудит-лог изменений расходов, автоматические шифрованные 3-2-1 бэкапы Postgres с restore drills, отказоустойчивый Redis (Sentinel/Cluster).

---

## 04. Масштабирование до 100 000 DAU

- **Оценка нагрузки:** 100 000 DAU × ~15 запросов/день ≈ 1.5 млн запросов/сутки (~17 RPS в среднем, **~150–250 RPS** в пике вечером пятницы/воскресенья, чтение/запись ≈ 85/15). При ~3 расходах на активного пользователя в неделю база прирастёт примерно на 40–50 млн строк `expenses + expense_shares` в год (~10–15 ГБ/год).
- **Что уже разгружено:** сессии (`kvit:sess:*`) и распределённый rate limiting (`kvit:rl:*`) работают в Redis 7 в `O(1)` без обращений к Postgres, а список групп `GET /api/v1/groups` агрегируется одним SQL CTE в Postgres.
- **Реальное следующее узкое место на 100k DAU:** `GET /api/v1/groups/:groupId` — сейчас для детального экрана загружается вся история расходов, долей и переводов группы для пересчёта сводки в Node. Для долгих групп (соседи, рабочие команды с тысячами операций) резко вырастут I/O, объём сериализации JSON и p99 latency.
- **Как проверить гипотезу:** включить `pg_stat_statements`, снять `EXPLAIN (ANALYZE, BUFFERS)` на запросах `expenses`/`expense_shares`/`settlements` и прогнать `k6`-профиль на **250 RPS** («90% мелких групп + 10% долгих групп по 2 000+ расходов»), отслеживая p95/p99, buffer hits и CPU Postgres.
- **Что изменить в первую очередь:**
  1. **Инкрементальные агрегаты `group_member_balances` + курсорная пагинация:** вести денормализованные балансы участников и итоги по категориям, обновляя их атомарно в транзакции записи расхода/перевода (с `FOR UPDATE` на группе), а ленту операций отдавать курсорной пагинацией по уже созданным составным индексам `(group_id, created_at DESC, id DESC)` (`idx_expenses_group_created_id`, `idx_settlements_group_created_id`). Открытие группы станет `O(участники + 1 страница)` вместо `O(вся история)`.
  2. **Redis read-through кэш горячих сводок групп:** кэшировать сводку активных групп в Redis с инвалидацией по `groupId` при записи, а `kvit-api` масштабировать горизонтально за балансировщиком (сессии и rate limiter уже stateless в Redis).

---

## 05. Работа с ИИ-агентом

- **Инструменты и настройка:** Antigravity (`agy`) + Stitch MCP (прототипы всех 10 экранов в [`docs/design/`](docs/design)) + shadcn MCP (компоненты в `apps/web/src/shared/ui/`). В репозитории версионируются правила [`AGENTS.md`](AGENTS.md), скиллы (`.agents/skills/`), база инженерных решений [`docs/knowledge/`](docs/knowledge/) и PreToolUse-хук [`.agents/hooks/guard-secrets-and-money.mjs`](.agents/hooks/guard-secrets-and-money.mjs), который блокирует доступ агента к `.env` и использование `float`/`double` для денежных колонок в миграциях.
- **Пример порученной задачи:** реализация расчётного ядра (деление поровну с остатком, ручные доли, пересчёт балансов, упрощение переводов) и последующее усиление изоляции данных через PostgreSQL `FORCE RLS` и Redis-сессии.
- **Фрагмент запроса / инвариантов:**
  > *«Все суммы строго в целых копейках (`amountKopecks`). Реализуй `splitEqual` с детерминированным остатком `total % N` (+1 копейка первым отсортированным участникам), `simplifyDebts` (сначала точные пары, затем жадный матчинг) и `calculateGroupSummary`, где возвраты долга не меняют `totalExpensesKopecks`. Покрой сценарием Минска, `100 ₽ / 3` и циклом `A → B → C → A`.»*
- **Код и тесты:** [`balance-calculator.ts`](apps/api/src/ledger/balance-calculator.ts), [`balance-calculator.spec.ts`](apps/api/src/ledger/balance-calculator.spec.ts), [`rls-isolation.spec.ts`](apps/api/test/rls-isolation.spec.ts), [`access-control.spec.ts`](apps/api/test/access-control.spec.ts).
- **Как проверил корректность:**
  1. Юнит-тестами подтвердил инварианты `sum(shares) === amount`, `sum(balances) === 0`, неизменность `13 500 ₽` после возврата долга и отсутствие потери копейки на `100 ₽ / 3`.
  2. Прогнал Supertest E2E и прямой SQL-тест изоляции против живых PostgreSQL + Redis (`401`/`403` IDOR, CSRF `403`/`415`, `0` строк для постороннего под `kvit_app`, SQLSTATE `42501` при чужом `INSERT`).
  3. Проверил хук вручную (запись `.env` и `float` в денежных колонках отклоняются с `deny`).
  4. Поднял стек в Docker и сверил живой UI на десктопе (`1440px`) и мобилке (`375px`) со Stitch-прототипами.
