import type { ComponentProps, FC } from 'react';

import { cn } from '~/shared/lib/utils';

export const Skeleton: FC<ComponentProps<'div'>> = ({ className, ...props }) => {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-[#F4F4F5]', className)}
      {...props}
    />
  );
};

const AppHeaderSkeleton: FC = () => {
  return (
    <header
      aria-hidden="true"
      className="sticky top-0 z-30 border-b border-[#E4E4E7] bg-white/95 backdrop-blur-xs"
    >
      <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-7">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-6 rounded-[6px]" />

            <Skeleton className="h-5 w-11" />
          </div>

          <Skeleton className="h-4 w-14" />
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-7 rounded-full" />

            <Skeleton className="hidden h-4 w-16 sm:block" />
          </div>

          <span className="h-4 w-px bg-[#E4E4E7]" />

          <Skeleton className="h-8 w-8 sm:w-20" />
        </div>
      </div>
    </header>
  );
};

export const PageLoadingSkeleton: FC = () => {
  return (
    <main
      role="status"
      aria-busy="true"
      className="flex min-h-screen flex-col items-center justify-center px-4 py-12"
    >
      <span className="sr-only">Загрузка...</span>

      <div className="mb-6 flex items-center gap-2">
        <Skeleton className="h-6 w-6 rounded-[6px]" />

        <Skeleton className="h-5 w-11" />
      </div>

      <div className="w-full max-w-[420px] rounded-2xl border border-[#E4E4E7] bg-white p-7 sm:p-8">
        <div className="mb-6 space-y-2">
          <Skeleton className="h-7 w-36" />

          <Skeleton className="h-4 w-60" />
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-14" />

            <Skeleton className="h-9 w-full" />
          </div>

          <div className="space-y-2">
            <Skeleton className="h-3.5 w-16" />

            <Skeleton className="h-9 w-full" />
          </div>

          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </main>
  );
};

type SectionSkeletonProps = {
  withHeader?: boolean;
};

export const GroupsListSkeleton: FC<SectionSkeletonProps> = ({ withHeader = false }) => {
  return (
    <div role="status" aria-busy="true" className={withHeader ? 'min-h-screen' : undefined}>
      <span className="sr-only">Загрузка списка групп...</span>

      {withHeader ? <AppHeaderSkeleton /> : null}

      <main className="mx-auto max-w-[960px] px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <Skeleton className="h-8 w-40 sm:h-9" />

          <Skeleton className="h-9 w-36" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="flex flex-col justify-between rounded-2xl border border-[#E4E4E7] bg-white p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-5 w-44" />

                  <Skeleton className="h-4 w-56 max-w-full" />
                </div>

                <Skeleton className="mt-1 h-4 w-4 shrink-0" />
              </div>

              <div className="mt-6 flex items-end justify-between border-t border-[#F4F4F5] pt-4">
                <div className="space-y-1.5">
                  <Skeleton className="h-3 w-24" />

                  <Skeleton className="h-6 w-28" />
                </div>

                <Skeleton className="h-6 w-24" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
};

export const GroupLedgerSkeleton: FC<SectionSkeletonProps> = ({ withHeader = false }) => {
  return (
    <div role="status" aria-busy="true" className={withHeader ? 'min-h-screen' : undefined}>
      <span className="sr-only">Загрузка данных группы...</span>

      {withHeader ? <AppHeaderSkeleton /> : null}

      <main className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-9">
        <div className="mb-3 sm:hidden">
          <Skeleton className="h-4 w-16" />
        </div>

        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2.5">
            <Skeleton className="h-8 w-56 sm:h-9" />

            <Skeleton className="h-4 w-72 max-w-full" />

            <div className="flex flex-wrap gap-2 pt-1">
              <Skeleton className="h-6 w-20 rounded-full" />

              <Skeleton className="h-6 w-20 rounded-full" />

              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-28" />

            <Skeleton className="h-9 w-32" />

            <Skeleton className="h-9 w-full sm:w-40" />
          </div>
        </div>

        <section className="mb-6 rounded-2xl border border-[#E4E4E7] bg-white p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div key={item} className="space-y-2">
                <Skeleton className="h-3.5 w-28" />

                <Skeleton className="h-8 w-36" />
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-[#F4F4F5] pt-5">
            <Skeleton className="h-2 w-full rounded-full" />

            <div className="mt-3 flex flex-wrap gap-4">
              <Skeleton className="h-3.5 w-28" />

              <Skeleton className="h-3.5 w-24" />

              <Skeleton className="h-3.5 w-28" />
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#E4E4E7] bg-white lg:col-span-7">
            <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E7] px-5 py-4">
              <Skeleton className="h-5 w-36" />

              <Skeleton className="h-8 w-48 rounded-lg" />
            </div>

            <div className="divide-y divide-[#F4F4F5]">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="flex items-center justify-between gap-3 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />

                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-40" />

                      <Skeleton className="h-3 w-52 max-w-full" />
                    </div>
                  </div>

                  <Skeleton className="h-4 w-16 shrink-0" />
                </div>
              ))}
            </div>
          </section>

          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
              <Skeleton className="mb-4 h-5 w-32" />

              <div className="space-y-2.5">
                {[1, 2].map((row) => (
                  <div
                    key={row}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4"
                  >
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-28" />

                      <Skeleton className="h-5 w-20" />
                    </div>

                    <Skeleton className="h-8 w-32" />
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#E4E4E7] bg-white">
              <div className="border-b border-[#E4E4E7] px-5 py-4">
                <Skeleton className="h-5 w-40" />
              </div>

              <div className="divide-y divide-[#F4F4F5]">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-8 w-8 shrink-0 rounded-full" />

                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-24" />

                        <Skeleton className="h-3 w-36" />
                      </div>
                    </div>

                    <Skeleton className="h-6 w-16 shrink-0" />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};

export const InviteCardSkeleton: FC = () => {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">Проверяем приглашение...</span>

      <Skeleton className="h-6 w-40 rounded-full" />

      <Skeleton className="h-7 w-56" />

      <div className="space-y-2">
        <Skeleton className="h-4 w-full" />

        <Skeleton className="h-4 w-3/4" />
      </div>

      <Skeleton className="h-12 w-full rounded-xl" />

      <div className="space-y-2.5 pt-2">
        <Skeleton className="h-9 w-full" />

        <Skeleton className="h-9 w-full" />
      </div>
    </div>
  );
};
