/**
 * 주문 흐름 공용 함수: 주문 만들기(pending) → 결제 승인(paid) → 리포트 생성 시작 → (필요하면) 환불(refunded).
 * 금액은 products.ts가 정한다(클라이언트 금액은 믿지 않는다). 로그에는 주문번호·단계·토스 오류 코드만 남긴다.
 */
import { randomBytes } from "node:crypto";
import { formatProductTitle, getProduct } from "@/config/products";
import { priceInfo } from "@/config/pricing";
import { enqueueGenerate } from "../queue";
import { opsMail } from "../ops-mail";
import { computeChart, type ComputeInput } from "../saju/compute";
import { devNowOverride } from "../now";
import { createViewToken, getJob, getOrder, getRedis, initReport, markOrderFailed, saveJob, saveOrder, updateOrderStatus, type OrderRecord } from "../store";
import { getReportYears } from "../years";
import { cancelPayment, confirmPayment } from "./toss";

/** 테스트에서 토스 호출을 바꿔 끼운다 */
export const payDeps = { confirm: confirmPayment, cancel: cancelPayment };

/** 추측할 수 없는 주문번호(토스 규칙: 영문·숫자·-·_ 6~64자) */
export function newOrderId(): string {
  return `o_${randomBytes(18).toString("base64url")}`;
}

/** 결제창·결제 완료 이벤트에 쓰는 상품명(주문의 연도 기준) */
export const orderNameOf = (o: Pick<OrderRecord, "productId" | "yearRoles">): string => {
  const product = getProduct(o.productId);
  return product ? formatProductTitle(product.title, o.yearRoles) : o.productId;
};

export const reportUrlOf = (o: Pick<OrderRecord, "orderId" | "viewToken">): string => `/report/${encodeURIComponent(o.orderId)}?t=${encodeURIComponent(o.viewToken)}`;

/** 결제 전: 주문을 pending으로 만들고 입력값을 암호화해 job:에 둔다. 금액은 이 시각의 서버 가격으로 저장해 두고, 이미 만든 주문은 그 금액을 그대로 쓴다 */
export async function createPendingOrder(args: { productId: string; input: ComputeInput; email?: string; now?: Date }): Promise<{ order: OrderRecord; orderName: string }> {
  const product = getProduct(args.productId);
  if (!product || !product.enabled) throw new Error("unknown product");
  const now = args.now ?? new Date();
  const yearRoles = getReportYears(now);
  const order: OrderRecord = {
    orderId: newOrderId(),
    productId: product.id,
    // 금액은 서버가 주문을 만드는 시각의 가격(config/pricing.ts — 특가 기간이면 특가). 승인 때는 이 저장 금액과 대조한다
    amount: priceInfo(product.id, now)!.amount,
    // 이메일은 결제 뒤에 받는다(2026-12-24). 예전 화면이 보낸 값이 있으면 그대로 둔다
    email: args.email ?? "",
    status: "pending",
    viewToken: createViewToken(),
    yearRoles,
    createdAt: now.toISOString(),
  };
  await saveOrder(order);
  await saveJob({ orderId: order.orderId, productId: product.id, input: args.input, email: args.email ?? "" });
  return { order, orderName: formatProductTitle(product.title, yearRoles) };
}

/**
 * 리포트 생성 시작(결제 승인 뒤·개발 시작 공용). asOf(승인 시각)로 입력값을 다시 저장하고 연도를 정한 뒤 차트를 먼저 저장해
 * 작성 중 화면이 첫마디를 바로 보여 주게 하고 generate 작업을 발행한다
 */
export async function startOrderGeneration(orderId: string, asOf: string): Promise<void> {
  const job = await getJob(orderId);
  if (!job) throw new Error("job missing");
  const input: ComputeInput = { ...job.input, asOf };
  await saveJob({ ...job, input });
  const yearRoles = getReportYears(new Date(asOf));
  await updateOrderStatus(orderId, { yearRoles });
  await initReport(orderId, computeChart(input));
  await enqueueGenerate(orderId);
}

export type ConfirmResult = { ok: true; reportUrl: string; orderName: string; amount: number; already?: boolean } | { ok: false; reason: "not_found" | "amount_mismatch" | "busy" | "refunded" | "toss"; code?: string };

/**
 * 결제 승인. 금액이 주문 금액과 다르면 승인하지 않는다. 이미 처리된 주문(새로고침·뒤로 가기·중복 요청)은 승인을 다시 부르지 않고 리포트 주소를 준다.
 * 토스의 ALREADY_PROCESSED_PAYMENT도 성공으로 본다.
 */
