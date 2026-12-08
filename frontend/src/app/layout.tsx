import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CS425 Live Chat & Real-Time Analytics',
  description:
    'Service-Oriented Computing Modular Monolith: Real-Time WebSocket Chat & SSE Analytics Dashboard',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased min-h-screen bg-slate-950 text-slate-100">
        {children}
      </body>
    </html>
  );
}
