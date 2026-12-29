import type { FC } from 'react';

import { CATEGORY_META, type ExpenseCategory } from '~/shared/api/groups';

type CategoryBadgeProps = {
  category: ExpenseCategory;
};

export const CategoryBadge: FC<CategoryBadgeProps> = ({ category }) => {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.other;

  return (
    <span className="inline-flex items-center rounded-md border border-[#E4E4E7] bg-[#F4F4F5] px-2 py-0.5 text-[11px] font-medium text-[#52525B]">
      {meta.shortLabel}
    </span>
  );
};