export async function confirmOrder(args: { orderId: string; paymentKey: string; amount: number }): Promise<ConfirmResult> {
  const order = await getOrder(args.orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (order.status === "refunded") return { ok: false, reason: "refunded" };
  if (order.status !== "pending") return { ok: true, reportUrl: reportUrlOf(order), orderName: orderNameOf(order), amount: order.amount, already: true };
  if (!Number.isFinite(args.amount) || args.amount !== order.amount) {
    console.error("pay confirm amount mismatch", args.orderId);
    return { ok: false, reason: "amount_mismatch" };
  }
  // 같은 주문의 승인이 동시에 두 번 오면 하나만 진행한다
  const lock = await getRedis().set(`lock:confirm:${args.orderId}`, "1", { nx: true, ex: 60 });
  if (lock !== "OK") return { ok: false, reason: "busy" };
  const r = await payDeps.confirm({ paymentKey: args.paymentKey, orderId: args.orderId, amount: order.amount });
  if (!r.ok && r.code !== "ALREADY_PROCESSED_PAYMENT") {
    console.error("pay confirm failed", args.orderId, r.code);
    await getRedis().del(`lock:confirm:${args.orderId}`);
    return { ok: false, reason: "toss", code: r.code };
  }
  const approvedAt = (r.ok && r.approvedAt) || new Date().toISOString();
  await updateOrderStatus(args.orderId, { status: "paid", paymentKey: args.paymentKey, approvedAt });
  console.log("pay confirmed", args.orderId, r.ok ? "" : "already processed");
  // 리포트 기준 시각 = 승인 시각(개발에서 DEV_NOW가 있으면 그 시각)
  const asOf = devNowOverride(process.env)?.toISOString() ?? approvedAt;
  try {
    await startOrderGeneration(args.orderId, asOf);
  } catch (e) {
    // 결제는 됐는데 생성을 시작하지 못하면 실패로 두고 환불한다(고객은 리포트 화면에서 실패 안내를 본다)
    console.error("start generation failed", args.orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
    await markOrderFailed(args.orderId, "start generation failed", { refundNeeded: true });
    await refundOrder(args.orderId, "GENERATION_FAILED");
  }
  return { ok: true, reportUrl: reportUrlOf(order), orderName: orderNameOf(order), amount: order.amount };
}

/** 환불 사유 코드 → 토스 취소 사유(고객 정보 없음) */
const REASON_TEXT: Record<string, string> = {
  GENERATION_FAILED: "리포트 생성 실패",
  HELD_TIMEOUT: "24시간 내 발송 불가",
  CUSTOMER_REQUEST: "고객 요청",
  ERROR: "내용 오류",
};

export type RefundResult = { ok: true; already?: boolean } | { ok: false; reason: "not_found" | "no_payment" | "toss"; code?: string };

/** 결제 취소(환불). 멱등 키 refund-{주문번호}. 취소되면 refunded로 바꾸고 운영자에게 주문번호·사유 코드만 알린다 */
export async function refundOrder(orderId: string, reasonCode: string): Promise<RefundResult> {
  const order = await getOrder(orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (order.status === "refunded") return { ok: true, already: true };
  if (!order.paymentKey) {
    console.error("refund skipped (no paymentKey)", orderId);
    return { ok: false, reason: "no_payment" };
  }
  const r = await payDeps.cancel({ paymentKey: order.paymentKey, cancelReason: REASON_TEXT[reasonCode] ?? reasonCode.slice(0, 50), idempotencyKey: `refund-${orderId}` });
  if (!r.ok && r.code !== "ALREADY_CANCELED_PAYMENT") {
    console.error("refund failed", orderId, r.code);
    await opsMail(orderId, `[환불 실패] 주문 ${orderId}`, [`주문 ${orderId} 환불(결제 취소)이 실패했습니다.`, `사유 코드: ${reasonCode}`, `토스 오류 코드: ${r.code}`], "refundfail");
    return { ok: false, reason: "toss", code: r.code };
  }
  await updateOrderStatus(orderId, { status: "refunded", refundedAt: new Date().toISOString(), refundReason: reasonCode });
  console.log("refunded", orderId, reasonCode);
  await opsMail(orderId, `[환불 완료] 주문 ${orderId}`, [`주문 ${orderId} 결제를 취소(환불)했습니다.`, `사유 코드: ${reasonCode}`], "refunded");
  return { ok: true };
}
