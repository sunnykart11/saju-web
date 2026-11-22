import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProductFlow } from "@/components/ProductFlow";
import { ProductShellFallback } from "@/components/ProductShell";
import { PRODUCTS, type ProductId } from "@/config/products";
import { getReportYears } from "@/lib/years";

type Props = {
  params: Promise<{ productId: string }>;
};

async function ProductFlowLoader({ params }: Props) {
  await connection();
  const { productId } = await params;
  const product = PRODUCTS[productId as ProductId];
  if (!product || !product.enabled) notFound();
  const years = getReportYears(new Date());
  return <ProductFlow productId={product.id as ProductId} years={years} />;
}

export default function ProductPage(props: Props) {
  return (
    <Suspense fallback={<ProductShellFallback />}>
      <ProductFlowLoader {...props} />
    </Suspense>
  );
}
