import { maybeSpawnDevAudit } from "../dev-audit";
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
  appendUsageLedger,
  saveRawBody,
  getJob,
  getOrder,
  getRedis,
  getReport,
  initReport,
  markOrderFailed,
  markSectionProgress,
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

  try {
    const { core, durationMs, inputTokens, outputTokens, stopReason, calls } = await generateCore({
      chart,
      ilju,
      previewText: job.previewText,
    });

    await appendUsageLedger(orderId, "core", 1, calls);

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
  } catch (err) {
    const calls =
      err && typeof err === "object" && "usageCalls" in err
        ? (err as { usageCalls: Parameters<typeof appendUsageLedger>[3] }).usageCalls
        : [];
    if (calls.length) await appendUsageLedger(orderId, "core", 1, calls);
    throw err;
  }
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

  const progress = await markSectionProgress(orderId, jobId, {
    bumpAttempt: true,
    startedAt,
    status: "running",
  });

  const job = await getJob(orderId);
  // 발송 후 job이 지워져도 chart/core만 있으면 개발 재생성 가능
  if (!job && !(existing?.core && existing?.chart)) {
    throw new Error("job missing");
  }

  // 의도적 1회 실패 → DEV_FAIL_INJECT=1 일 때만 (QStash 재시도 검증용)
  if (
    process.env.DEV_FAIL_INJECT === "1" &&
    job?.failOnceJobId &&
    job.failOnceJobId === jobId
  ) {
    const r = getRedis();
    const flagKey = `${FAIL_ONCE_PREFIX}${orderId}:${jobId}`;
    const seen = await r.get<string>(flagKey);
    if (!seen) {
      await r.set(flagKey, "1", { ex: 3600 });
      await markSectionProgress(orderId, jobId, {
        status: "retrying",
        lastReason: "intentional_fail_once",
        startedAt,
      });
      console.log("job section intentional_fail_once", orderId, jobId, "startedAt", startedAt);
      throw new Error("intentional_fail_once");
    }
  }

  const report = existing ?? (await initReport(orderId));
  if (!report.core || !report.chart) throw new Error("core not ready");

  const ilju = getIljuProfile(report.chart.ilju);
  try {
    const {
      markdown,
      rawBody,
      originalBody,
      durationMs,
      inputTokens,
      outputTokens,
      stopReason,
      styleIssues,
      styleRewrites,
      calls,
      continued,
      rawCharCount,
      contentBlockCounts,
    } = await generateSection({
      chart: report.chart,
      core: report.core,
      ilju,
      previewText: job?.previewText ?? "",
      job: sectionJob,
    });

    await appendUsageLedger(orderId, jobId, progress.attempts, calls);
    // dev에서만: 후처리 전 원문을 따로 저장해 감사가 삭제된 문단을 찾게 한다(report:{id}:raw)
    if (process.env.NODE_ENV !== "production") await saveRawBody(orderId, jobId, originalBody).catch(() => undefined); // 진단용이라 실패해도 생성은 계속한다

    const completedAt = new Date().toISOString();
    const { report: next, inserted } = await setReportSection(
      orderId,
      storageKey,
      {
        markdown,
        ...(process.env.NODE_ENV !== "production" ? { rawBody } : {}),
        durationMs,
        jobId,
        publishedAt: publishedAt ?? report.sectionsPublishedAt ?? startedAt,
        startedAt,
        completedAt,
        inputTokens,
        outputTokens,
        stopReason,
        styleIssues,
        styleRewrites,
        charCount: markdown.length,
        rawCharCount,
        contentBlockCounts,
        attempts: progress.attempts,
        continued,
      },
      SECTION_JOB_COUNT,
      ALL_SECTION_KEYS,
    );

    await markSectionProgress(orderId, jobId, {
      status: "done",
      lastReason: continued ? "continued_after_max_tokens" : stopReason,
      startedAt,
    });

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
      "attempts",
      progress.attempts,
      "continued",
      continued,
    );

    const order = await getOrder(orderId);
    // 이미 보낸 주문의 개발 재생성에서는 send를 다시 돌리지 않는다
    if (next.completedJobs >= SECTION_JOB_COUNT && order?.status !== "sent") {
      await enqueueSend(orderId);
    }
    return { ok: true };
  } catch (err) {
    const calls =
      err && typeof err === "object" && "usageCalls" in err
        ? (err as { usageCalls: Parameters<typeof appendUsageLedger>[3] }).usageCalls
        : [];
    if (calls.length) await appendUsageLedger(orderId, jobId, progress.attempts, calls);

    const reason = err instanceof Error ? err.message : "unknown";
    await markSectionProgress(orderId, jobId, {
      status: "retrying",
      lastReason: reason.slice(0, 200),
      startedAt,
    });
    throw err;
  }
}

/** 이어쓰기 실패 등 — 그 장만 실패, 주문은 유지 */
export async function failSectionOnly(
  orderId: string,
  jobId: string,
  reason: string,
): Promise<void> {
  await markSectionProgress(orderId, jobId, {
    status: "failed",
    lastReason: reason.slice(0, 200),
  });
  await recordExhaustedJob(orderId, jobId);
  await updateOrderStatus(orderId, {
    failReason: `section failed: ${jobId} — ${reason}`.slice(0, 500),
  });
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
  // 개발 환경: 감사 + 비문 탐지를 자동으로 돌려 docs/audit/<id>.md에 저장(운영·MOCK에서는 실행 안 함)
  maybeSpawnDevAudit(orderId);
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
        await markSectionProgress(orderId, jobId, {
          status: "failed",
          lastReason: "qstash retries exhausted",
        });
        if (report?.watchdogAttempted) {
          await markOrderFailed(orderId, `watchdog section failed: ${jobId}`);
          return { ok: true };
        }
        await recordExhaustedJob(orderId, jobId);
      }
    }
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

  await markOrderFailed(orderId, `step=${step}${jobId ? ` job=${jobId}` : ""}`);
  return { ok: true };
}
