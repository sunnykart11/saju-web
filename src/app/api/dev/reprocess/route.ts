import { NextResponse } from "next/server";
import { reprocessStoredSection } from "@/lib/ai/generate";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "@/lib/ai/sections";
import {
  appendUsageLedger,
  getOrder,
  getReport,
  setReportSection,
} from "@/lib/store";

const ALL_SECTION_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

/**
 * 개발 전용: 저장된 rawBody로 11장 전체에 후처리만(mode="postprocess", AI 0원) 또는
 * 후처리+Haiku 교정(mode="rewrite", Haiku만)을 다시 적용한다.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  try {
    const body = (await request.json()) as {
      orderId?: string;
      viewToken?: string;
      mode?: "postprocess" | "rewrite";
    };
    const { orderId, viewToken, mode } = body;
    if (!orderId || !viewToken || (mode !== "postprocess" && mode !== "rewrite")) {
      return NextResponse.json({ error: "invalid_params" }, { status: 400 });
    }

    const order = await getOrder(orderId);
    if (!order || order.viewToken !== viewToken) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    const report = await getReport(orderId, ALL_SECTION_KEYS);
    if (!report?.chart || !report.core) {
      return NextResponse.json({ error: "report_not_ready" }, { status: 404 });
    }

    const runRewrite = mode === "rewrite";
    let updatedCount = 0;
    let totalRewrites = 0;

    for (const job of SECTION_JOBS) {
      const key = sectionStorageKey(job);
      const sec = report.sections[key];
      if (!sec) continue;
      const sourceRaw = sec.rawBody ?? sec.markdown;
      if (!sourceRaw) continue;

      const res = await reprocessStoredSection({
        rawMarkdown: sourceRaw,
        chart: report.chart,
        core: report.core,
        job,
        runRewrite,
      });

      await setReportSection(
        orderId,
        key,
        {
          ...sec,
          markdown: res.markdown,
          rawBody: sourceRaw,
          styleIssues: res.styleIssues,
          styleRewrites: runRewrite ? res.styleRewrites : [],
          charCount: res.markdown.length,
        },
        SECTION_JOB_COUNT,
        ALL_SECTION_KEYS,
      );

      if (res.calls.length > 0) {
        await appendUsageLedger(
          orderId,
          job.jobId,
          (sec.attempts ?? 1) + 1,
          res.calls,
        );
      }

      updatedCount += 1;
      totalRewrites += res.styleRewrites.length;
    }

    return NextResponse.json({
      ok: true,
      mode,
      updatedCount,
      totalRewrites,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("dev reprocess failed", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
