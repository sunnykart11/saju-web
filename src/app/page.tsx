import { Suspense } from "react";
import { connection } from "next/server";
import { HomeScreen } from "@/components/disciple/HomeScreen";
import { ProductFlow } from "@/components/ProductFlow";
import { ProductShellFallback } from "@/components/ProductShell";
import { discipleMode } from "@/config/disciples";
import { PRODUCTS } from "@/config/products";
import { homeKind, type HomeQuery } from "@/lib/home";
import { reportNow } from "@/lib/now";
import { getReportYears } from "@/lib/years";

type Props = { searchParams: Promise<HomeQuery> };

/** 첫 화면: 제자 상담소를 열었으면 새 첫 화면(광고로 와도), 아니면(또는 초대 링크로 왔으면) 혜안아씨 전체 사주 */
async function Home({ searchParams }: Props) {
  await connection();
  const now = reportNow();
  const mode = discipleMode();
  if (homeKind(mode, await searchParams) === "shop") return <HomeScreen now={now} />;
  return <ProductFlow productId="lifetime" years={getReportYears(now)} askOpen={mode === "open"} />;
}

export default function HomePage(props: Props) {
  return (
    <Suspense fallback={<ProductShellFallback color={PRODUCTS.lifetime.theme.main} />}>
      <Home {...props} />
    </Suspense>
  );
}
