import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

// Day 2: the OnchainKit provider is gone (retired) and with it the
// `crypto.randomUUID()` that forced `await connection()` + `instant = false`
// in the Day-1 layout. Plain wagmi providers have no such issue, so this is
// a normal layout again and the page can be statically prerendered.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Stock Moments — NVDA moves, minted on Base",
  description:
    "Collectible moment NFTs for big NVDA moves, plus a Zora community coin. Base Stocks Maxxing, Meme track.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
      <Providers>{children}</Providers>
    </body>
    </html>
  );
}
