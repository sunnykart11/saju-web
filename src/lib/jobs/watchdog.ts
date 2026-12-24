import { enqueueGenerate, enqueueSend } from "../queue";
import { getOrder, getOrderEmail, getReport, listOrderIds, markOrderFailed, markWatchdogAttempted, updateOrderStatus, WATCHDOG_AGE_MS } from "../store";
import { notifyGenerationFailed } from "./hold";

type WatchdogResult = { checked: number; requeued: number; failed: number; skipped: number };

/**
 * 10분마다 멈춘 주문의 남은 작업만 다시 발행한다(생성 또는 발송). 한 번 다시 돌린 뒤에도 멈춰 있으면 failed.
 */
export async function runWatchdog(nowMs = Date.now()): Promise<WatchdogResult> {
  const result: WatchdogResult = { checked: 0, requeued: 0, failed: 0, skipped: 0 };
  for (const orderId of await listOrderIds()) {
    const order = await getOrder(orderId);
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
