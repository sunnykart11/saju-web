import { NextResponse } from "next/server";
import { HAIKU_MODEL, SONNET_MODEL } from "@/lib/ai/types";
import { estimateUsd } from "@/lib/ai/pricing";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "@/lib/ai/sections";
import { SECTION_ORDER, sectionTitle } from "@/lib/saju/preview";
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
};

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

  if (report) {
    const ct = report.coreTiming;
    const coreIn = ct.inputTokens ?? 0;
    const coreOut = ct.outputTokens ?? 0;
    totalInput += coreIn;
    totalOutput += coreOut;
    if (ct.inputTokens != null || ct.outputTokens != null) {
      estimatedUsd += estimateUsd({
        model: HAIKU_MODEL,
        inputTokens: coreIn,
        outputTokens: coreOut,
      });
    }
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
    });
    for (const job of SECTION_JOBS) {
      const key = sectionStorageKey(job);
      const sec = report.sections[key];
      const publishedAt = sec?.publishedAt ?? report.sectionsPublishedAt;
      const inTok = sec?.inputTokens ?? 0;
      const outTok = sec?.outputTokens ?? 0;
      if (sec) {
        totalInput += inTok;
        totalOutput += outTok;
        if (sec.inputTokens != null || sec.outputTokens != null) {
          estimatedUsd += estimateUsd({
            model: SONNET_MODEL,
            inputTokens: inTok,
            outputTokens: outTok,
          });
        }
      }
      timings.push({
        id: key,
        label: job.title,
        durationMs: sec?.durationMs ?? null,
        done: Boolean(sec),
        publishedAt: publishedAt ?? null,
        startedAt: sec?.startedAt ?? null,
        completedAt: sec?.completedAt ?? null,
        waitMs: msBetween(publishedAt, sec?.startedAt),
        runMs: sec?.durationMs ?? msBetween(sec?.startedAt, sec?.completedAt),
        inputTokens: sec?.inputTokens ?? null,
        outputTokens: sec?.outputTokens ?? null,
        stopReason: sec?.stopReason ?? null,
        styleIssues: sec?.styleIssues ?? [],
      });
    }
  }

  const sections: Record<string, string> = {};
  if (report) {
    for (const job of SECTION_JOBS) {
      const key = sectionStorageKey(job);
      const md = report.sections[key]?.markdown;
      if (!md) continue;
      if (job.sectionIds.length === 1) {
        sections[job.sectionIds[0]] = md;
      } else {
        for (const sid of job.sectionIds) {
          const title = sectionTitle(sid, years.main);
          const re = new RegExp(`^##\\s+${escapeReg(title)}[\\s\\S]*?(?=^##\\s+|$)`, "m");
          const m = md.match(re);
          if (m) sections[sid] = m[0].trim();
        }
        for (const sid of job.sectionIds) {
          if (!sections[sid]) sections[sid] = md;
        }
      }
    }
  }

  const toc = SECTION_ORDER.map((id) => ({
    id,
    title: sectionTitle(id, years.main),
    ready: Boolean(sections[id]),
  }));

  return NextResponse.json({
    orderId,
    status: order.status,
    reportStatus: report?.status ?? "pending",
    yearRoles: years,
    completedJobs: report?.completedJobs ?? 0,
    totalJobs: SECTION_JOB_COUNT,
    sectionsPublishedAt: report?.sectionsPublishedAt ?? null,
    core: report?.core ?? null,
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
    sections,
    toc,
    timings,
    usage: {
      totalInputTokens: totalInput,
      totalOutputTokens: totalOutput,
      estimatedUsd,
    },
    createdAt: order.createdAt,
    sentAt: order.sentAt ?? null,
    failReason: order.failReason ?? null,
  });
}

function escapeReg(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
