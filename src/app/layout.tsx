import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'CampusMerge — First pull requests and student progress',
  icons: { icon: { url: '/campusmerge.svg', type: 'image/svg+xml' } },
  // Made for one class, so it stays out of search results.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 font-sans antialiased min-h-screen">{children}</body>
    </html>
  );
}
