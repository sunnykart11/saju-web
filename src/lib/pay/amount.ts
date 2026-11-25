import { getProduct } from "@/config/products";

/** 서버 결제 금액 검증 — products.ts 가격과 요청 amount가 일치해야 함 */
export function expectedAmount(productId: string): number | null {
  const product = getProduct(productId);
  return product?.enabled ? product.price : null;
}

export function assertPaymentAmount(productId: string, amount: number): {
  ok: true;
  amount: number;
} | { ok: false; reason: string; expected: number | null } {
  const expected = expectedAmount(productId);
  if (expected == null) {
    return { ok: false, reason: "unknown_or_disabled_product", expected: null };
  }
  if (!Number.isInteger(amount) || amount !== expected) {
    return { ok: false, reason: "amount_mismatch", expected };
  }
  return { ok: true, amount };
}
