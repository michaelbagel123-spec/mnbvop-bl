import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "REDGLASS — Cinema, without the noise",
  description: "Discover films, play verified open-license cinema, and find where to watch everything else.",
  themeColor: "#100608"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
