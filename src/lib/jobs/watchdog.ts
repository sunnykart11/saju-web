import { enqueueGenerate, enqueueSend } from "../queue";
import { getOrder, getReport, listOrderIds, markOrderFailed, markWatchdogAttempted, WATCHDOG_AGE_MS } from "../store";
import { notifyGenerationFailed } from "./hold";

type WatchdogResult = { checked: number; requeued: number; failed: number; skipped: number };

/**
 * 10분마다 멈춘 주문의 남은 작업만 다시 발행한다(생성 또는 발송). 한 번 다시 돌린 뒤에도 멈춰 있으면 failed.
 */
export async function runWatchdog(nowMs = Date.now()): Promise<WatchdogResult> {
  const result: WatchdogResult = { checked: 0, requeued: 0, failed: 0, skipped: 0 };
  for (const orderId of await listOrderIds()) {
    const order = await getOrder(orderId);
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
