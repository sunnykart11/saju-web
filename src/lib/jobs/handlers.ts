/**
 * QStash 작업 두 단계: generate(AI 1회 호출로 리포트 전체) → send(메일, MANUAL_APPROVAL이면 held).
 */
import { generateReport, GenerationFailedError, PROGRESS_TOTAL, type UsageCall } from "../report-v2/generate";
import { coreOf } from "../report-v2/render";
import { deliverReportMail } from "../mail/send";
import { enqueueSend } from "../queue";
import { computeChart } from "../saju/compute";
import { appendUsageLedger, getJob, getOrder, getReport, initReport, markOrderFailed, markSent, patchReport, updateOrderStatus } from "../store";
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

export async function handleSend(orderId: string): Promise<{ ok: true; skipped?: boolean }> {
  const order = await getOrder(orderId);
  // 환불된 주문은 메일을 보내지 않는다
  if (order?.status === "sent" || order?.status === "held" || order?.status === "refunded") {
    console.log("job send skip (idempotent)", orderId, order.status);
    return { ok: true, skipped: true };
  }
  const report = await getReport(orderId);
  if (!report?.content) throw new Error("report incomplete");
  if (isManualApproval()) {
    await holdOrder(orderId);
    console.log("job send held", orderId);
    return { ok: true, skipped: true };
  }
  // 메일 발송(같은 주문은 Resend 멱등 키로 한 번만). 실패하면 던져서 QStash가 재시도하고, 발송 완료 표시는 그 뒤에만 한다
  await deliverReportMail(orderId);
  await markSent(orderId);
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
    if (report?.watchdogAttempted) await markOrderFailed(orderId, "send failed after watchdog");
    else await updateOrderStatus(orderId, { failReason: "send exhausted (awaiting watchdog)" });
    return { ok: true };
  }
  await markOrderFailed(orderId, `step=${step}`);
  return { ok: true };
}
