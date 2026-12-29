import type { FC } from 'react';

import { formatRub } from '~/shared/lib/money';
import { cn } from '~/shared/lib/utils';

type BalancePillProps = {
  balanceKopecks: number;
  zeroLabel?: string;
};

export const BalancePill: FC<BalancePillProps> = ({ balanceKopecks, zeroLabel = '0\u00A0₽' }) => {
  const label = balanceKopecks === 0 ? zeroLabel : formatRub(balanceKopecks, { showSign: true });

  return (
    <span
      className={cn(
        'inline-flex shrink-0 whitespace-nowrap items-center rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums',
        balanceKopecks > 0
          ? 'bg-[#111111] text-white'
          : balanceKopecks < 0
            ? 'border border-[#D4D4D8] bg-white text-[#111111]'
            : 'bg-[#F4F4F5] text-[#71717A]'
      )}
    >
      {label}
    </span>
  );
};
