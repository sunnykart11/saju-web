/**
 * 주문 흐름 공용 함수: 주문 만들기(pending) → 결제 승인(paid) → 리포트 생성 시작 → (필요하면) 환불(refunded).
 * 복주머니 주문은 생성 대신 복주머니를 넣어 준다(credited, pouch-orders.ts).
 * 가입하지 않은 손님의 질문 하나 주문은 승인까지만 하고, 답은 손님 화면이 받아 간다(answered, disciple/guest.ts).
 * 금액은 products.ts·pouch.ts가 정한다(클라이언트 금액은 믿지 않는다). 로그에는 주문번호·단계·토스 오류 코드만 남긴다.
 */
import { randomBytes } from "node:crypto";
import { ASK_ORDER_NAME, ASK_PRODUCT_ID, POUCH_UNIT_PRICE, pouchOrderName, pouchProductId, type PouchPack } from "@/config/pouch";
import type { DiscipleId } from "@/config/disciples";
import { formatProductTitle, getProduct } from "@/config/products";
import { priceInfo } from "@/config/pricing";
import { withLock } from "../lock";
import { getMember } from "../member/members";
import { enqueueGenerate } from "../queue";
import { opsMail } from "../ops-mail";
import { computeChart, type ComputeInput } from "../saju/compute";
import { devNowOverride } from "../now";
import { createViewToken, getJob, getOrder, initReport, markOrderFailed, saveJob, saveOrder, updateOrderStatus, type OrderRecord } from "../store";
import { getReportYears } from "../years";
import { creditPouchOrder, reclaimPouches, refundPouchOrder } from "./pouch-orders";
import { cancelReasonText, payDeps, type TossPayment, type TossResult } from "./toss";

export { payDeps };

/** 추측할 수 없는 주문번호(토스 규칙: 영문·숫자·-·_ 6~64자). 복주머니 주문은 p_로, 질문 하나 주문은 q_로 시작한다 */
export function newOrderId(kind: "o" | "p" | "q" = "o"): string {
  return `${kind}_${randomBytes(18).toString("base64url")}`;
}

/** 결제창·결제 완료 이벤트에 쓰는 상품명(주문의 연도 기준) */
export const orderNameOf = (o: Pick<OrderRecord, "productId" | "yearRoles" | "pouch" | "ask">): string => {
  if (o.pouch) return pouchOrderName(o.pouch.count);
  if (o.ask) return ASK_ORDER_NAME;
  const product = getProduct(o.productId);
  return product ? formatProductTitle(product.title, o.yearRoles) : o.productId;
};

export const reportUrlOf = (o: Pick<OrderRecord, "orderId" | "viewToken">): string => `/report/${encodeURIComponent(o.orderId)}?t=${encodeURIComponent(o.viewToken)}`;
/** 결제 뒤 갈 화면: 리포트 주문은 리포트, 복주머니 주문은 충전하러 오기 전 화면, 질문 하나 주문은 묻던 대화창 */
const nextUrlOf = (o: OrderRecord): string => (o.pouch ? `${o.pouch.back}?paid=1` : o.ask ? `/ask/${o.ask.who}` : reportUrlOf(o));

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
    pouch: { userId: args.userId, count: args.pack.count, back: args.back, ...(args.pack.deal ? { deal: true } : {}) },
  };
  await saveOrder(order);
  return { order, orderName: orderNameOf(order) };
}

