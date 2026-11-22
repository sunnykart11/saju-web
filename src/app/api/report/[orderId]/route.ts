import { NextResponse } from "next/server";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "@/lib/ai/sections";
import { SECTION_ORDER, sectionTitle } from "@/lib/saju/preview";
import { getOrder, getReport } from "@/lib/store";

type RouteCtx = { params: Promise<{ orderId: string }> };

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

  const report = await getReport(orderId);
  const years = order.yearRoles;

  const timings: { id: string; label: string; durationMs: number | null; done: boolean }[] = [];
  if (report) {
    timings.push({
      id: "core",
      label: "핵심 해석 (Haiku)",
      durationMs: report.coreDurationMs,
      done: Boolean(report.core),
    });
    for (const job of SECTION_JOBS) {
      const key = sectionStorageKey(job);
      const sec = report.sections[key];
      timings.push({
        id: key,
        label: job.title,
        durationMs: sec?.durationMs ?? null,
        done: Boolean(sec),
      });
    }
  }

  const sections: Record<string, string> = {};
  if (report) {
    // threeYears: a+b 합치기
    const a = report.sections.threeYears_a?.markdown;
    const b = report.sections.threeYears_b?.markdown;
    if (a || b) {
      sections.threeYears = [a, b].filter(Boolean).join("\n\n");
    }
    for (const job of SECTION_JOBS) {
      if (job.part) continue;
      const key = sectionStorageKey(job);
      const md = report.sections[key]?.markdown;
      if (!md) continue;
      if (job.sectionIds.length === 1) {
        sections[job.sectionIds[0]] = md;
      } else {
        // 묶음 장은 ## 제목으로 분리 시도, 실패 시 job 통째로 첫 장에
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
    createdAt: order.createdAt,
    sentAt: order.sentAt ?? null,
  });
}

function escapeReg(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
