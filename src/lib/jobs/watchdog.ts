import { refundUntold } from "../disciple/guest";
import { givePouches, recoverPayment, syncCancelled } from "../pay/orders";
import { refundPouchOrder } from "../pay/pouch-orders";
import { enqueueGenerate, enqueueSend } from "../queue";
import { getOrder, getOrderEmail, getReport, listOpenOrderIds, listPaidOrders, markOrderFailed, markWatchdogAttempted, updateOrderStatus, WATCHDOG_AGE_MS, type OrderRecord } from "../store";
import { notifyGenerationFailed } from "./hold";

type WatchdogResult = { checked: number; requeued: number; failed: number; skipped: number; /** 토스에서 취소된 것을 반영한 주문 수 */ cancelled: number };

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** 토스에서 취소됐는지 이만큼 지난 결제까지 본다. 사흘이 지난 것은 한 시간에 한 번만 물어본다 */
const CANCEL_WATCH_MS = 31 * DAY_MS;
const CANCEL_FRESH_MS = 3 * DAY_MS;
/** 이 작업은 10분마다 돈다 */
const RUN_MS = 10 * 60 * 1000;

/** 승인을 요청하고 이만큼 지나도 결과를 모르면 토스에 물어본다. 승인 요청 하나는 1분을 넘기지 않는다 */
const CONFIRM_STUCK_MS = 5 * 60 * 1000;

/**
 * 10분마다 멈춘 주문의 남은 작업만 다시 발행한다(생성 또는 발송). 한 번 다시 돌린 뒤에도 멈춰 있으면 failed.
 * 복주머니 주문은 리포트를 만들지 않는다: 넣어 주다 멈췄으면 다시 넣고, 환불하다 멈췄으면 이어서 환불한다.
 * 가입하지 않은 손님의 질문 하나 주문은 결제하고 15분이 지나도 답을 듣지 않았으면 전액 취소한다(2027-01-02).
 * 결제 승인의 답을 못 받은 주문(confirming)은 정말 결제됐는지 찾아본다.
 */
export async function runWatchdog(nowMs = Date.now()): Promise<WatchdogResult> {
  const result: WatchdogResult = { checked: 0, requeued: 0, failed: 0, skipped: 0, cancelled: 0 };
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
    if (order?.ask) {
      const stuck = order.status === "paid" && nowMs - Date.parse(order.approvedAt ?? order.createdAt) >= WATCHDOG_AGE_MS;
      const refunded = stuck && (await refundUntold(orderId).catch((e) => (console.error("watchdog ask failed", orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown"), false)));
      if (refunded) result.requeued++;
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
  result.cancelled = await reflectCancels(nowMs);
  return result;
}

/** 토스 상점관리자에서 취소한 결제를 찾아 반영한다. 웹훅을 등록했으면 대개 그쪽이 먼저 한다 */
async function reflectCancels(nowMs: number): Promise<number> {
  const hourly = Math.floor(nowMs / HOUR_MS) !== Math.floor((nowMs - RUN_MS) / HOUR_MS);
  const paidAt = (o: OrderRecord) => Date.parse(o.approvedAt ?? o.createdAt);
  // 너무 많으면 최근 결제부터 200건까지만
  const due = (await listPaidOrders(nowMs - CANCEL_WATCH_MS)).filter((o) => hourly || nowMs - paidAt(o) < CANCEL_FRESH_MS).sort((a, b) => paidAt(b) - paidAt(a)).slice(0, 200);
  let changed = 0;
  // 토스를 한꺼번에 많이 부르지 않게 다섯씩
  for (let i = 0; i < due.length; i += 5) {
    const done = await Promise.all(
      due.slice(i, i + 5).map((o) =>
        syncCancelled(o.orderId, new Date(nowMs)).catch((e) => {
          console.error("watchdog cancel check failed", o.orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
          return false;
        }),
      ),
    );
    changed += done.filter(Boolean).length;
  }
  return changed;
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
