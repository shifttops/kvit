'use client';

import Link from 'next/link';

import { BrandMark } from '~/shared/ui/BrandMark';
import { ErrorStateCard } from '~/shared/ui/state-card';

type GlobalErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ErrorPage({ reset }: GlobalErrorPageProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6">
        <Link href="/groups" className="inline-flex">
          <BrandMark />
        </Link>
      </div>

      <ErrorStateCard
        title="Что-то пошло не так"
        description="Произошла непредвиденная ошибка при отображении страницы. Попробуйте повторить или вернитесь к списку групп."
        onRetry={reset}
        retryLabel="Попробовать снова"
        backHref="/groups"
        backLabel="К списку групп"
      />
    </div>
  );
}
