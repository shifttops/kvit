import type { FC } from 'react';
import Link from 'next/link';
import { AlertCircle, Loader2, X } from 'lucide-react';

import { cn } from '~/shared/lib/utils';
import { Button } from '~/shared/ui/button';

type ErrorStateCardProps = {
  title: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  isRetrying?: boolean;
  backHref?: string;
  backLabel?: string;
  fullScreen?: boolean;
  className?: string;
};

export const ErrorStateCard: FC<ErrorStateCardProps> = ({
  title,
  description,
  onRetry,
  retryLabel = 'Повторить',
  isRetrying = false,
  backHref,
  backLabel = 'Вернуться к группам',
  fullScreen = false,
  className,
}) => {
  const card = (
    <div
      role="alert"
      className={cn(
        'w-full max-w-[440px] rounded-2xl border border-[#E4E4E7] bg-white p-7 text-center sm:p-8',
        !fullScreen && 'mx-auto',
        className
      )}
    >
      <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-[#E4E4E7] bg-[#FAFAFA] text-[#111111]">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>

      <h1 className="text-lg font-semibold text-[#111111]">{title}</h1>

      {description ? (
        <p className="mt-2 break-words text-sm leading-relaxed text-[#71717A]">{description}</p>
      ) : null}

      {onRetry || backHref ? (
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          {onRetry ? (
            <Button type="button" onClick={onRetry} disabled={isRetrying} className="sm:min-w-32">
              {isRetrying ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isRetrying ? 'Повторяем...' : retryLabel}
            </Button>
          ) : null}

          {backHref ? (
            <Button asChild variant="outline" className="bg-white">
              <Link href={backHref}>{backLabel}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (fullScreen) {
    return <main className="flex min-h-screen items-center justify-center px-4 py-12">{card}</main>;
  }

  return card;
};

type InlineErrorBannerProps = {
  message: string;
  onDismiss?: () => void;
  className?: string;
};

export const InlineErrorBanner: FC<InlineErrorBannerProps> = ({
  message,
  onDismiss,
  className,
}) => {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2.5 rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2.5 text-xs leading-relaxed text-[#111111]',
        className
      )}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />

      <span className="min-w-0 flex-1 break-words">{message}</span>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Скрыть сообщение об ошибке"
          className="-mr-1 -mt-0.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#52525B] transition-colors hover:bg-[#E4E4E7] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};
