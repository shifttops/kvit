import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthGuard } from './auth.guard';
import { AuthService, SESSION_COOKIE_NAME } from './auth.service';
import { type AuthenticatedRequest, type AuthUser, CurrentUser } from './current-user.decorator';
import { DemoLoginDto } from './dto/demo-login.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    const { user, token } = await this.authService.register(dto);
    await this.revokePreviousSession(req);
    this.setSessionCookie(res, token);
    return { user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async login(
    @Body() dto: LoginDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    const { user, token } = await this.authService.login(dto);
    await this.revokePreviousSession(req);
    this.setSessionCookie(res, token);
    return { user };
  }

  @Post('demo')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async loginDemo(
    @Body() dto: DemoLoginDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    const { user, token } = await this.authService.loginDemo(dto.persona ?? 'sasha');
    await this.revokePreviousSession(req);
    this.setSessionCookie(res, token);
    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    await this.authService.revokeSession(token);
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.authService.isCookieSecure(),
      path: '/',
    });
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return { user };
  }

  private async revokePreviousSession(req: AuthenticatedRequest): Promise<void> {
    const previousToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (previousToken) {
      await this.authService.revokeSession(previousToken);
    }
  }

  private setSessionCookie(res: Response, token: string): void {
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.authService.isCookieSecure(),
      path: '/',
      maxAge: this.authService.getCookieMaxAgeMs(),
    });
  }
}
