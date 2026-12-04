import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/archivo";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpenGround: community infrastructure mapping with CORS accuracy",
  description:
    "Students map roads, parks and utilities in their area. Every feature carries an accuracy figure based on Survey of India CORS data.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#15307a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            <svg width="24" height="22" viewBox="0 0 18 16" aria-hidden="true"><path d="M9 1.2 L16.8 14.8 H1.2 Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><circle cx="9" cy="10" r="1.9" fill="var(--orange)" /></svg>
            OpenGround
          </Link>
          <nav aria-label="Main">
            <Link href="/map">Map</Link>
            <Link href="/accuracy">Accuracy study</Link>
            <Link href="/about">How it works</Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
