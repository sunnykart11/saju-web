import { givePouches, recoverPayment } from "../pay/orders";
import { refundPouchOrder } from "../pay/pouch-orders";
import { enqueueGenerate, enqueueSend } from "../queue";
import { getOrder, getOrderEmail, getReport, listOpenOrderIds, markOrderFailed, markWatchdogAttempted, updateOrderStatus, WATCHDOG_AGE_MS, type OrderRecord } from "../store";
import { notifyGenerationFailed } from "./hold";

type WatchdogResult = { checked: number; requeued: number; failed: number; skipped: number };

/** 승인을 요청하고 이만큼 지나도 결과를 모르면 토스에 물어본다. 승인 요청 하나는 1분을 넘기지 않는다 */
const CONFIRM_STUCK_MS = 5 * 60 * 1000;

/**
 * 10분마다 멈춘 주문의 남은 작업만 다시 발행한다(생성 또는 발송). 한 번 다시 돌린 뒤에도 멈춰 있으면 failed.
 * 복주머니 주문은 리포트를 만들지 않는다: 넣어 주다 멈췄으면 다시 넣고, 환불하다 멈췄으면 이어서 환불한다.
 * 결제 승인의 답을 못 받은 주문(confirming)은 정말 결제됐는지 찾아본다.
 */
export async function runWatchdog(nowMs = Date.now()): Promise<WatchdogResult> {
  const result: WatchdogResult = { checked: 0, requeued: 0, failed: 0, skipped: 0 };
  for (const orderId of await listOpenOrderIds()) {
    const order = await getOrder(orderId);
    if (order?.status === "pending" && order.confirming) {
      if (nowMs - Date.parse(order.confirming.at) >= CONFIRM_STUCK_MS && (await recoverPayment(orderId).catch(() => false))) result.requeued++;
      else result.skipped++;
      continue;
    }
    if (order?.pouch) {
      if (await resumePouchOrder(order, nowMs)) result.requeued++;
      else result.skipped++;
      continue;
    }
    // 공개(ready)됐는데 이메일이 있고 15분이 지나도 메일이 안 갔으면 발송을 한 번만 다시 건다(이메일 저장 때 발행이 빠진 경우)
    if (order?.status === "ready" && !order.mailRetryAt && nowMs - Date.parse(order.releasedAt ?? order.createdAt) >= WATCHDOG_AGE_MS && (await getOrderEmail(order))) {
      await enqueueSend(orderId);
      await updateOrderStatus(orderId, { mailRetryAt: new Date(nowMs).toISOString() });
      result.requeued++;
      console.log("watchdog requeue mail", orderId);
      continue;
    }
    if (!order || (order.status !== "paid" && order.status !== "generating")) {
      result.skipped++;
      continue;
    }
    const age = nowMs - Date.parse(order.createdAt);
    if (!Number.isFinite(age) || age < WATCHDOG_AGE_MS) {
      result.skipped++;
      continue;
    }
    result.checked++;
    const report = await getReport(orderId);
    const step = report?.content ? "send" : "generate";
    if (report?.watchdogAttempted) {
      const since = order.watchdogAt ? nowMs - Date.parse(order.watchdogAt) : age;
      if (since >= WATCHDOG_AGE_MS) {
        await markOrderFailed(orderId, `watchdog: ${step} still pending`, { refundNeeded: step === "generate" });
        if (step === "generate") await notifyGenerationFailed(orderId, "watchdog: generate still pending");
        result.failed++;
      } else {
        result.skipped++;
      }
      continue;
    }
    if (step === "generate") await enqueueGenerate(orderId);
    else await enqueueSend(orderId);
    await markWatchdogAttempted(orderId);
    result.requeued++;
    console.log("watchdog requeue", step, orderId);
  }
  return result;
}

/** 멈춘 복주머니 주문을 이어서 끝낸다. 할 일이 없으면 false. 오류가 나도 다른 주문의 점검은 계속한다 */
async function resumePouchOrder(order: OrderRecord, nowMs: number): Promise<boolean> {
  const stuck = (iso?: string) => nowMs - Date.parse(iso ?? "") >= WATCHDOG_AGE_MS;
  try {
    if (order.refunding && stuck(order.refunding.at)) await refundPouchOrder(order.orderId, order.refunding.reason);
    else if (order.status === "paid" && !order.refunding && stuck(order.approvedAt ?? order.createdAt)) await givePouches(order.orderId);
    else return false;
    console.log("watchdog resume pouch", order.orderId);
    return true;
  } catch (e) {
    console.error("watchdog pouch failed", order.orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return false;
  }
}
