import { maybeSpawnDevAudit } from "../dev-audit";
import { generateCore, generateSection } from "../ai/generate";
import {
  getSectionJob,
  SECTION_JOB_COUNT,
  SECTION_JOBS,
  sectionJobsLongestFirst,
  sectionStorageKey,
} from "../ai/sections";
import { REVIEW_COST_ALERT_USD, reviewReportBeforeSend } from "../ai/consistency";
import { deliverReportMail } from "../mail/send";
import { runReleaseGate } from "./release-gate";
import { enqueueAllSections, enqueueRegen, enqueueSend } from "../queue";
import { applySafetyNet, buildRegenNotes, dedupeTriggers, opsAlertLine, pickBetter } from "../report/regen";
import { auditSectionJob } from "../report/section-audit";
import { dedupeFallbackSentences, finalizeSentenceFixes, repairSectionSentences } from "../report/sentence-repair";
import { anthropicMessages, type UsageCallMeta } from "../ai/generate";
import { isMockAi } from "../ai/mock";
import { HAIKU_MODEL } from "../ai/types";
import { computeChart } from "../saju/compute";
import { getIljuProfile } from "../saju/ilju";
import {
  appendUsageLedger,
  claimSendEnqueue,
  pendingRegenJobIds,
  replaceReportSection,
  reserveRegen,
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
  type SectionRegen,
  type SectionResult,
} from "../store";

/** 개발용: 첫 시도만 실패시키기 위한 Redis 키 prefix */
const FAIL_ONCE_PREFIX = "failonce:";

const ALL_SECTION_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

/** 테스트에서 감사를 바꿔 끼울 수 있게 둔다 */
/** 감사가 잡은 문장만 사실 문장을 함께 줘서 Haiku가 다시 쓴다(장 전체 재생성 전 1단계). 가짜 AI·테스트에서는 건너뛴다 */
async function repairSentencesStep(args: {
  chart: Parameters<typeof repairSectionSentences>[0]["chart"];
  jobId: string;
  markdown: string;
  core?: { questionTiming?: string };
}): Promise<{ markdown: string; calls: UsageCallMeta[] }> {
  const calls: UsageCallMeta[] = [];
  if (isMockAi()) return { markdown: args.markdown, calls };
  try {
    const r = await repairSectionSentences({
      ...args,
      rewriter: async (system, prompt) => {
        const res = await anthropicMessages({ model: HAIKU_MODEL, system, messages: [{ role: "user", content: prompt }], maxTokens: 900, role: "core" });
        calls.push({
          phase: "rewrite",
          model: HAIKU_MODEL,
          inputTokens: res.usage.inputTokens,
          outputTokens: res.usage.outputTokens,
          cacheCreationInputTokens: res.usage.cacheCreationInputTokens,
          cacheReadInputTokens: res.usage.cacheReadInputTokens,
          stopReason: res.stopReason,
        });
        return res.text;
      },
    });
    console.log("job sentence repair", args.jobId, "targets", r.targets, "applied", r.applied, "remaining", r.remaining, r.reverted ? "reverted" : "");
    return { markdown: r.markdown, calls };
  } catch (err) {
    console.warn("job sentence repair failed", args.jobId, err instanceof Error ? err.message : String(err));
    return { markdown: args.markdown, calls };
  }
}

export const jobDeps = { audit: auditSectionJob, repair: repairSentencesStep };

/**
 * 모든 장이 끝났고 재생성 중인 장이 없을 때만 send를 한 번 발행한다.
 * (재생성 중인 장이 있으면 그 작업이 끝나는 쪽이 다시 부른다)
 */
