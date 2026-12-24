import type { Metadata, Viewport } from 'next';
import { Hanken_Grotesk, Young_Serif } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const display = Young_Serif({ weight: '400', subsets: ['latin'], variable: '--display' });
const text = Hanken_Grotesk({ subsets: ['latin'], variable: '--text' });

const description = 'Throw a pot, glaze it, fire it. A small ceramics studio in the browser.';

export const metadata: Metadata = {
  metadataBase: new URL('https://coneten.joshfransix.work'),
  title: 'Cone Ten',
  description,
  alternates: { canonical: '/' },
  openGraph: { title: 'Cone Ten', description, url: '/', siteName: 'Cone Ten', type: 'website', locale: 'en_GB' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#17100d',
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
