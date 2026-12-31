import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { HomeScreen } from "@/components/disciple/HomeScreen";
import { ProductFlow } from "@/components/ProductFlow";
import { ProductShellFallback } from "@/components/ProductShell";
import { discipleMode } from "@/config/disciples";
import { PRODUCTS } from "@/config/products";
import { reportNow } from "@/lib/now";
import { getReportYears } from "@/lib/years";

export const metadata: Metadata = { title: "제자 상담소 · 혜안아씨", robots: { index: false, follow: false } };

/** 새 광고가 쓰는 주소이자 제자 화면에서 뒤로 돌아오는 곳: 열기 전에도 새 첫 화면을 보여 준다. 상담소를 껐으면 혜안아씨 전체 사주 */
async function AskHome() {
  await connection();
  const now = reportNow();
  return discipleMode() === "off" ? <ProductFlow productId="lifetime" years={getReportYears(now)} askOpen={false} /> : <HomeScreen now={now} />;
}

export default function AskHomePage() {
  return (
    <Suspense fallback={<ProductShellFallback color={PRODUCTS.lifetime.theme.main} />}>
      <AskHome />
    </Suspense>
  );
}