/** 가입하지 않은 손님의 질문 하나 주문(pending). 값은 질문 하나의 값(config/pouch.ts)이고, 어느 질문인지는 손님의 대화에만 적는다(disciple/guest.ts attachOrder) */
export async function createAskOrder(args: { guest: string; who: DiscipleId; now?: Date }): Promise<{ order: OrderRecord; orderName: string }> {
  const now = args.now ?? new Date();
  const order: OrderRecord = {
    orderId: newOrderId("q"),
    productId: ASK_PRODUCT_ID,
    amount: POUCH_UNIT_PRICE,
    email: "",
    status: "pending",
    viewToken: createViewToken(),
    yearRoles: getReportYears(now),
    createdAt: now.toISOString(),
    ask: { guest: args.guest, who: args.who },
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
  | { ok: true; /** 결제 뒤 갈 화면 */ reportUrl: string; orderName: string; amount: number; already?: boolean; /** 복주머니 주문 */ pouch?: boolean; /** 질문 하나 주문이면 손님의 대화 번호(쿠키로만 준다) */ guest?: string }
  /** checking: 돈이 나갔는지 아직 모른다. 화면이 다시 물어보고, 창을 닫았으면 감시 작업이 마저 확인한다 */
  | { ok: false; reason: "not_found" | "amount_mismatch" | "busy" | "refunded" | "member_gone" | "toss" | "checking"; code?: string };

/** 승인 요청의 결과. unknown: 돈이 나갔는지 아직 모른다 */
type Approval = { state: "paid"; approvedAt: string } | { state: "refused" | "unknown"; code: string };
/** 거절이 아니라 '이미 받은 요청'이라는 답. 우리 주문의 결제인지 찾아봐야 안다 */
const TAKEN = ["ALREADY_PROCESSED_PAYMENT", "ALREADY_PROCESSING_REQUEST"];

/** 토스에 승인을 요청한다. 분명한 거절(4xx)이 아니면 — 응답을 못 받음·토스 쪽 오류·이미 받은 요청 — 결제를 찾아보고 정한다 */
async function approve(order: OrderRecord, paymentKey: string): Promise<Approval> {
  const r = await payDeps.confirm({ paymentKey, orderId: order.orderId, amount: order.amount }).catch((): TossResult => ({ ok: false, code: "NETWORK", message: "", status: 0 }));
  if (!r.ok) return r.status >= 400 && r.status < 500 && !TAKEN.includes(r.code) ? { state: "refused", code: r.code } : lookUp(order, paymentKey, r.code);
  if (!r.state || r.state === "DONE") return { state: "paid", approvedAt: r.approvedAt || new Date().toISOString() };
  // 가상계좌처럼 입금을 기다리는 결제는 받지 않는다(입금을 알려 받는 길이 없다). 나중에 입금하지 못하게 바로 취소한다
  await payDeps.cancel({ paymentKey, cancelReason: cancelReasonText("NO_DEPOSIT"), idempotencyKey: `nodeposit-${order.orderId}` }).catch(() => undefined);
  return { state: "refused", code: r.state };
}

/** 이 결제가 이 주문의 것이고 승인이 끝났는지 토스에 물어본다. 다른 주문의 결제로 이 주문을 끝내지 못한다 */
async function lookUp(order: OrderRecord, paymentKey: string, code: string): Promise<Approval> {
  let p: TossPayment | null;
  try {
    p = await payDeps.find(paymentKey);
  } catch {
    return { state: "unknown", code };
  }
  if (!p) return { state: "refused", code: "NOT_FOUND_PAYMENT" };
  if (p.orderId !== order.orderId || p.totalAmount !== order.amount) return { state: "refused", code: "OTHER_PAYMENT" };
  if (p.state === "DONE") return { state: "paid", approvedAt: p.approvedAt || new Date().toISOString() };
  return p.state === "READY" || p.state === "IN_PROGRESS" ? { state: "unknown", code } : { state: "refused", code: p.state || code };
}

/**
 * 결제 승인. 금액이 주문 금액과 다르면 승인하지 않는다. 이미 처리된 주문(새로고침·뒤로 가기·중복 요청)은 승인을 다시 부르지 않고 리포트 주소를 준다.
 * 주소에는 열람 토큰이 들어 있으므로, 이미 처리된 주문은 그 결제를 한 사람(결제 키를 아는 화면)에게만 준다.
 */
export async function confirmOrder(args: { orderId: string; paymentKey: string; amount: number }): Promise<ConfirmResult> {
  const order = await getOrder(args.orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (order.status !== "pending") return alreadyPaid(order, args.paymentKey);
  if (!Number.isFinite(args.amount) || args.amount !== order.amount) {
    console.error("pay confirm amount mismatch", args.orderId);
    return { ok: false, reason: "amount_mismatch" };
  }
  // 그사이 탈퇴한 회원의 주문은 승인하지 않는다(돈이 나가지 않는다)
  if (order.pouch && !(await getMember(order.pouch.userId))) return { ok: false, reason: "member_gone" };
  // 같은 주문의 승인이 동시에 두 번 오면 하나만 진행한다
  return (await withLock(confirmLock(args.orderId), CONFIRM_LOCK_SECONDS, () => confirmLocked(args))) ?? { ok: false, reason: "busy" };
}

const confirmLock = (orderId: string) => `lock:confirm:${orderId}`;
/** 조회(10초)·승인(40초)·조회(10초)가 모두 늦어져도 남는 시간 */
const CONFIRM_LOCK_SECONDS = 90;
const doneOf = (o: OrderRecord) => ({ ok: true as const, reportUrl: nextUrlOf(o), orderName: orderNameOf(o), amount: o.amount, ...(o.pouch ? { pouch: true } : {}), ...(o.ask ? { guest: o.ask.guest } : {}) });

/** 이미 처리된 주문을 다시 확인할 때(새로고침 등) */
async function alreadyPaid(order: OrderRecord, paymentKey: string): Promise<ConfirmResult> {
  if (order.status === "refunded") return { ok: false, reason: "refunded" };
  if (order.paymentKey !== paymentKey) return { ok: false, reason: "not_found" };
  // 넣어 주다 끊긴 복주머니는 새로고침만 해도 채워진다(이미 넣었으면 아무 일도 하지 않는다)
  if (order.pouch && !(await givePouches(order.orderId))) return { ok: false, reason: "refunded" };
  return { ...doneOf(order), already: true };
}

async function confirmLocked({ orderId, paymentKey }: { orderId: string; paymentKey: string }): Promise<ConfirmResult> {
  // 잠근 뒤에 다시 읽는다: 바로 앞의 요청이나 감시 작업이 방금 끝냈을 수 있다
  const order = await getOrder(orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (order.status !== "pending") return alreadyPaid(order, paymentKey);
  // 앞서 승인을 요청하고 답을 못 받은 결제가 있으면 그것부터 확인한다(이미 낸 돈을 놓치거나 한 주문에 두 번 내지 않게)
  if (order.confirming) {
    const { key } = order.confirming;
    const earlier = await lookUp(order, key, "EARLIER");
    if (earlier.state === "paid") return finishPaid(order, key, earlier.approvedAt);
    if (earlier.state === "unknown" && key !== paymentKey) return { ok: false, reason: "checking", code: earlier.code };
  }
  // 토스를 부르기 전에 결제 키를 적어 둔다. 응답을 못 받거나 서버가 꺼져도 감시 작업이 이 키로 결제가 됐는지 찾는다
  await updateOrderStatus(orderId, { confirming: { key: paymentKey, at: new Date().toISOString() } });
  const a = await approve(order, paymentKey);
  if (a.state === "paid") return finishPaid(order, paymentKey, a.approvedAt);
  console.error("pay confirm", a.state, orderId, a.code);
  if (a.state === "unknown") return { ok: false, reason: "checking", code: a.code };
  await updateOrderStatus(orderId, { confirming: undefined });
  return { ok: false, reason: "toss", code: a.code };
}

/** 승인이 끝난 주문: paid로 바꾸고 리포트를 만들기 시작하거나 복주머니를 넣어 준다 */
async function finishPaid(order: OrderRecord, paymentKey: string, approvedAt: string): Promise<ConfirmResult> {
  await updateOrderStatus(order.orderId, { status: "paid", paymentKey, approvedAt, confirming: undefined });
  console.log("pay confirmed", order.orderId);
  if (order.pouch) return (await givePouches(order.orderId)) ? doneOf(order) : { ok: false, reason: "refunded" };
  // 답은 손님 화면이 열리면 들려준다. 돌아오지 않으면 감시 작업이 취소한다
  if (order.ask) return doneOf(order);
  // 리포트 기준 시각 = 승인 시각(개발에서 DEV_NOW가 있으면 그 시각)
  const asOf = devNowOverride(process.env)?.toISOString() ?? approvedAt;
  try {
    await startOrderGeneration(order.orderId, asOf);
  } catch (e) {
    // 결제는 됐는데 생성을 시작하지 못하면 실패로 두고 환불한다(고객은 리포트 화면에서 실패 안내를 본다)
    console.error("start generation failed", order.orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
    await markOrderFailed(order.orderId, "start generation failed", { refundNeeded: true });
    await refundOrder(order.orderId, "GENERATION_FAILED");
  }
  return doneOf(order);
}

/**
 * 승인 응답을 못 받고 멈춘 주문을 감시 작업이 다시 본다. 새로 승인하지는 않고, 이미 결제된 것만 이어서 처리한다.
 * 결제되지 않았으면 표시를 지운다. true면 돈이 나간 주문을 찾아 끝냈다는 뜻이다(손님이 창을 닫았을 수 있어 운영자에게 알린다)
 */
export async function recoverPayment(orderId: string): Promise<boolean> {
  const found = await withLock(confirmLock(orderId), CONFIRM_LOCK_SECONDS, async () => {
    const order = await getOrder(orderId);
    if (order?.status !== "pending" || !order.confirming) return false;
    const { key } = order.confirming;
    const a = await lookUp(order, key, "UNKNOWN");
    if (a.state === "refused") await updateOrderStatus(orderId, { confirming: undefined });
    if (a.state !== "paid") return false;
    await finishPaid(order, key, a.approvedAt);
    const next = order.pouch ? "복주머니는 주문한 회원에게 넣었습니다." : order.ask ? "질문 하나를 산 주문입니다. 손님 화면이 열리면 답을 들려주고, 15분 안에 열리지 않으면 저절로 취소합니다." : "리포트를 만들기 시작했습니다. 손님이 화면을 닫았을 수 있으니, 문의가 오면 이 주문번호로 찾아 주세요.";
    await opsMail(orderId, `[늦게 확인된 결제] 주문 ${orderId}`, [`주문 ${orderId}은 결제가 됐는데 토스의 응답을 늦게 확인했습니다.`, next], "latepay");
    return true;
  });
  return found ?? false;
}

/** 산 복주머니를 넣어 준다. 그사이 회원이 사라졌으면 전액 환불하고 false. 환불하는 중인 주문도 false. 넣는 중 오류는 던진다(새로고침하거나 감시 작업이 다시 넣는다) */
export async function givePouches(orderId: string): Promise<boolean> {
  const r = await creditPouchOrder(orderId);
  if (r === "refunding") return false;
  if (r !== "gone") return true;
  await refundPouchOrder(orderId, "MEMBER_GONE", { full: true });
  return false;
}

/**
 * 토스 상점관리자에서 직접 취소한 결제를 우리 주문에도 반영한다(2027-01-01). 감시 작업과 웹훅이 부른다. 웹훅의 글은 믿지 않고 토스에 다시 물어본 것만 본다.
 * 전액 취소면 복주머니는 남은 만큼 거두고, 리포트는 환불한 주문으로 바꾼다(리포트 화면이 "환불된 주문이야."가 되고 남은 생성·발송도 멈춘다).
 * 일부만 취소한 것은 몇 개를 거둘지 정할 수 없어 운영자에게 한 번 알리기만 한다. 무엇이든 바꿨으면 true
 */
export async function syncCancelled(orderId: string, now = new Date()): Promise<boolean> {
  const order = await getOrder(orderId);
  if (!order?.paymentKey || order.status === "refunded" || order.refunding) return false;
  const p = await payDeps.find(order.paymentKey);
  if (!p || p.orderId !== orderId) return false;
  if (p.state === "PARTIAL_CANCELED" && !order.partialAt) {
    await updateOrderStatus(orderId, { partialAt: now.toISOString() });
    await opsMail(orderId, `[토스 일부 취소] 주문 ${orderId}`, [`토스 상점관리자에서 일부만 취소된 결제입니다. 복주머니나 리포트는 그대로 두었습니다.`, order.pouch ? "복주머니를 거두려면 /admin/pouch에서 정리해 주세요." : "필요하면 토스에서 전액을 취소해 주세요."], "partial");
    return true;
  }
  if (p.state !== "CANCELED") return false;
  if (order.pouch) return reclaimPouches(orderId, now);
  await updateOrderStatus(orderId, { status: "refunded", refundAmount: order.amount, refundedAt: now.toISOString(), refundReason: "TOSS_CONSOLE" });
  console.log("order refunded (toss console)", orderId);
  await opsMail(
    orderId,
    `[토스 취소 반영] 주문 ${orderId}`,
    [order.ask ? "토스 상점관리자에서 취소된 질문 하나 결제입니다. 환불한 주문으로 바꿨습니다." : "토스 상점관리자에서 취소된 리포트 결제입니다. 환불한 주문으로 바꿨습니다(리포트 화면에는 환불된 주문이라고 나옵니다)."],
    "reclaimed",
  );
  return true;
}

export type RefundResult = { ok: true; already?: boolean } | { ok: false; reason: "not_found" | "no_payment" | "toss"; code?: string };

/** 리포트 주문과 질문 하나 주문의 결제 취소(환불). 멱등 키 refund-{주문번호}. 취소되면 refunded로 바꾸고 운영자에게 주문번호·사유 코드만 알린다. 복주머니는 refundPouchOrder */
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
