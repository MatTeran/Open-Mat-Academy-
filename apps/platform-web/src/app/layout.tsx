import type { Metadata } from 'next';
import localFont from 'next/font/local';

import './globals.css';

// Bundled (SIL Open Font License) so builds never depend on Google Fonts being reachable.
const fraunces = localFont({
  src: './fonts/Fraunces-Variable.ttf',
  variable: '--font-fraunces',
  weight: '100 900',
  display: 'swap',
});

const figtree = localFont({
  src: './fonts/Figtree-Variable.ttf',
  variable: '--font-figtree',
  weight: '300 900',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'My Gi Command Center',
  description: 'Operate, onboard, and monitor academies across the My Gi platform.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${figtree.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
