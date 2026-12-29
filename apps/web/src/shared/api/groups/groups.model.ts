export const EXPENSE_CATEGORIES = [
  'food',
  'transport',
  'tickets',
  'lodging',
  'entertainment',
  'other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; shortLabel: string; shade: string }
> = {
  food: { label: 'Еда и напитки', shortLabel: 'Еда', shade: '#111111' },
  tickets: { label: 'Билеты', shortLabel: 'Билеты', shade: '#52525B' },
  transport: { label: 'Транспорт', shortLabel: 'Транспорт', shade: '#A1A1AA' },
  lodging: { label: 'Жильё', shortLabel: 'Жильё', shade: '#71717A' },
  entertainment: { label: 'Развлечения', shortLabel: 'Развлечения', shade: '#3F3F46' },
  other: { label: 'Другое', shortLabel: 'Другое', shade: '#D4D4D8' },
};

export type SplitMode = 'equal' | 'manual';
export type MemberRole = 'owner' | 'member';

export type GroupListItemDto = {
  id: string;
  name: string;
  description: string | null;
  role: MemberRole;
  memberCount: number;
  totalExpensesKopecks: number;
  myBalanceKopecks: number;
  createdAt: string;
};

export type GroupMemberDto = {
  userId: string;
  name: string;
  role: MemberRole;
  joinedAt: string;
};

export type MemberBalanceDto = {
  userId: string;
  name: string;
  paidKopecks: number;
  shareKopecks: number;
  settledOutKopecks: number;
  settledInKopecks: number;
  netBalanceKopecks: number;
};

export type SuggestedTransferDto = {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amountKopecks: number;
};

export type CategoryBreakdownDto = {
  category: ExpenseCategory;
  label: string;
  totalKopecks: number;
  count: number;
  sharePercent: number;
};

export type ExpenseOperationDto = {
  type: 'expense';
  id: string;
  title: string;
  category: ExpenseCategory;
  categoryLabel: string;
  amountKopecks: number;
  paidByUserId: string;
  paidByUserName: string;
  splitMode: SplitMode;
  expenseDate: string;
  createdByUserId: string;
  canDelete: boolean;
  shares: Array<{
    userId: string;
    userName: string;
    amountKopecks: number;
  }>;
  createdAt: string;
};

export type SettlementOperationDto = {
  type: 'settlement';
  id: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amountKopecks: number;
  note: string | null;
  recordedByUserId: string;
  recordedByUserName: string;
  canDelete: boolean;
  createdAt: string;
};

export type OperationDto = ExpenseOperationDto | SettlementOperationDto;

export type GroupDetailDto = {
  group: {
    id: string;
    name: string;
    description: string | null;
    ownerId: string;
    myRole: MemberRole;
    inviteToken: string;
    createdAt: string;
  };
  members: GroupMemberDto[];
  summary: {
    totalExpensesKopecks: number;
    expensesCount: number;
    settlementsCount: number;
  };
  categoryBreakdown: CategoryBreakdownDto[];
  balances: MemberBalanceDto[];
  transfers: SuggestedTransferDto[];
  operations: OperationDto[];
};

export type InvitePreviewDto = {
  name: string;
  description: string | null;
  memberCount: number;
  alreadyMember: boolean;
  groupId?: string;
};

export type CreateGroupPayload = {
  name: string;
  description?: string;
};

export type CreateExpensePayload = {
  title: string;
  category: ExpenseCategory;
  amountKopecks: number;
  paidByUserId: string;
  splitMode: SplitMode;
  participantIds?: string[];
  shares?: Array<{ userId: string; amountKopecks: number }>;
  expenseDate?: string;
};

export type CreateSettlementPayload = {
  fromUserId: string;
  toUserId: string;
  amountKopecks: number;
  note?: string;
};
