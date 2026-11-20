import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "혜안아씨",
  description: "신년운세 · 평생사주",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
