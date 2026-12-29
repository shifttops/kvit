import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { Inter, Manrope } from 'next/font/google';

import { Providers } from './providers';

import './globals.css';

const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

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
    <html lang="ru" className={`${manrope.variable} ${inter.variable}`}>
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
