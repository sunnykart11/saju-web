/**
 * 주문 흐름 공용 함수: 주문 만들기(pending) → 결제 승인(paid) → 리포트 생성 시작 → (필요하면) 환불(refunded).
 * 복주머니 주문은 생성 대신 복주머니를 넣어 준다(credited, pouch-orders.ts).
 * 금액은 products.ts·pouch.ts가 정한다(클라이언트 금액은 믿지 않는다). 로그에는 주문번호·단계·토스 오류 코드만 남긴다.
 */
import { randomBytes } from "node:crypto";
import { pouchOrderName, pouchProductId, type PouchPack } from "@/config/pouch";
import { formatProductTitle, getProduct } from "@/config/products";
import { priceInfo } from "@/config/pricing";
import { getMember } from "../member/members";
import { enqueueGenerate } from "../queue";
import { opsMail } from "../ops-mail";
import { computeChart, type ComputeInput } from "../saju/compute";
import { devNowOverride } from "../now";
import { createViewToken, getJob, getOrder, getRedis, initReport, markOrderFailed, saveJob, saveOrder, updateOrderStatus, type OrderRecord } from "../store";
import { getReportYears } from "../years";
import { creditPouchOrder, refundPouchOrder } from "./pouch-orders";
import { cancelReasonText, payDeps } from "./toss";

export { payDeps };

/** 추측할 수 없는 주문번호(토스 규칙: 영문·숫자·-·_ 6~64자). 복주머니 주문은 p_로 시작한다 */
export function newOrderId(kind: "o" | "p" = "o"): string {
  return `${kind}_${randomBytes(18).toString("base64url")}`;
}

/** 결제창·결제 완료 이벤트에 쓰는 상품명(주문의 연도 기준) */
export const orderNameOf = (o: Pick<OrderRecord, "productId" | "yearRoles" | "pouch">): string => {
  if (o.pouch) return pouchOrderName(o.pouch.count);
  const product = getProduct(o.productId);
  return product ? formatProductTitle(product.title, o.yearRoles) : o.productId;
};

export const reportUrlOf = (o: Pick<OrderRecord, "orderId" | "viewToken">): string => `/report/${encodeURIComponent(o.orderId)}?t=${encodeURIComponent(o.viewToken)}`;
/** 결제 뒤 갈 화면: 리포트 주문은 리포트, 복주머니 주문은 충전하러 오기 전 화면 */
const nextUrlOf = (o: OrderRecord): string => (o.pouch ? `${o.pouch.back}?paid=1` : reportUrlOf(o));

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

/** 복주머니 주문(pending). 금액·개수는 가격표(config/pouch.ts)가 정한다. back은 결제 뒤 돌아갈 우리 화면(safeBack을 거친 값) */
export async function createPouchOrder(args: { userId: string; pack: PouchPack; back: string; now?: Date }): Promise<{ order: OrderRecord; orderName: string }> {
  const now = args.now ?? new Date();
  const order: OrderRecord = {
    orderId: newOrderId("p"),
    productId: pouchProductId(args.pack.count),
    amount: args.pack.price,
    email: "",
    status: "pending",
    viewToken: createViewToken(),
    yearRoles: getReportYears(now),
    createdAt: now.toISOString(),
    pouch: { userId: args.userId, count: args.pack.count, back: args.back },
  };
  await saveOrder(order);
  return { order, orderName: orderNameOf(order) };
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

export type ConfirmResult =
  | { ok: true; /** 결제 뒤 갈 화면 */ reportUrl: string; orderName: string; amount: number; already?: boolean; /** 복주머니 주문 */ pouch?: boolean }
  | { ok: false; reason: "not_found" | "amount_mismatch" | "busy" | "refunded" | "member_gone" | "toss"; code?: string };

/**
 * 결제 승인. 금액이 주문 금액과 다르면 승인하지 않는다. 이미 처리된 주문(새로고침·뒤로 가기·중복 요청)은 승인을 다시 부르지 않고 리포트 주소를 준다.
 * 토스의 ALREADY_PROCESSED_PAYMENT도 성공으로 본다.
 */
export async function confirmOrder(args: { orderId: string; paymentKey: string; amount: number }): Promise<ConfirmResult> {
  const order = await getOrder(args.orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (order.status === "refunded") return { ok: false, reason: "refunded" };
  const done: ConfirmResult = { ok: true, reportUrl: nextUrlOf(order), orderName: orderNameOf(order), amount: order.amount, ...(order.pouch ? { pouch: true } : {}) };
  if (order.status !== "pending") {
    // 넣어 주다 끊긴 복주머니는 새로고침만 해도 채워진다(이미 넣었으면 아무 일도 하지 않는다)
    if (order.pouch && !(await givePouches(args.orderId))) return { ok: false, reason: "refunded" };
    return { ...done, already: true };
  }
  if (!Number.isFinite(args.amount) || args.amount !== order.amount) {
    console.error("pay confirm amount mismatch", args.orderId);
    return { ok: false, reason: "amount_mismatch" };
  }
  // 그사이 탈퇴한 회원의 주문은 승인하지 않는다(돈이 나가지 않는다)
  if (order.pouch && !(await getMember(order.pouch.userId))) return { ok: false, reason: "member_gone" };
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
  if (order.pouch) return (await givePouches(args.orderId)) ? done : { ok: false, reason: "refunded" };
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
  return done;
}

/** 산 복주머니를 넣어 준다. 그사이 회원이 사라졌으면 전액 환불하고 false. 넣는 중 오류는 던진다(새로고침하거나 감시 작업이 다시 넣는다) */
export async function givePouches(orderId: string): Promise<boolean> {
  if ((await creditPouchOrder(orderId)) !== "gone") return true;
  await refundPouchOrder(orderId, "MEMBER_GONE", { full: true });
  return false;
}

export type RefundResult = { ok: true; already?: boolean } | { ok: false; reason: "not_found" | "no_payment" | "toss"; code?: string };

/** 리포트 주문의 결제 취소(환불). 멱등 키 refund-{주문번호}. 취소되면 refunded로 바꾸고 운영자에게 주문번호·사유 코드만 알린다. 복주머니는 refundPouchOrder */
export async function refundOrder(orderId: string, reasonCode: string): Promise<RefundResult> {
  const order = await getOrder(orderId);
  if (!order || order.pouch) return { ok: false, reason: "not_found" };
  if (order.status === "refunded") return { ok: true, already: true };
  if (!order.paymentKey) {
    console.error("refund skipped (no paymentKey)", orderId);
    return { ok: false, reason: "no_payment" };
  }
  const r = await payDeps.cancel({ paymentKey: order.paymentKey, cancelReason: cancelReasonText(reasonCode), idempotencyKey: `refund-${orderId}` });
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
