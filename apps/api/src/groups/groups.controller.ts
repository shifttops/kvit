import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService, readSessionCookie } from '../auth/auth.service';
import {
  type AuthenticatedRequest,
  type AuthUser,
  CurrentUser,
} from '../auth/current-user.decorator';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { CreateSettlementDto } from './dto/create-settlement.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { ExpensesService } from './expenses.service';
import { GroupEventsService, type GroupRealtimeEvent } from './group-events.service';
import { GroupMemberGuard, type GroupScopedRequest } from './group-member.guard';
import { GroupsService } from './groups.service';
import { SettlementsService } from './settlements.service';

const SSE_HEARTBEAT_INTERVAL_MS = 20_000;

@Controller('groups')
@UseGuards(AuthGuard)
export class GroupsController {
  constructor(
    private readonly groupsService: GroupsService,
    private readonly expensesService: ExpensesService,
    private readonly settlementsService: SettlementsService,
    private readonly groupEventsService: GroupEventsService,
    private readonly authService: AuthService
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const groups = await this.groupsService.listGroupsForUser(user.id);
    return { groups };
  }

  @Get('events')
  @SkipThrottle()
  async userEvents(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response
  ): Promise<void> {
    await this.openSseStream(req, res, {
      userId: user.id,
      connectedPayload: { scope: 'user' },
      eventName: 'groups_updated',
      subscribe: (listener) => this.groupEventsService.subscribeUser(user.id, listener),
      waitForReady: () => this.groupEventsService.waitForUserChannel(user.id),
    });
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateGroupDto) {
    const group = await this.groupsService.createGroup(user.id, dto);
    return { group };
  }

  @Get(':groupId/events')
  @SkipThrottle()
  @UseGuards(GroupMemberGuard)
  async groupEvents(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: GroupScopedRequest,
    @Res() res: Response
  ): Promise<void> {
    await this.openSseStream(req, res, {
      userId: user.id,
      connectedPayload: { scope: 'group', groupId },
      eventName: 'group_updated',
      subscribe: (listener) => this.groupEventsService.subscribeGroup(groupId, listener),
      waitForReady: () => this.groupEventsService.waitForGroupChannel(groupId),
    });
  }

  @Get(':groupId')
  @UseGuards(GroupMemberGuard)
  async detail(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: GroupScopedRequest
  ) {
    return this.groupsService.getGroupDetail(groupId, user.id, req.groupMembership!.role);
  }

  @Patch(':groupId')
  @UseGuards(GroupMemberGuard)
  async update(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateGroupDto,
    @Req() req: GroupScopedRequest
  ) {
    const group = await this.groupsService.updateGroup(
      groupId,
      user.id,
      req.groupMembership!.role,
      dto
    );
    return { group };
  }

  @Post(':groupId/invite/rotate')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(GroupMemberGuard)
  async rotateInvite(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: GroupScopedRequest
  ) {
    return this.groupsService.rotateInviteToken(groupId, user.id, req.groupMembership!.role);
  }

  @Post(':groupId/expenses')
  @UseGuards(GroupMemberGuard)
  async addExpense(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateExpenseDto
  ) {
    return this.expensesService.addExpense(groupId, user.id, dto);
  }

  @Patch(':groupId/expenses/:expenseId')
  @UseGuards(GroupMemberGuard)
  async updateExpense(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateExpenseDto,
    @Req() req: GroupScopedRequest
  ) {
    return this.expensesService.updateExpense(
      groupId,
      expenseId,
      user.id,
      req.groupMembership!.role,
      dto
    );
  }

  @Delete(':groupId/expenses/:expenseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(GroupMemberGuard)
  async deleteExpense(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: GroupScopedRequest
  ) {
    await this.expensesService.deleteExpense(
      groupId,
      expenseId,
      user.id,
      req.groupMembership!.role
    );
  }

  @Post(':groupId/settlements')
  @UseGuards(GroupMemberGuard)
  async addSettlement(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSettlementDto
  ) {
    return this.settlementsService.addSettlement(groupId, user.id, dto);
  }

  @Delete(':groupId/settlements/:settlementId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(GroupMemberGuard)
  async deleteSettlement(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('settlementId', ParseUUIDPipe) settlementId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: GroupScopedRequest
  ) {
    await this.settlementsService.deleteSettlement(
      groupId,
      settlementId,
      user.id,
      req.groupMembership!.role
    );
  }

  private async openSseStream(
    req: AuthenticatedRequest,
    res: Response,
    options: {
      userId: string;
      connectedPayload: Record<string, string>;
      eventName: 'groups_updated' | 'group_updated';
      subscribe: (listener: (evt: GroupRealtimeEvent) => void) => () => void;
      waitForReady: () => Promise<void>;
    }
  ): Promise<void> {
    if (res.destroyed || res.writableEnded) {
      return;
    }

    let closed = false;
    let streamReady = false;
    let heartbeatTimer: NodeJS.Timeout | undefined;
    let heartbeatInFlight = false;
    let unsubscribe: (() => void) | undefined;
    let unregisterStream: (() => void) | undefined;

    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;

      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
      }

      req.off('close', cleanup);
      res.off('close', cleanup);
      res.off('error', cleanup);

      if (unsubscribe) {
        const unsub = unsubscribe;
        unsubscribe = undefined;
        unsub();
      }
      if (unregisterStream) {
        const unreg = unregisterStream;
        unregisterStream = undefined;
        unreg();
      }

      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    };

    const writeChunk = (chunk: string) => {
      if (closed || res.writableEnded || res.destroyed) {
        return;
      }
      try {
        res.write(chunk);
      } catch {
        cleanup();
      }
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);

    unregisterStream = this.groupEventsService.registerStream(options.userId, cleanup);
    if (closed) {
      return;
    }

    unsubscribe = options.subscribe((evt) => {
      if (!streamReady) {
        return;
      }
      writeChunk(`event: ${options.eventName}\ndata: ${JSON.stringify(evt)}\n\n`);
    });

    await options.waitForReady();
    if (closed) {
      return;
    }

    res.status(HttpStatus.OK);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    writeChunk(`event: connected\ndata: ${JSON.stringify(options.connectedPayload)}\n\n`);
    streamReady = true;

    heartbeatTimer = setInterval(() => {
      if (closed || heartbeatInFlight) {
        return;
      }
      heartbeatInFlight = true;
      void this.authService
        .resolveSession(readSessionCookie(req))
        .then((sessionUser) => {
          if (closed) {
            return;
          }
          if (!sessionUser || sessionUser.id !== options.userId) {
            cleanup();
            return;
          }
          writeChunk(': keep-alive\n\n');
        })
        .catch(() => {
          cleanup();
        })
        .finally(() => {
          heartbeatInFlight = false;
        });
    }, SSE_HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref();
  }
}
