import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../common/crypto.util';
import { SessionEntity } from '../database/entities/session.entity';
import { UserEntity } from '../database/entities/user.entity';
import type { AuthUser } from './current-user.decorator';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

export const SESSION_COOKIE_NAME = 'kvit_sid';

@Injectable()
export class AuthService {
  private readonly sessionTtlMs: number;

  constructor(
    @InjectRepository(UserEntity)
    private readonly usersRepo: Repository<UserEntity>,
    @InjectRepository(SessionEntity)
    private readonly sessionsRepo: Repository<SessionEntity>,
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

  async register(dto: RegisterDto): Promise<{ user: AuthUser; token: string }> {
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

    const token = await this.createSession(saved.id);
    return {
      user: { id: saved.id, email: saved.email, name: saved.name },
      token,
    };
  }

  async login(dto: LoginDto): Promise<{ user: AuthUser; token: string }> {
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

    const token = await this.createSession(user.id);
    return {
      user: { id: user.id, email: user.email, name: user.name },
      token,
    };
  }

  async loginDemo(persona: 'sasha' | 'petya' | 'dima' = 'sasha'): Promise<{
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
    const token = await this.createSession(user.id);
    return {
      user: { id: user.id, email: user.email, name: user.name },
      token,
    };
  }

  async resolveSession(rawToken: string | undefined): Promise<AuthUser | null> {
    if (!rawToken || rawToken.length < 16) return null;
    const tokenHash = sha256Hex(rawToken);
    const session = await this.sessionsRepo.findOne({
      where: {
        tokenHash,
        expiresAt: MoreThan(new Date()),
      },
      relations: { user: true },
    });
    if (!session?.user) return null;

    return {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    };
  }

  async revokeSession(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.sessionsRepo.delete({ tokenHash: sha256Hex(rawToken) });
  }

  private async createSession(userId: string): Promise<string> {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + this.sessionTtlMs);
    await this.sessionsRepo.save(
      this.sessionsRepo.create({
        tokenHash,
        userId,
        expiresAt,
      })
    );
    return rawToken;
  }
}
