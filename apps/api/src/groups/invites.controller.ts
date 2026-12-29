import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { GroupsService } from './groups.service';

@Controller('invites')
export class InvitesController {
  constructor(private readonly groupsService: GroupsService) {}

  @Get(':token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  preview(@Param('token') token: string) {
    return this.groupsService.previewInvite(token);
  }

  @Post(':token/join')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  join(@Param('token') token: string, @CurrentUser() user: AuthUser) {
    return this.groupsService.joinByInvite(token, user.id);
  }
}
