import Link from 'next/link';

import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6">
        <Link href="/groups" className="inline-flex">
          <BrandMark />
        </Link>
      </div>

      <div className="w-full max-w-[440px] rounded-2xl border border-[#E4E4E7] bg-white p-7 text-center sm:p-8">
        <p className="text-xs font-semibold tracking-widest uppercase tabular-nums text-[#71717A]">
          404
        </p>

        <h1 className="mt-2 text-xl font-bold text-[#111111]">Страница не найдена</h1>

        <p className="mt-2 text-sm leading-relaxed text-[#71717A]">
          Возможно, ссылка устарела или в адресе есть опечатка.
        </p>

        <Button asChild className="mt-6 w-full">
          <Link href="/groups">Перейти к группам</Link>
        </Button>
      </div>
    </main>
  );
}
