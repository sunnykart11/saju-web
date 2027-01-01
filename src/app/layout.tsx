import type { Metadata } from "next";
import { Suspense } from "react";
import type React from "react";
import { Noto_Sans_KR, Noto_Serif_KR } from "next/font/google";
import "./globals.css";
import { MetaPixel } from "@/components/MetaPixel";
import { OnlinePing } from "@/components/OnlinePing";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { SiteFooter } from "@/components/SiteFooter";

const notoSans = Noto_Sans_KR({
  subsets: ["latin"],
  // 쓰는 굵기만(굵게 700은 600으로 그린다) — 첫 화면 글꼴 파일 줄이기(2026-12-20)
  weight: ["400", "500", "600"],
  variable: "--font-noto-sans",
  display: "swap",
});

const notoSerif = Noto_Serif_KR({
  subsets: ["latin"],
  // 명조는 제목(semibold)에만 쓴다. 첫 화면에서 미리 받지 않는다
  weight: ["600"],
  variable: "--font-noto-serif",
  display: "swap",
  preload: false,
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
        <Suspense fallback={null}>
          <OnlinePing />
        </Suspense>
      </body>
    </html>
  );
}
