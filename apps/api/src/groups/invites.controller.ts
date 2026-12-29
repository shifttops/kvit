import { Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService, readSessionCookie } from '../auth/auth.service';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { InvitesService } from './invites.service';

@Controller('invites')
export class InvitesController {
  constructor(
    private readonly invitesService: InvitesService,
    private readonly authService: AuthService
  ) {}

  @Get(':token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async preview(@Param('token') token: string, @Req() req: Request) {
    const rawSession = readSessionCookie(req);
    const user = rawSession ? await this.authService.resolveSession(rawSession) : null;
    return this.invitesService.previewInvite(token, user?.id);
  }

  @Post(':token/join')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  join(@Param('token') token: string, @CurrentUser() user: AuthUser) {
    return this.invitesService.joinByInvite(token, user.id);
  }
}
