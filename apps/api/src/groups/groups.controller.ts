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
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { CreateSettlementDto } from './dto/create-settlement.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { ExpensesService } from './expenses.service';
import { GroupMemberGuard, type GroupScopedRequest } from './group-member.guard';
import { GroupsService } from './groups.service';
import { SettlementsService } from './settlements.service';

@Controller('groups')
@UseGuards(AuthGuard)
export class GroupsController {
  constructor(
    private readonly groupsService: GroupsService,
    private readonly expensesService: ExpensesService,
    private readonly settlementsService: SettlementsService
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const groups = await this.groupsService.listGroupsForUser(user.id);
    return { groups };
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateGroupDto) {
    const group = await this.groupsService.createGroup(user.id, dto);
    return { group };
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
}
