import { ageYearMapOf } from "@/lib/saju/age";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { postprocessSection } from "@/lib/ai/postprocess";
import { sanitizeCoreMonthConflicts } from "@/lib/saju/month-scores";
import { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } from "@/lib/ai/sections";
import type { CoreInsight } from "@/lib/ai/types";
import { computeChart, type ChartFacts, type ComputeInput } from "@/lib/saju/compute";
import { getIljuProfile } from "@/lib/saju/ilju";
import { buildPreview } from "@/lib/saju/preview";
import {
  createViewToken,
  DEV_REPORT_SENT_TTL_SECONDS,
  getReport,
  initReport,
  JOB_TTL_SECONDS,
  saveJob,
  saveOrder,
  saveReportMeta,
  setReportCore,
  setReportSection,
  type JobPayload,
  type OrderRecord,
} from "@/lib/store";

type GoldenFile = {
  input: ComputeInput;
  chart: ChartFacts;
  core: CoreInsight;
  jobs: Record<string, { markdown: string; jobId: string }>;
};

const ALL_SECTION_KEYS = SECTION_JOBS.map((j) => sectionStorageKey(j));

/**
 * 개발 전용: tests/fixtures/report-golden.json을 Redis에 적재한다.
 * golden에 저장된 input을 job:{orderId}에 함께 넣어 "이 장만 다시 생성"이 동작하게 한다.
 */
export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  try {
    const goldenPath = path.join(process.cwd(), "tests", "fixtures", "report-golden.json");
    const raw = fs.readFileSync(goldenPath, "utf8");
    const golden = JSON.parse(raw) as GoldenFile;

    const chart = computeChart(golden.input);
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    const orderId = randomUUID();
    const viewToken = createViewToken();
    const now = new Date().toISOString();

    const order: OrderRecord = {
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "dev@localhost",
      status: "sent",
      viewToken,
      yearRoles: chart.yearRoles,
      createdAt: now,
      sentAt: now,
    };
    await saveOrder(order);

    const job: JobPayload = {
      orderId,
      productId: "lifetime",
      input: golden.input,
      previewText: preview.previewText,
      email: order.email,
    };
    await saveJob(job, JOB_TTL_SECONDS);

    await initReport(orderId);
    const sanitizedCore = sanitizeCoreMonthConflicts(chart, golden.core);
    const cautionYms = sanitizedCore.cautionYms;
    await setReportCore(orderId, sanitizedCore, chart, {
      publishedAt: now,
      startedAt: now,
      completedAt: now,
      durationMs: 0,
      inputTokens: null,
      outputTokens: null,
      stopReason: "end_turn",
    });

    for (const sectionJob of SECTION_JOBS) {
      const entry = golden.jobs[sectionJob.jobId];
      if (!entry?.markdown) continue;
      const key = sectionStorageKey(sectionJob);
      const processed = postprocessSection(entry.markdown, chart.age, {
        jobId: sectionJob.jobId,
        name: chart.name,
        asOf: chart.asOf,
        ageYears: ageYearMapOf(chart),
        mainYear: chart.yearRoles.main,
        daewoon: chart.daewoon,
        currentDaewoonIndex: chart.currentDaewoonIndex,
        gaewoon: chart.gaewoon,
        cautionYms,
        questionTiming: sanitizedCore.questionTiming,
        allowedSectionIds: sectionJob.sectionIds,
      });
      await setReportSection(
        orderId,
        key,
        {
          markdown: processed.markdown,
          durationMs: 0,
          jobId: sectionJob.jobId,
          publishedAt: now,
          startedAt: now,
          completedAt: now,
          inputTokens: null,
          outputTokens: null,
          stopReason: "end_turn",
          styleIssues: processed.styleIssues,
          styleRewrites: [],
          charCount: processed.markdown.length,
          rawCharCount: entry.markdown.length,
          contentBlockCounts: {},
          attempts: 1,
          continued: false,
        },
        SECTION_JOB_COUNT,
        ALL_SECTION_KEYS,
      );
    }

    const report = await getReport(orderId, ALL_SECTION_KEYS);
    if (report) {
      await saveReportMeta(
        {
          orderId: report.orderId,
          status: "sent",
          core: report.core,
          coreTiming: report.coreTiming,
          chart: report.chart,
          sectionsPublishedAt: now,
          exhaustedJobIds: [],
          watchdogAttempted: false,
          usageLedger: [],
          sectionProgress: report.sectionProgress,
          createdAt: report.createdAt,
          updatedAt: now,
        },
        DEV_REPORT_SENT_TTL_SECONDS,
      );
    }

    return NextResponse.json({
      orderId,
      viewToken,
      yearRoles: chart.yearRoles,
      mockAi: process.env.MOCK_AI === "1",
      source: "golden",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("dev load-golden failed", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
