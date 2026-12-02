import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ALFAMVIES — Your cinema, reimagined",
  description: "Discover movies, check verified in-player playback, and find official viewing options in one cinematic experience."
};

export const viewport: Viewport = {
  themeColor: "#08090d"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
