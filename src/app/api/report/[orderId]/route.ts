import { NextResponse } from "next/server";
import {
  inspectCrossSectionRepeats,
} from "@/lib/ai/postprocess";
import { inspectReportMonthConflicts } from "@/lib/report/audit-checks";
import { estimateUsd } from "@/lib/ai/pricing";
import { lengthBudgetStatus } from "@/lib/ai/section-outlines";
import {
  assembleTocSections,
  findMissingDisplaySections,
} from "@/lib/ai/section-split";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "@/lib/ai/sections";
import { HAIKU_MODEL, SONNET_MODEL } from "@/lib/ai/types";
import { SECTION_ORDER, sectionTitle } from "@/lib/saju/preview";
import { buildOrderIcs } from "@/lib/mail/ics";
import { getOrder, getReport } from "@/lib/store";

type RouteCtx = { params: Promise<{ orderId: string }> };

const ALL_SECTION_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

export type TimingRow = {
  id: string;
  label: string;
  durationMs: number | null;
  done: boolean;
  publishedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  waitMs: number | null;
  runMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string | null;
  styleIssues: { kind: string; match: string; line: number }[];
  styleRewrites: { before: string; after: string }[];
  /** 개발 전용: 교정 전 원문 vs 교정 후 본문 */
  rawBody?: string | null;
  finalBody?: string | null;
  attempts: number;
  charCount: number | null;
  rawCharCount: number | null;
  tokensPerChar: number | null;
  contentBlockCounts: Record<string, number>;
  continued: boolean;
  progressStatus: "pending" | "running" | "retrying" | "done" | "failed";
  lastReason: string | null;
  lengthStatus: "ok" | "over" | "under" | null;
};

function ledgerModel(
  e: { jobId: string; phase: string; model?: string },
): typeof HAIKU_MODEL | typeof SONNET_MODEL {
  if (e.model === HAIKU_MODEL || e.model === SONNET_MODEL) return e.model;
  if (e.jobId === "core" || e.phase === "rewrite") return HAIKU_MODEL;
  return SONNET_MODEL;
}

function msBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b) return null;
  const d = Date.parse(b) - Date.parse(a);
  return Number.isFinite(d) ? Math.max(0, d) : null;
}

