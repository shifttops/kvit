export const EXPENSE_CATEGORIES = [
  'food',
  'transport',
  'tickets',
  'lodging',
  'entertainment',
  'other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  food: 'Еда и напитки',
  transport: 'Транспорт',
  tickets: 'Билеты',
  lodging: 'Жильё',
  entertainment: 'Развлечения',
  other: 'Другое',
};

export const SPLIT_MODES = ['equal', 'manual'] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export const MEMBER_ROLES = ['owner', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
