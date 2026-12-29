import type { FC } from 'react';

import { cn } from '~/shared/lib/utils';

type BrandMarkProps = {
  className?: string;
};

export const BrandMark: FC<BrandMarkProps> = ({ className }) => {
  return (
    <span className={cn('inline-flex items-center gap-2 select-none', className)}>
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#111111] text-xs font-bold text-white">
        K
      </span>

      <span className="font-[family-name:var(--font-manrope)] text-lg font-bold tracking-tight text-[#111111]">
        Kvit
      </span>
    </span>
  );
};
