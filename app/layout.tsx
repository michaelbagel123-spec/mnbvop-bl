import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

// Nonce-based CSP needs fresh HTML per request; immutable assets remain CDN-cacheable.
export const dynamic = "force-dynamic";

const geist = Geist({
  weight: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist",
  preload: false
});

export const metadata: Metadata = {
  title: "ALFAMVIES — Movies, TV Shows & Anime",
  description: "Discover movies, TV shows and anime on ALFAMVIES.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg"
  }
};

export const viewport: Viewport = {
  themeColor: "#05070b"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://images.metahub.space" />
        <link rel="dns-prefetch" href="//images.metahub.space" />
        <link rel="preconnect" href="https://image.tmdb.org" />
      </head>
      <body className={geist.variable}>{children}</body>
    </html>
  );
}
