import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getCanonicalBaseUrl } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(getCanonicalBaseUrl()),
  title: {
    default: "Lyra — Interactive Anime & Visual Creative Hosting",
    template: "%s · Lyra",
  },
  description:
    "Author, direct, and publish interactive anime visual novels, character codices, and kinetic storyboards to instant lyra.host URLs.",
  openGraph: {
    type: "website",
    siteName: "Lyra",
    title: "Lyra — Interactive Anime & Visual Creative Hosting",
    description:
      "Author, direct, and publish interactive anime visual novels, character codices, and kinetic storyboards to instant lyra.host URLs.",
  },
};

export const viewport: Viewport = {
  themeColor: "#f8fafd",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          rel="preload"
          href="/fonts/bricolage-grotesque-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/manrope-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/jetbrains-mono-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-screen bg-paper-ground font-sans text-ink-primary antialiased">
        {children}
      </body>
    </html>
  );
}
