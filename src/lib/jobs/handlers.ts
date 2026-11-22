import { generateCore, generateSection } from "../ai/generate";
import {
  getSectionJob,
  SECTION_JOB_COUNT,
  SECTION_JOBS,
  sectionJobsLongestFirst,
  sectionStorageKey,
} from "../ai/sections";
import { enqueueAllSections, enqueueSend } from "../queue";
import { computeChart } from "../saju/compute";
import { getIljuProfile } from "../saju/ilju";
import {
  getJob,
  getOrder,
  getRedis,
  getReport,
  initReport,
  markOrderFailed,
  markSectionsPublished,
  markSent,
  recordExhaustedJob,
  setReportCore,
  setReportSection,
  updateOrderStatus,
} from "../store";

/** 개발용: 첫 시도만 실패시키기 위한 Redis 키 prefix */
const FAIL_ONCE_PREFIX = "failonce:";

const ALL_SECTION_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

export async function handleCore(
  orderId: string,
  publishedAt?: string,
): Promise<{ ok: true; skipped?: boolean }> {
  const startedAt = new Date().toISOString();
  console.log("job core start", orderId, "publishedAt", publishedAt ?? "", "startedAt", startedAt);
  const report = await initReport(orderId);
  if (report.core) {
    console.log("job core skip (idempotent)", orderId);
    return { ok: true, skipped: true };
  }

  const job = await getJob(orderId);
  if (!job) throw new Error("job missing");

  const chart = computeChart(job.input);
  const ilju = getIljuProfile(chart.ilju);
  const { core, durationMs, inputTokens, outputTokens, stopReason } = await generateCore({
    chart,
    ilju,
    previewText: job.previewText,
  });

  const completedAt = new Date().toISOString();
  await setReportCore(orderId, core, chart, {
    publishedAt: publishedAt ?? null,
    startedAt,
    completedAt,
    durationMs,
    inputTokens,
    outputTokens,
    stopReason,
  });
  await updateOrderStatus(orderId, { status: "generating" });

  // Free Max Parallelism 10 대비: 긴 장부터 발행
  const jobIds = sectionJobsLongestFirst().map((j) => j.jobId);
  const sectionsPublishedAt = await enqueueAllSections(orderId, jobIds);
  await markSectionsPublished(orderId, sectionsPublishedAt);
  console.log(
    "job core done",
    orderId,
    "durationMs",
    durationMs,
    "completedAt",
    completedAt,
    "sectionsBatchAt",
    sectionsPublishedAt,
  );
  return { ok: true };
}

export async function handleSection(
  orderId: string,
  jobId: string,
  publishedAt?: string,
): Promise<{ ok: true; skipped?: boolean }> {
  const startedAt = new Date().toISOString();
  console.log(
    "job section start",
    orderId,
    jobId,
    "publishedAt",
    publishedAt ?? "",
    "startedAt",
    startedAt,
  );
  const sectionJob = getSectionJob(jobId);
  if (!sectionJob) throw new Error(`unknown section job: ${jobId}`);

  const storageKey = sectionStorageKey(sectionJob);
  const existing = await getReport(orderId, ALL_SECTION_KEYS);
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
      console.log("job section intentional_fail_once", orderId, jobId, "startedAt", startedAt);
      throw new Error("intentional_fail_once");
    }
  }

  const report = existing ?? (await initReport(orderId));
  if (!report.core || !report.chart) throw new Error("core not ready");

  const ilju = getIljuProfile(report.chart.ilju);
  const { markdown, durationMs, inputTokens, outputTokens, stopReason, styleIssues } =
    await generateSection({
      chart: report.chart,
      core: report.core,
      ilju,
      previewText: job.previewText,
      job: sectionJob,
    });

  const completedAt = new Date().toISOString();
  const { report: next, inserted } = await setReportSection(
    orderId,
    storageKey,
    {
      markdown,
      durationMs,
      jobId,
      publishedAt: publishedAt ?? report.sectionsPublishedAt ?? startedAt,
      startedAt,
      completedAt,
      inputTokens,
      outputTokens,
      stopReason,
      styleIssues,
    },
    SECTION_JOB_COUNT,
    ALL_SECTION_KEYS,
  );

  const waitMs =
    publishedAt != null ? Math.max(0, Date.parse(startedAt) - Date.parse(publishedAt)) : null;
  console.log(
    "job section done",
    orderId,
    jobId,
    "inserted",
    inserted,
    "waitMs",
    waitMs,
    "durationMs",
    durationMs,
    "completedAt",
    completedAt,
  );

  if (next.completedJobs >= SECTION_JOB_COUNT) {
    await enqueueSend(orderId);
  }
  return { ok: true };
}

export async function handleSend(
  orderId: string,
  publishedAt?: string,
): Promise<{ ok: true; skipped?: boolean }> {
  const startedAt = new Date().toISOString();
  console.log("job send start", orderId, "publishedAt", publishedAt ?? "", "startedAt", startedAt);
  const order = await getOrder(orderId);
  if (order?.status === "sent") {
    console.log("job send skip (idempotent)", orderId);
    return { ok: true, skipped: true };
  }

  const report = await getReport(orderId, ALL_SECTION_KEYS);
  if (!report || report.completedJobs < SECTION_JOB_COUNT) {
    throw new Error("sections incomplete");
  }

  await markSent(orderId, ALL_SECTION_KEYS);
  console.log("job send done (placeholder)", orderId, "completedAt", new Date().toISOString());
  return { ok: true };
}

/**
 * QStash failureCallback — 재시도 소진 후.
 * section 1장 실패만으로 주문을 바로 failed로 두지 않는다.
 * watchdog 재시도 후에도 실패하면 그때 failed.
 */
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

  const step = body.step ?? "unknown";
  const jobId = body.jobId;
  console.log("job failed final", orderId, step, jobId ?? "");

  if (step === "section") {
    if (jobId) {
      const sectionJob = getSectionJob(jobId);
      if (sectionJob) {
        const report = await getReport(orderId, ALL_SECTION_KEYS);
        const key = sectionStorageKey(sectionJob);
        if (report?.sections[key]) {
          console.log("job failed ignore (section already done)", orderId, jobId);
          return { ok: true };
        }
        if (report?.watchdogAttempted) {
          await markOrderFailed(orderId, `watchdog section failed: ${jobId}`);
          return { ok: true };
        }
        await recordExhaustedJob(orderId, jobId);
      }
    }
    // 다른 장은 계속. 주문은 generating 유지. /dev용 사유만 기록.
    await updateOrderStatus(orderId, {
      failReason: `section exhausted (awaiting watchdog): ${jobId ?? "unknown"}`,
    });
    return { ok: true };
  }

  if (step === "send") {
    const report = await getReport(orderId, ALL_SECTION_KEYS);
    if (report?.watchdogAttempted) {
      await markOrderFailed(orderId, "send failed after watchdog");
      return { ok: true };
    }
    await updateOrderStatus(orderId, {
      failReason: "send exhausted (awaiting watchdog)",
    });
    return { ok: true };
  }

  // core 또는 알 수 없는 step → 주문 실패
  await markOrderFailed(orderId, `step=${step}${jobId ? ` job=${jobId}` : ""}`);
  return { ok: true };
}
