import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService, SESSION_COOKIE_NAME } from './auth.service';
import type { AuthenticatedRequest } from './current-user.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const user = await this.authService.resolveSession(token);
    if (!user) {
      throw new UnauthorizedException('Требуется вход в аккаунт');
    }
    req.user = user;
    req.sessionToken = token;
    return true;
  }
}
