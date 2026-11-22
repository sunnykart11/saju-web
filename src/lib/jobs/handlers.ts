import { generateCore, generateSection } from "../ai/generate";
import { getSectionJob, SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "../ai/sections";
import { enqueueAllSections, enqueueSend } from "../queue";
import { computeChart } from "../saju/compute";
import { getIljuProfile } from "../saju/ilju";
import {
  getJob,
  getOrder,
  getRedis,
  getReport,
  initReport,
  markSent,
  saveReport,
  setReportCore,
  setReportSection,
  updateOrderStatus,
} from "../store";

/** 개발용: 첫 시도만 실패시키기 위한 Redis 키 prefix */
const FAIL_ONCE_PREFIX = "failonce:";

export async function handleCore(orderId: string): Promise<{ ok: true; skipped?: boolean }> {
  console.log("job core start", orderId);
  const report = await initReport(orderId);
  if (report.core) {
    console.log("job core skip (idempotent)", orderId);
    return { ok: true, skipped: true };
  }

  const job = await getJob(orderId);
  if (!job) throw new Error("job missing");

  const chart = computeChart(job.input);
  const ilju = getIljuProfile(chart.ilju);
  const { core, durationMs } = await generateCore({
    chart,
    ilju,
    previewText: job.previewText,
  });

  await setReportCore(orderId, core, chart, durationMs);
  await updateOrderStatus(orderId, { status: "generating" });

  const jobIds = SECTION_JOBS.map((j) => j.jobId);
  await enqueueAllSections(orderId, jobIds);
  console.log("job core done", orderId, "durationMs", durationMs);
  return { ok: true };
}

export async function handleSection(
  orderId: string,
  jobId: string,
): Promise<{ ok: true; skipped?: boolean }> {
  console.log("job section start", orderId, jobId);
  const sectionJob = getSectionJob(jobId);
  if (!sectionJob) throw new Error(`unknown section job: ${jobId}`);

  const storageKey = sectionStorageKey(sectionJob);
  const existing = await getReport(orderId);
  if (existing?.sections[storageKey]) {
    console.log("job section skip (idempotent)", orderId, jobId);
    return { ok: true, skipped: true };
  }

  const job = await getJob(orderId);
  if (!job) throw new Error("job missing");

  // 의도적 1회 실패 → QStash 재시도 검증용
  if (job.failOnceJobId && job.failOnceJobId === jobId) {
    const r = getRedis();
    const flagKey = `${FAIL_ONCE_PREFIX}${orderId}:${jobId}`;
    const seen = await r.get<string>(flagKey);
    if (!seen) {
      await r.set(flagKey, "1", { ex: 3600 });
      throw new Error("intentional_fail_once");
    }
  }

  const report = existing ?? (await initReport(orderId));
  if (!report.core || !report.chart) throw new Error("core not ready");

  const ilju = getIljuProfile(report.chart.ilju);
  const { markdown, durationMs } = await generateSection({
    chart: report.chart,
    core: report.core,
    ilju,
    previewText: job.previewText,
    job: sectionJob,
  });

  const next = await setReportSection(
    orderId,
    storageKey,
    {
      markdown,
      durationMs,
      completedAt: new Date().toISOString(),
      jobId,
    },
    SECTION_JOB_COUNT,
  );

  if (next.completedJobs >= SECTION_JOB_COUNT) {
    await enqueueSend(orderId);
  }
  console.log("job section done", orderId, jobId, "durationMs", durationMs);
  return { ok: true };
}

export async function handleSend(orderId: string): Promise<{ ok: true; skipped?: boolean }> {
  console.log("job send start", orderId);
  const order = await getOrder(orderId);
  if (order?.status === "sent") {
    console.log("job send skip (idempotent)", orderId);
    return { ok: true, skipped: true };
  }

  const report = await getReport(orderId);
  if (!report || report.completedJobs < SECTION_JOB_COUNT) {
    throw new Error("sections incomplete");
  }

  // 자리표시: 메일은 보내지 않고 status만 sent + TTL 적용
  await markSent(orderId);
  console.log("job send done (placeholder)", orderId);
  return { ok: true };
}

export async function handleFailed(body: {
  orderId?: string;
  step?: string;
  jobId?: string;
}): Promise<{ ok: true }> {
  const orderId = body.orderId;
  if (!orderId) {
    console.log("job failed callback missing orderId");
    return { ok: true };
  }
  console.log("job failed final", orderId, body.step ?? "", body.jobId ?? "");
  await updateOrderStatus(orderId, {
    status: "failed",
    failReason: `step=${body.step ?? "unknown"}`,
  });
  const report = await getReport(orderId);
  if (report) {
    await saveReport({ ...report, status: "failed", updatedAt: new Date().toISOString() });
  }
  return { ok: true };
}
