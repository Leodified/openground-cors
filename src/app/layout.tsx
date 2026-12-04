import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/archivo";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpenGround: community infrastructure mapping with CORS accuracy",
  description:
    "Students map roads, parks and utilities in their area. Every feature carries an accuracy figure based on Survey of India CORS data.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            <svg width="22" height="20" viewBox="0 0 18 16" aria-hidden="true"><path d="M9 1 L17 15 H1 Z" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="9" cy="10" r="1.9" fill="currentColor" /></svg>
            OpenGround
          </Link>
          <nav aria-label="Main">
            <Link href="/">Map</Link>
            <Link href="/accuracy">Accuracy study</Link>
            <Link href="/about">How it works</Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
