import type { Metadata } from 'next';
import localFont from 'next/font/local';

import './globals.css';

// Bundled (SIL Open Font License) so builds never depend on Google Fonts being reachable.
const syne = localFont({
  src: './fonts/Syne-Variable.ttf',
  variable: '--font-syne',
  weight: '400 800',
  display: 'swap',
});

const outfit = localFont({
  src: './fonts/Outfit-Variable.ttf',
  variable: '--font-outfit',
  weight: '100 900',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'My Gi Coach',
  description: 'Desktop command center for My Gi academies.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${syne.variable} ${outfit.variable}`}>
      <body className="min-h-screen bg-ink text-white antialiased">
        {children}
      </body>
    </html>
  );
}
