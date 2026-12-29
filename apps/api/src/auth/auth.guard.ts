import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService, readSessionCookie } from './auth.service';
import type { AuthenticatedRequest } from './current-user.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readSessionCookie(req);
    const user = await this.authService.resolveSession(token);
    if (!user) {
      throw new UnauthorizedException('Требуется вход в аккаунт');
    }
    req.user = user;
    req.sessionToken = token;
    return true;
  }
}
