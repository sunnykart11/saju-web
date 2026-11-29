import { Suspense } from "react";
import { connection } from "next/server";
import { ProductFlow } from "@/components/ProductFlow";
import { ProductShellFallback } from "@/components/ProductShell";
import { PRODUCTS } from "@/config/products";
import { reportNow } from "@/lib/now";
import { getReportYears } from "@/lib/years";

async function LifetimeFlow() {
  await connection();
  const years = getReportYears(reportNow());
  return <ProductFlow productId="lifetime" years={years} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<ProductShellFallback color={PRODUCTS.lifetime.theme.main} />}>
      <LifetimeFlow />
    </Suspense>
  );
}
