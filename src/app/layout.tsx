import type { Metadata } from "next";
import type React from "react";
import { Noto_Sans_KR, Noto_Serif_KR } from "next/font/google";
import "./globals.css";
import { MetaPixel } from "@/components/MetaPixel";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { SiteFooter } from "@/components/SiteFooter";

const notoSans = Noto_Sans_KR({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sans",
  display: "swap",
});

const notoSerif = Noto_Serif_KR({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-noto-serif",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "혜안아씨",
  description: "신년운세 · 평생사주",
  openGraph: {
    title: "혜안아씨",
    description: "신년운세 · 평생사주",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "혜안아씨" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "혜안아씨",
    description: "신년운세 · 평생사주",
    images: ["/og.jpg"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className={`${notoSans.variable} ${notoSerif.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <SiteFooter />
        <SiteAnalytics />
        <MetaPixel />
      </body>
    </html>
  );
}
