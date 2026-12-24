/**
 * QStash 작업 두 단계: generate(AI로 리포트 전체) → send(화면 공개 ready + 이메일이 있으면 메일, MANUAL_APPROVAL이면 held).
 * 이메일은 결제 뒤에 받는다(2026-12-24): 완성 전에 들어오면 send가 보내고, 완성 뒤에 들어오면 이메일 저장 API가 send를 다시 건다.
 */
import { generateReport, GenerationFailedError, PROGRESS_TOTAL, type UsageCall } from "../report-v2/generate";
import { coreOf } from "../report-v2/render";
import { deliverReportMail } from "../mail/send";
import { enqueueSend } from "../queue";
import { computeChart } from "../saju/compute";
import { appendUsageLedger, getJob, getOrder, getOrderEmail, getRedis, getReport, initReport, markOrderFailed, markReleased, markSent, patchReport, updateOrderStatus } from "../store";
import { opsMail } from "../ops-mail";
import { holdOrder, isManualApproval, notifyGenerationFailed } from "./hold";

/** 테스트에서 생성 함수를 바꿔 끼운다 */
const jobDeps = { generate: generateReport };

export async function handleGenerate(orderId: string): Promise<{ ok: true; skipped?: boolean }> {
  const startedAt = new Date().toISOString();
  console.log("job generate start", orderId, startedAt);
  // 환불된 주문은 AI를 부르지 않는다
  if ((await getOrder(orderId))?.status === "refunded") {
    console.log("job generate skip (refunded)", orderId);
    return { ok: true, skipped: true };
  }
  const existing = await getReport(orderId);
  if (existing?.content) {
    console.log("job generate skip (idempotent)", orderId);
    return { ok: true, skipped: true };
  }
  const job = await getJob(orderId);
  if (!job) throw new Error("job missing");
  const chart = existing?.chart ?? computeChart(job.input);
  await initReport(orderId, chart);
  await patchReport(orderId, { status: "generating", chart, generation: { startedAt, completedAt: null, durationMs: null, model: null } });
  await updateOrderStatus(orderId, { status: "generating" });

  let calls: UsageCall[] = [];
  try {
    const out = await jobDeps.generate(chart, {
      onProgress: async (done, total) => {
        await patchReport(orderId, { progress: { done, total } }).catch(() => undefined);
      },
    });
    calls = out.calls;
    await appendUsageLedger(orderId, "generate", calls);
    const completedAt = new Date().toISOString();
    await patchReport(orderId, {
      status: "done",
      content: out.content,
      core: coreOf(chart, out.content),
      progress: { done: PROGRESS_TOTAL, total: PROGRESS_TOTAL },
      generation: { startedAt, completedAt, durationMs: Date.parse(completedAt) - Date.parse(startedAt), model: out.model },
    });
    console.log("job generate done", orderId, "ms", Date.parse(completedAt) - Date.parse(startedAt), "model", out.model);
    await enqueueSend(orderId);
    return { ok: true };
  } catch (err) {
    const failed = (err as { usageCalls?: UsageCall[] })?.usageCalls ?? [];
    if (failed.length) await appendUsageLedger(orderId, "generate", failed);
    if (err instanceof GenerationFailedError) {
      await markOrderFailed(orderId, err.message, { refundNeeded: true });
      await notifyGenerationFailed(orderId, err.message);
    }
    throw err;
  }
}

const isDeliverable = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith("@localhost");

/** 메일 한 통 보내기 잠금(같은 주문의 발송이 동시에 두 번 돌지 않게) */
export const mailLockKey = (orderId: string) => `lock:mail:${orderId}`;

export async function handleSend(orderId: string): Promise<{ ok: true; skipped?: boolean }> {
  const order = await getOrder(orderId);
  // 환불된 주문은 메일을 보내지 않는다. 이미 보낸 주문은 다시 보내지 않는다
  if (!order || order.status === "sent" || order.status === "held" || order.status === "refunded" || order.status === "failed") {
    console.log("job send skip (idempotent)", orderId, order?.status ?? "none");
    return { ok: true, skipped: true };
  }
  const report = await getReport(orderId);
  if (!report?.content) throw new Error("report incomplete");
  if (order.status !== "ready") {
    if (isManualApproval()) {
      await holdOrder(orderId);
      console.log("job send held", orderId);
      return { ok: true, skipped: true };
    }
    // 완성: 메일과 상관없이 화면에 바로 공개한다
    await markReleased(orderId);
    console.log("job send released", orderId);
  }
  return sendMailIfReady(orderId);
}

/**
 * 공개(ready)된 주문에 이메일이 있으면 메일을 한 번 보낸다. 이메일 저장 API도 이 경로(send 작업)로 온다.
 * 중복 막기: 잠금(lock:mail:) + 이미 sent면 건너뜀 + Resend 멱등 키(report-{주문번호}).
 * 실패하면 잠금을 풀고 던져서 QStash가 재시도한다. 발송 완료 표시는 그 뒤에만 한다
 */
async function sendMailIfReady(orderId: string): Promise<{ ok: true; skipped?: boolean }> {
  const order = await getOrder(orderId);
  if (!order || order.status !== "ready") return { ok: true, skipped: true };
  const email = await getOrderEmail(order);
  if (!isDeliverable(email)) {
    console.log("job send no email yet", orderId);
    return { ok: true, skipped: true };
  }
  const lock = await getRedis().set(mailLockKey(orderId), "1", { nx: true, ex: 600 });
  if (lock !== "OK") {
    console.log("job send skip (locked)", orderId);
    return { ok: true, skipped: true };
  }
  try {
    await deliverReportMail(orderId);
    await markSent(orderId);
  } finally {
    await getRedis().del(mailLockKey(orderId));
  }
  console.log("job send done", orderId);
  return { ok: true };
}

/** QStash failureCallback — 재시도 소진 후 */
export async function handleFailed(body: { orderId?: string; step?: string }): Promise<{ ok: true }> {
  const orderId = body.orderId;
  if (!orderId) return { ok: true };
  const step = body.step ?? "unknown";
  console.log("job failed final", orderId, step);
  const order = await getOrder(orderId);
  if (!order || order.status === "sent" || order.status === "failed" || order.status === "refunded") return { ok: true };
  const report = await getReport(orderId);
  if (step === "generate") {
    if (report?.content) return { ok: true };
    // 재시도까지 끝났다: watchdog가 한 번 더 돌린 뒤라면 생성 실패(환불 대상)
    if (report?.watchdogAttempted) {
      await markOrderFailed(orderId, "generate retries exhausted after watchdog", { refundNeeded: true });
      await notifyGenerationFailed(orderId, "generate retries exhausted");
    } else {
      await updateOrderStatus(orderId, { failReason: "generate exhausted (awaiting watchdog)" });
    }
    return { ok: true };
  }
  if (step === "send") {
    // 화면에 이미 공개된 주문은 메일만 실패한 것이다: 리포트는 그대로 열어 두고 운영자에게만 알린다
    if (order.status === "ready") {
      await opsMail(orderId, `[메일 실패] 주문 ${orderId}`, [`주문 ${orderId} 리포트는 화면에 공개됐지만 메일 발송이 재시도 끝에 실패했습니다.`], "mailfail");
      return { ok: true };
    }
    if (report?.watchdogAttempted) await markOrderFailed(orderId, "send failed after watchdog");
    else await updateOrderStatus(orderId, { failReason: "send exhausted (awaiting watchdog)" });
    return { ok: true };
  }
  await markOrderFailed(orderId, `step=${step}`);
  return { ok: true };
}
