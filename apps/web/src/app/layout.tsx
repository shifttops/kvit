import type { ReactNode } from 'react';
import type { Metadata } from 'next';

import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';

import { Providers } from './providers';

import './globals.css';

export const metadata: Metadata = {
  title: 'Kvit — совместный учёт расходов',
  description:
    'Собирайте общие расходы в поездках и компаниях, смотрите прозрачные балансы и закрывайте долги минимумом переводов.',
  icons: {
    icon: '/favicon.svg',
  },
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ru">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