export async function GET(request: Request, ctx: RouteCtx) {
  const { orderId } = await ctx.params;
  const token = new URL(request.url).searchParams.get("t");
  if (!orderId || !token) {
    return NextResponse.json({ error: "missing" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order || order.viewToken !== token) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const report = await getReport(orderId, ALL_SECTION_KEYS);
  const years = order.yearRoles;

  const timings: TimingRow[] = [];
  let totalInput = 0;
  let totalOutput = 0;
  let estimatedUsd = 0;
  let totalCacheRead = 0;
  let totalCacheWrite = 0;

  if (report) {
    // 실패·잘림·이어쓰기 포함 ledger 기준 집계
    for (const e of report.usageLedger ?? []) {
      const inTok = e.inputTokens ?? 0;
      const outTok = e.outputTokens ?? 0;
      totalInput += inTok;
      totalOutput += outTok;
      totalCacheRead += e.cacheReadInputTokens ?? 0;
      totalCacheWrite += e.cacheCreationInputTokens ?? 0;
      if (e.inputTokens != null || e.outputTokens != null) {
        estimatedUsd += estimateUsd({
          model: ledgerModel(e),
          inputTokens: inTok,
          outputTokens: outTok,
          cacheCreationInputTokens: e.cacheCreationInputTokens ?? 0,
          cacheReadInputTokens: e.cacheReadInputTokens ?? 0,
        });
      }
    }

    const ct = report.coreTiming;
    const coreProg = report.sectionProgress["core"];
    timings.push({
      id: "core",
      label: "핵심 해석 (Haiku)",
      durationMs: ct.durationMs,
      done: Boolean(report.core),
      publishedAt: ct.publishedAt,
      startedAt: ct.startedAt,
      completedAt: ct.completedAt,
      waitMs: msBetween(ct.publishedAt, ct.startedAt),
      runMs: ct.durationMs ?? msBetween(ct.startedAt, ct.completedAt),
      inputTokens: ct.inputTokens ?? null,
      outputTokens: ct.outputTokens ?? null,
      stopReason: ct.stopReason ?? null,
      styleIssues: [],
      styleRewrites: [],
      attempts: Math.max(
        1,
        (report.usageLedger ?? []).filter((e) => e.jobId === "core" && e.phase === "primary").length ||
          (report.core ? 1 : 0),
      ),
      charCount: null,
      rawCharCount: null,
      tokensPerChar: null,
      contentBlockCounts: {},
      continued: false,
      progressStatus: report.core ? "done" : (coreProg?.status ?? "pending"),
      lastReason: coreProg?.lastReason ?? null,
      lengthStatus: null,
    });

    for (const job of SECTION_JOBS) {
      const key = sectionStorageKey(job);
      const sec = report.sections[key];
      const prog = report.sectionProgress[job.jobId];
      const publishedAt = sec?.publishedAt ?? report.sectionsPublishedAt;
      const charCount = sec?.charCount ?? (sec?.markdown ? sec.markdown.length : null);
      const rawCharCount = sec?.rawCharCount ?? null;
      const outTok = sec?.outputTokens ?? null;
      const tokensPerChar =
        outTok != null && charCount != null && charCount > 0
          ? Math.round((outTok / charCount) * 100) / 100
          : null;
      const lengthStatus =
        sec && charCount != null
          ? lengthBudgetStatus(charCount, job.targetChars)
          : null;

      let progressStatus: TimingRow["progressStatus"] = "pending";
      if (sec) progressStatus = "done";
      else if (prog?.status === "failed") progressStatus = "failed";
      else if (prog?.status === "retrying" || (prog?.attempts ?? 0) > 1) progressStatus = "retrying";
      else if (prog?.status === "running" || prog?.startedAt) progressStatus = "running";

      const attemptCount = Math.max(
        sec?.attempts ?? 0,
        prog?.attempts ?? 0,
        (report.usageLedger ?? []).filter((e) => e.jobId === job.jobId && e.phase === "primary")
          .length,
      );

      timings.push({
        id: key,
        label: job.title,
        durationMs: sec?.durationMs ?? null,
        done: Boolean(sec),
        publishedAt: publishedAt ?? null,
        startedAt: sec?.startedAt ?? prog?.startedAt ?? null,
        completedAt: sec?.completedAt ?? null,
        waitMs: msBetween(publishedAt, sec?.startedAt ?? prog?.startedAt),
        runMs: sec?.durationMs ?? msBetween(sec?.startedAt, sec?.completedAt),
        inputTokens: sec?.inputTokens ?? null,
        outputTokens: sec?.outputTokens ?? null,
        stopReason: sec?.stopReason ?? null,
        styleIssues: sec?.styleIssues ?? [],
        styleRewrites: sec?.styleRewrites ?? [],
        ...(process.env.NODE_ENV !== "production"
          ? {
              rawBody: sec?.rawBody ?? null,
              finalBody: sec?.markdown ?? null,
            }
          : {}),
        attempts: attemptCount,
        charCount,
        rawCharCount,
        tokensPerChar,
        contentBlockCounts: sec?.contentBlockCounts ?? {},
        continued: sec?.continued ?? false,
        progressStatus,
        lastReason: prog?.lastReason ?? null,
        lengthStatus,
      });
    }
  }

  const storedMd: Record<string, string | undefined> = {};
  if (report) {
    for (const job of SECTION_JOBS) {
      // 재생성 중인 장의 첫 본문은 고객에게 보이지 않는다(새 본문이 확정될 때까지 생성 중으로 보인다)
      const sec = report.sections[sectionStorageKey(job)];
      storedMd[sectionStorageKey(job)] = sec?.regen?.state === "pending" ? undefined : sec?.markdown;
    }
  }
  const married = report?.chart?.maritalStatus ?? "unknown";
  const sections = assembleTocSections(storedMd, years.main, married);
  const missingDisplay = findMissingDisplaySections(storedMd, sections);

  const toc = SECTION_ORDER.map((id) => ({
    id,
    title: sectionTitle(id, years.main, married, !report?.chart?.question?.trim()),
    ready: Boolean(sections[id]?.trim()),
  }));
  const tocReadyCount = toc.filter((t) => t.ready).length;
  const isDev = process.env.NODE_ENV !== "production";
  const crossSectionRepeats = isDev ? inspectCrossSectionRepeats(sections) : undefined;
  const reportMonthConflicts = isDev ? inspectReportMonthConflicts(sections) : undefined;

  // 발송(sent) 전에는 본문을 고객 화면으로 내보내지 않는다: 마지막 관문·수동 승인(held) 중에는 본문·핵심 해석·달력을 비운다(개발 화면은 held가 아니면 그대로)
  const withheld = order.status === "held" || (!isDev && order.status !== "sent");
  return NextResponse.json({
    orderId,
    status: order.status,
    withheld,
    reportStatus: report?.status ?? "pending",
    yearRoles: years,
    completedJobs: report?.completedJobs ?? 0,
    totalJobs: SECTION_JOB_COUNT,
    tocReadyCount,
    tocTotal: SECTION_ORDER.length,
    missingDisplay,
    sectionsPublishedAt: report?.sectionsPublishedAt ?? null,
    calendar:
      order.status === "sent" && !withheld && report?.chart && report.core
        ? buildOrderIcs({ orderId, chart: report.chart, core: report.core, asOfYmd: report.chart.asOf.slice(0, 10) })
        : null,
    core: withheld ? null : (report?.core ?? null),
    chart: report?.chart
      ? {
          pillars: report.chart.pillars,
          elementCount: report.chart.elementCount,
          ilju: report.chart.ilju,
          dayMaster: report.chart.dayMaster,
          daewoon: report.chart.daewoon,
          birthTimeKnown: report.chart.birthTimeKnown,
        }
      : null,
    sections: withheld ? {} : sections,
    toc,
    timings,
    ...(isDev ? { crossSectionRepeats, reportMonthConflicts } : {}),
    usage: {
      totalInputTokens: totalInput,
      totalOutputTokens: totalOutput,
      totalCacheReadTokens: totalCacheRead,
      totalCacheCreationTokens: totalCacheWrite,
      estimatedUsd,
      callCount: report?.usageLedger?.length ?? 0,
    },
    createdAt: order.createdAt,
    sentAt: order.sentAt ?? null,
    failReason: order.failReason ?? null,
  });
}

