# Global Rules

## Git Workflow

- Do NOT commit directly to the default branch (`main`/`master`). Propose and create a dedicated branch before starting work: `feat/<task>`, `fix/<task>`, `refactor/<task>`, and commit there.
- Commit frequently — small, focused commits.
- Commit message format: short imperative summary (max 72 chars), blank line, details if needed.
- Do NOT add `Co-Authored-By` or other trailer lines to commit messages.

## Code Style & Patterns — Strict

**Adherence is non-negotiable.** The code-style and architecture rules in the stack and project-type sections below are binding constraints, not suggestions.

- **Read before you write.** Open neighboring files first and match their established patterns exactly — naming, file structure, imports, state, styling, error handling, rendering.
- **Never break an existing pattern.** Do NOT introduce a new pattern, library, or abstraction when the codebase already has one for the case.
- **When existing code conflicts with a documented rule:** follow the documented rule for new code, stay consistent within the file you are editing, and flag the inconsistency. Never silently mix styles, and never mass-refactor unrelated code unprompted.
- Write self-documenting code through clear naming.
- Only add comments for truly non-obvious things.
- Do NOT add trivial comments that repeat what code does.
- Do NOT add section dividers or decorative comments.
- Do NOT add JSDoc for self-explanatory methods.
- Prefer simple solutions over clever ones.
- Do NOT over-engineer: no abstractions for one-time operations.

## Error Handling

- Handle errors at system boundaries (user input, external APIs).
- Do NOT add defensive checks for impossible scenarios.
- Let errors propagate naturally within internal code.
- Log meaningful error context, not generic messages.

## Testing

- Run existing tests before and after changes.
- Add tests for new functionality.
- Fix broken tests — do not skip or disable them.

## Review Checklist (before pushing)

- Code compiles/builds without errors.
- Linter passes with no warnings.
- All existing tests pass.
- New code has test coverage.
- Code matches the stack/type style rules and the surrounding file's patterns.
- No hardcoded secrets, tokens, or credentials.
- No `console.log` or debug artifacts left in code.


# Agent Protocol

## Task Execution Flow

1. **Understand** — read the task fully; clarify intent before acting.
2. **Plan** — for non-trivial work (multi-file, multi-step, or ambiguous), write a short plan (use your tool's plan mode if it has one) and agree on the approach before writing code.
3. **Break down** — split the work into a tracked todo/task list. Keep statuses current; only one task in progress at a time.
4. **Parallelize** — if your tool supports subagents, dispatch independent, non-conflicting subtasks to them in parallel. Keep work that shares state or files sequential.
5. **Explore & implement** — read relevant files first and match their established patterns, then implement the smallest safe step per task. Follow the stack/type code-style rules strictly (see the stack and type sections).
6. **Verify each task** — before marking it done: run linter, build, and tests; confirm the code conforms to the style/pattern rules; run the stack's visual verification for UI work (see the stack Agent Protocol).
7. **Re-plan** — split, merge, or reorder tasks as you learn.

## When Stuck

1. Re-read error messages carefully.
2. Search codebase for similar patterns.
3. Check documentation (use Context7 MCP).
4. Try an alternative approach.
5. If stuck after 3 different approaches — describe the blocker and ask for guidance.


# Backend Stack

## Architecture
- Layered: Controller → Service → Repository.
- Controllers are thin — validation and routing only.
- Business logic in services.
- Database access through TypeORM repositories.
- Input validation at controller level (DTOs + class-validator or Joi).

## API Design
- RESTful resource-based URLs: `/api/v1/users`, `/api/v1/users/:id`.
- Consistent error responses with proper HTTP status codes.
- Pagination: `?page=1&limit=20` with total count in response.

## Security
- Validate and sanitize all inputs.
- Use parameterized queries — never concatenate SQL.
- Authentication on all non-public endpoints.
- Do NOT log sensitive data (passwords, tokens, PII).

## Database
- Migrations for all schema changes — never modify DB manually.
- Index frequently queried columns.
- Use transactions for multi-table operations.


# Backend Agent Protocol

Extends the global agent protocol with backend-specific steps.

## Verification Flow

After implementing backend changes:

1. Run linter: `yarn lint`.
2. Run build: `yarn build` or `npx tsc --noEmit`.
3. Run tests: `yarn test`.
4. If new endpoints — test manually with curl or httpie.
5. If DB changes — verify migration generates and runs cleanly.

## Migration Checklist

- Generate migration after entity changes.
- Review generated SQL — check for destructive operations.
- Run migration on clean DB to verify.
- Never modify existing migrations — create new ones.

## Feature & Business-Rule Docs

Persist how features work so the knowledge survives the session. When you add or change a feature or a business rule, create or update `docs/features/<feature>.md` in the project repo — in the **same change** as the code, never as an afterthought.

Each feature doc covers:

- **Purpose & scope** — what the feature does and who it serves.
- **Business rules & invariants** — the constraints that must always hold, stated explicitly.
- **Key flows** — the happy path plus the important edge cases and failure modes.
- **Entities / tables touched** — the data model involved.
- **Related endpoints** — links to the API contract (see below).

Keep docs current — update them when rules change; do not let them rot.

## Cross-Repo API Integration

When you add or change an endpoint that other repos (frontend, mobile, admin, …) consume, produce two artifacts so the consuming side can integrate cleanly:

1. **Contract doc** — `docs/api/<feature>.md` in the project repo. This is the source of truth. Include per endpoint: path & method, path/query/body params, request & response DTO shapes, auth requirements, status codes, error shape, and an example request/response.
2. **Integration prompt** — a paste-ready prompt for the consuming repo's agent that references the contract and asks it to scaffold the client (`shared/api/<entity>/`) against those exact types.

When the contract changes, update the doc and note the change so consumers can react.


# NestJS

## Stack
- NestJS + TypeScript
- TypeORM + PostgreSQL
- Redis for caching/sessions
- class-validator + class-transformer for DTOs
- Passport for authentication

## Patterns
- Module-based architecture: each feature is a NestJS module.
- Services injected via constructor with `@Injectable()`.
- Repositories injected via `@InjectRepository()`.
- Guards for authentication/authorization.
- Interceptors for response transformation.
- Pipes for validation.
- Resource classes (static factory) for API responses — not raw entities.

## File Structure
```
src/
├── module-name/
│   ├── module-name.module.ts
│   ├── module-name.controller.ts
│   ├── module-name.service.ts
│   ├── dto/
│   │   ├── create-*.dto.ts
│   │   └── update-*.dto.ts
│   └── resources/
│       └── *.resource.ts
```

## Key Considerations
- Use path aliases (`~/lib/*`) for shared library imports.
- Env validation with Joi schemas via `ConfigModule.forRoot()`.
- Migrations in `libs/database/migrations/`.
- Use `applyFilters()` utility with `@FilterWith` decorator for query filtering.