export async function maybeEnqueueSend(orderId: string): Promise<boolean> {
  const order = await getOrder(orderId);
  if (order?.status === "sent") return false;
  const report = await getReport(orderId, ALL_SECTION_KEYS);
  if (!report || report.completedJobs < SECTION_JOB_COUNT) return false;
  if (pendingRegenJobIds(report).length > 0) return false;
  if (!(await claimSendEnqueue(orderId))) return false;
  await enqueueSend(orderId);
  return true;
}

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

    // 장 단위 감사: 정밀한 치명이 있으면 이 장만 1회 다시 생성한다(주문당 4장 상한). 상한을 넘으면 삭제형 안전망 + 운영자 알림
    // 먼저 문장 단위 수리(깨진 문장·사실 어김 문장만 Haiku가 다시 씀). 그래도 남은 치명이 있을 때만 장 재생성
    const repaired = await jobDeps.repair({ chart: report.chart, jobId, markdown, core: report.core });
    if (repaired.calls.length) await appendUsageLedger(orderId, jobId, progress.attempts, repaired.calls);
    // Haiku가 고쳐 쓴 뒤에도 남은 지난 달·상대 연도 문장만 코드가 대신 쓴다(삭제 없음)
    let finalMarkdown = finalizeSentenceFixes(report.chart, repaired.markdown, jobId, report.core);
    let regen: SectionRegen | undefined;
    const triggers = dedupeTriggers(jobDeps.audit(report.chart, jobId, finalMarkdown, report.core).triggers);
    if (triggers.length > 0) {
      const now = new Date().toISOString();
      if (await reserveRegen(orderId)) {
        regen = { state: "pending", triggers, requestedAt: now };
      } else {
        finalMarkdown = applySafetyNet(markdown, report.chart, jobId, report.core.questionTiming);
        regen = { state: "gaveup", triggers, remaining: triggers, requestedAt: now, finishedAt: now, safetyNet: true };
        console.error(opsAlertLine(orderId, jobId, triggers, "regen cap reached"));
      }
    }
    // dev에서만: 후처리 전 원문을 따로 저장해 감사가 삭제된 문단을 찾게 한다(report:{id}:raw)
    if (process.env.NODE_ENV !== "production") await saveRawBody(orderId, jobId, originalBody).catch(() => undefined); // 진단용이라 실패해도 생성은 계속한다

    const completedAt = new Date().toISOString();
    const { report: next, inserted } = await setReportSection(
      orderId,
      storageKey,
      {
        markdown: finalMarkdown,
        ...(regen ? { regen } : {}),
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
        charCount: finalMarkdown.length,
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

    if (regen?.state === "pending" && inserted) await enqueueRegen(orderId, jobId);
    // 이미 보낸 주문의 개발 재생성에서는 send를 다시 돌리지 않는다. 재생성 중인 장이 있으면 그 작업이 끝난 뒤에 send
    void next;
    await maybeEnqueueSend(orderId);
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

/** 재생성 결과(또는 포기)로 장 본문을 확정한다 */
async function settleRegen(orderId: string, sec: SectionResult, patch: Partial<SectionResult>, regen: SectionRegen): Promise<void> {
  const next: SectionResult = { ...sec, ...patch, regen };
  next.charCount = next.markdown.length;
  await replaceReportSection(orderId, sec.jobId, next);
}

/** 재생성 작업: 직전 치명 목록을 수정 지시로 붙여 그 장만 다시 쓰고, 재감사 뒤 더 나은 쪽을 채택한다 */
export async function handleRegen(orderId: string, jobId: string): Promise<{ ok: true; skipped?: boolean }> {
  const sectionJob = getSectionJob(jobId);
  if (!sectionJob) throw new Error(`unknown section job: ${jobId}`);
  const key = sectionStorageKey(sectionJob);
  const report = await getReport(orderId, ALL_SECTION_KEYS);
  const sec = report?.sections[key];
  if (!report?.core || !report.chart || !sec || sec.regen?.state !== "pending") {
    console.log("job regen skip", orderId, jobId);
    return { ok: true, skipped: true };
  }
  const job = await getJob(orderId);
  const ilju = getIljuProfile(report.chart.ilju);
  let gen: Awaited<ReturnType<typeof generateSection>>;
  try {
    gen = await generateSection({
      chart: report.chart,
      core: report.core,
      ilju,
      previewText: job?.previewText ?? "",
      job: sectionJob,
      regenNotes: buildRegenNotes(sec.regen.triggers),
    });
  } catch (err) {
    const calls = err && typeof err === "object" && "usageCalls" in err ? (err as { usageCalls: Parameters<typeof appendUsageLedger>[3] }).usageCalls : [];
    if (calls.length) await appendUsageLedger(orderId, jobId, sec.attempts, calls.map((c) => ({ ...c, phase: "regen" as const })));
    throw err;
  }
  // 재생성 호출은 phase "regen"으로 원장에 남긴다(비용·하루 호출 집계에 포함)
  await appendUsageLedger(orderId, jobId, sec.attempts, gen.calls.map((c) => ({ ...c, phase: "regen" as const })));
  gen = { ...gen, markdown: finalizeSentenceFixes(report.chart, gen.markdown, jobId, report.core) };

  const second = dedupeTriggers(jobDeps.audit(report.chart, jobId, gen.markdown, report.core).triggers);
  const pick = pickBetter(sec.regen.triggers.length, second.length);
  let markdown = pick === "second" ? gen.markdown : sec.markdown;
  const remaining = pick === "second" ? second : sec.regen.triggers;
  const patch: Partial<SectionResult> =
    pick === "second"
      ? {
          markdown,
          ...(process.env.NODE_ENV !== "production" ? { rawBody: gen.rawBody } : {}),
          styleIssues: gen.styleIssues,
          styleRewrites: gen.styleRewrites,
          rawCharCount: gen.rawCharCount,
          stopReason: gen.stopReason,
          continued: gen.continued,
          contentBlockCounts: gen.contentBlockCounts,
          durationMs: sec.durationMs + gen.durationMs,
          inputTokens: (sec.inputTokens ?? 0) + (gen.inputTokens ?? 0),
          outputTokens: (sec.outputTokens ?? 0) + (gen.outputTokens ?? 0),
        }
      : { durationMs: sec.durationMs + gen.durationMs };
  if (pick === "second" && process.env.NODE_ENV !== "production") await saveRawBody(orderId, jobId, gen.originalBody).catch(() => undefined);
  const finishedAt = new Date().toISOString();
  let regen: SectionRegen;
  if (remaining.length > 0) {
    // 재생성 뒤에도 남았다. 같은 오류 코드가 그대로면(repeated) 더 쓰지 않고 마지막 관문(held)으로 넘긴다: 삭제형 안전망도 쓰지 않는다(정보량을 줄이지 않는다).
    // 다른 오류가 남았으면 삭제형을 마지막 안전망으로만 쓰고 운영자에게 알린다. 어느 쪽도 성공(done)으로 기록하지 않는다.
    const repeated = remaining.every((r) => sec.regen!.triggers.some((t) => t.code === r.code));
    if (!repeated) {
      markdown = applySafetyNet(markdown, report.chart, jobId, report.core.questionTiming);
      patch.markdown = markdown;
    }
    regen = { ...sec.regen, state: "gaveup", remaining, finishedAt, safetyNet: !repeated, ...(repeated ? { repeated: true } : {}) };
    console.error(opsAlertLine(orderId, jobId, remaining, repeated ? "same error repeated after regen — handed to release gate" : "remaining after regen"));
  } else {
    regen = { ...sec.regen, state: "done", remaining: [], finishedAt };
  }
  await settleRegen(orderId, sec, patch, regen);
  console.log("job regen done", orderId, jobId, "pick", pick, "remaining", remaining.length);
  await maybeEnqueueSend(orderId);
  return { ok: true };
}

/** 재생성이 끝내 안 된 장(재시도 소진·시간 초과): 첫 본문에 안전망을 적용해 확정하고 운영자에게 알린다 */
export async function giveUpRegen(orderId: string, jobId: string, reason: string): Promise<boolean> {
  const sectionJob = getSectionJob(jobId);
  if (!sectionJob) return false;
  const report = await getReport(orderId, ALL_SECTION_KEYS);
  const sec = report?.sections[sectionStorageKey(sectionJob)];
  if (!report?.chart || !report.core || !sec || sec.regen?.state !== "pending") return false;
  const markdown = applySafetyNet(sec.markdown, report.chart, jobId, report.core.questionTiming);
  await settleRegen(orderId, sec, { markdown }, { ...sec.regen, state: "gaveup", remaining: sec.regen.triggers, finishedAt: new Date().toISOString(), safetyNet: true });
  console.error(opsAlertLine(orderId, jobId, sec.regen.triggers, reason));
  return true;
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

/**
 * 발송 직전 일관성 검수(Haiku). 실패·시간 초과면 원문을 유지하고 원장에 사유를 남긴다. 발송을 막지 않는다.
 * MOCK_AI=1이면 실행하지 않는다.
 */
async function runConsistencyStep(orderId: string, report: NonNullable<Awaited<ReturnType<typeof getReport>>>): Promise<void> {
  if (process.env.MOCK_AI === "1" || !report.chart || !report.core) return;
  try {
    const sections: Record<string, string> = {};
    for (const job of SECTION_JOBS) {
      const sec = report.sections[sectionStorageKey(job)];
      if (sec?.markdown) sections[job.jobId] = sec.markdown;
    }
    const run = await reviewReportBeforeSend({ chart: report.chart, core: report.core, sections });
    const metas = run.calls.map((c) => ({ phase: "rewrite" as const, model: HAIKU_MODEL as "claude-haiku-5-5", inputTokens: c.inputTokens, outputTokens: c.outputTokens, cacheCreationInputTokens: c.cacheCreationInputTokens, cacheReadInputTokens: c.cacheReadInputTokens, stopReason: c.stopReason }));
    // 호출이 없었던 실패·시간 초과도 원장에 한 줄 남긴다
    if (!metas.length && run.status !== "no_issues") metas.push({ phase: "rewrite" as const, model: HAIKU_MODEL as "claude-haiku-5-5", inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0, stopReason: `consistency:${run.status}` });
    await appendUsageLedger(orderId, "consistency", 1, metas);
    for (const job of SECTION_JOBS) {
      const md = run.updated[job.jobId];
      const key = sectionStorageKey(job);
      const sec = report.sections[key];
      if (md && sec) await replaceReportSection(orderId, key, { ...sec, markdown: md, charCount: md.length });
    }
    console.log("job send consistency", orderId, run.status, "issues", run.issues.length, "rewrites", run.rewrites.filter((r) => r.ok).length, "/", run.rewrites.length, "usd", run.costUsd.toFixed(4), "ms", run.ms);
    if (run.costUsd > REVIEW_COST_ALERT_USD) console.error("OPS_ALERT consistency cost over", orderId, run.costUsd.toFixed(4));
  } catch (e) {
    console.error("job send consistency failed (kept original)", orderId, e instanceof Error ? e.message.slice(0, 120) : "unknown");
  }
}

export async function handleSend(
  orderId: string,
  publishedAt?: string,
): Promise<{ ok: true; skipped?: boolean }> {
  const startedAt = new Date().toISOString();
  console.log("job send start", orderId, "publishedAt", publishedAt ?? "", "startedAt", startedAt);
  const order = await getOrder(orderId);
  if (order?.status === "sent" || order?.status === "held") {
    console.log("job send skip (idempotent)", orderId, order.status);
    return { ok: true, skipped: true };
  }

  const report = await getReport(orderId, ALL_SECTION_KEYS);
  if (!report || report.completedJobs < SECTION_JOB_COUNT) {
    throw new Error("sections incomplete");
  }

  // 재생성이 끝나지 않은 장(시간 초과)이 남았으면 첫 본문에 안전망을 적용해 확정한다
  for (const jid of pendingRegenJobIds(report)) await giveUpRegen(orderId, jid, "send reached with regen pending");

  // 코드 대체 문장("…이미 지나간 달이라…")은 리포트 하나에 1번만 둔다(두 번째부터 빼고 앞뒤를 잇는다). AI 없음
  {
    const rep = (await getReport(orderId, ALL_SECTION_KEYS)) ?? report;
    const keys = SECTION_JOBS.map((j) => sectionStorageKey(j)).filter((k) => rep.sections[k]?.markdown);
    const before = keys.map((k) => rep.sections[k]!.markdown);
    const after = dedupeFallbackSentences(before);
    for (const [i, k] of keys.entries()) {
      if (after[i] !== before[i]) await replaceReportSection(orderId, k, { ...rep.sections[k]!, markdown: after[i], charCount: after[i].length });
    }
  }
  // 모든 장이 끝나고 재생성까지 정리된 뒤, 발송 직전에 리포트 전체 일관성을 한 번 검수한다(실패해도 발송)
  await runConsistencyStep(orderId, (await getReport(orderId, ALL_SECTION_KEYS)) ?? report);

  // 마지막 관문: 전체 감사 1번 → 치명이 남은 장만 1번 더 고쳐 쓰기 → 그래도 남거나 MANUAL_APPROVAL=true면 held(발송 안 함, 운영자 메일)
  const gate = await runReleaseGate(orderId, (a) => jobDeps.repair(a));
  if (gate.held) {
    console.log("job send held", orderId);
    return { ok: true, skipped: true };
  }

  // 메일 발송(같은 주문은 Resend 멱등 키로 한 번만). 실패하면 던져서 QStash가 재시도하고, 발송 완료 표시는 그 뒤에만 한다
  await deliverReportMail(orderId);

  await markSent(orderId, ALL_SECTION_KEYS);
  // 개발 환경: 감사 + 비문 탐지를 자동으로 돌려 docs/audit/<id>.md에 저장(운영·MOCK에서는 실행 안 함)
  maybeSpawnDevAudit(orderId);
  console.log("job send done", orderId, "completedAt", new Date().toISOString());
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

  if (step === "regen") {
    if (jobId) await giveUpRegen(orderId, jobId, "regen retries exhausted");
    await maybeEnqueueSend(orderId);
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
