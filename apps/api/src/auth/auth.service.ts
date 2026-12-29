import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../common/crypto.util';
import { UserEntity } from '../database/entities/user.entity';
import { RedisService } from '../redis/redis.service';
import type { AuthUser } from './current-user.decorator';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

export const SESSION_COOKIE_NAME = 'kvit_sid';
const SESSION_KEY_PREFIX = 'kvit:sess:';

export function readSessionCookie(req: { cookies?: unknown }): string | undefined {
  if (typeof req.cookies !== 'object' || req.cookies === null) {
    return undefined;
  }
  const raw: unknown = (req.cookies as Record<string, unknown>)[SESSION_COOKIE_NAME];
  return typeof raw === 'string' ? raw : undefined;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly sessionTtlMs: number;

  constructor(
    @InjectRepository(UserEntity)
    private readonly usersRepo: Repository<UserEntity>,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService
  ) {
    const days = Number(this.configService.get<string>('SESSION_TTL_DAYS', '14'));
    this.sessionTtlMs = (Number.isFinite(days) && days > 0 ? days : 14) * 24 * 60 * 60 * 1000;
  }

  getCookieMaxAgeMs(): number {
    return this.sessionTtlMs;
  }

  isCookieSecure(): boolean {
    const explicit = this.configService.get<string>('COOKIE_SECURE');
    if (explicit !== undefined && explicit !== '') return explicit === 'true';
    return this.configService.get<string>('NODE_ENV') === 'production';
  }

  isDemoLoginEnabled(): boolean {
    const explicit = this.configService.get<string>('ENABLE_DEMO_LOGIN');
    if (explicit !== undefined && explicit !== '') return explicit === 'true';
    return this.configService.get<string>('NODE_ENV') !== 'production';
  }

  async register(
    dto: RegisterDto,
    previousToken?: unknown
  ): Promise<{ user: AuthUser; token: string }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const trimmedName = dto.name.trim();

    const existing = await this.usersRepo.findOne({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictException('Пользователь с таким email уже зарегистрирован');
    }

    const passwordHash = await hashPassword(dto.password);
    let saved: UserEntity;
    try {
      saved = await this.usersRepo.save(
        this.usersRepo.create({
          email: normalizedEmail,
          name: trimmedName,
          passwordHash,
        })
      );
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
        throw new ConflictException('Пользователь с таким email уже зарегистрирован');
      }
      throw err;
    }

    const authUser: AuthUser = { id: saved.id, email: saved.email, name: saved.name };
    await this.revokeSession(previousToken);
    const token = await this.createSession(authUser);
    return {
      user: authUser,
      token,
    };
  }

  async login(dto: LoginDto, previousToken?: unknown): Promise<{ user: AuthUser; token: string }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: normalizedEmail })
      .getOne();
    if (!user) {
      await verifyPassword(
        dto.password,
        'scrypt32k:00000000000000000000000000000000:' + '0'.repeat(128)
      );
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const authUser: AuthUser = { id: user.id, email: user.email, name: user.name };
    await this.revokeSession(previousToken);
    const token = await this.createSession(authUser);
    return {
      user: authUser,
      token,
    };
  }

  async loginDemo(
    persona: 'sasha' | 'petya' | 'dima' = 'sasha',
    previousToken?: unknown
  ): Promise<{
    user: AuthUser;
    token: string;
  }> {
    if (!this.isDemoLoginEnabled()) {
      throw new ForbiddenException('Демо-вход отключён');
    }
    const email = `${persona}@demo.kvit`;
    const user = await this.usersRepo.findOne({ where: { email } });
    if (!user) {
      throw new UnauthorizedException('Демо-аккаунт не найден. Выполните seed:demo');
    }
    const authUser: AuthUser = { id: user.id, email: user.email, name: user.name };
    await this.revokeSession(previousToken);
    const token = await this.createSession(authUser);
    return {
      user: authUser,
      token,
    };
  }

  async resolveSession(rawToken: unknown): Promise<AuthUser | null> {
    if (typeof rawToken !== 'string' || rawToken.length < 16) return null;
    const raw = await this.redisService.get(this.sessionKey(rawToken));
    if (!raw) return null;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'id' in parsed &&
        'email' in parsed &&
        'name' in parsed &&
        typeof parsed.id === 'string' &&
        typeof parsed.email === 'string' &&
        typeof parsed.name === 'string'
      ) {
        return {
          id: parsed.id,
          email: parsed.email,
          name: parsed.name,
        };
      }
      this.logger.warn('Session payload in Redis failed shape validation');
      return null;
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to parse session payload from Redis: ${err instanceof Error ? err.message : String(err)}`
      );
      return null;
    }
  }

  async revokeSession(rawToken: unknown): Promise<void> {
    if (typeof rawToken !== 'string' || rawToken.length === 0) return;
    await this.redisService.del(this.sessionKey(rawToken));
  }

  private sessionKey(rawToken: string): string {
    return `${SESSION_KEY_PREFIX}${sha256Hex(rawToken)}`;
  }

  private async createSession(user: AuthUser): Promise<string> {
    const rawToken = generateOpaqueToken(32);
    const ttlSeconds = Math.floor(this.sessionTtlMs / 1000);
    await this.redisService.setEx(
      this.sessionKey(rawToken),
      ttlSeconds,
      JSON.stringify({ id: user.id, email: user.email, name: user.name })
    );
    return rawToken;
  }
}
