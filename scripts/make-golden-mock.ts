/**
 * golden fixture를 MOCK(실제 AI 호출 없음)으로 다시 만든다.
 *   MOCK_AI=1 MOCK_AI_FAST=1 npx tsx scripts/make-golden-mock.ts
 * 입력(테스트 사주)은 기존 golden의 input을 그대로 쓰고, chart·core·장 본문은 새 해석 엔진 기준으로 만든다.
 */
import fs from "node:fs";
import path from "node:path";

process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

async function main() {
  const root = path.resolve(__dirname, "..");
  const file = path.join(root, "tests", "fixtures", "report-golden.json");
  const old = JSON.parse(fs.readFileSync(file, "utf8")) as { input: Parameters<typeof import("../src/lib/saju/compute").computeChart>[0] };
  const { computeChart } = await import("../src/lib/saju/compute");
  const { getIljuProfile } = await import("../src/lib/saju/ilju");
  const { buildPreview } = await import("../src/lib/saju/preview");
  const { generateCore, generateSection } = await import("../src/lib/ai/generate");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");

  const chart = computeChart(old.input);
  const ilju = getIljuProfile(chart.ilju);
  const previewText = buildPreview(chart, ilju).previewText;
  const { core } = await generateCore({ chart, ilju, previewText });
  const jobs: Record<string, { markdown: string; jobId: string }> = {};
  for (const job of SECTION_JOBS) {
    const r = await generateSection({ chart, core, ilju, previewText, job });
    jobs[sectionStorageKey(job)] = { markdown: r.markdown, jobId: job.jobId };
  }
  const golden = {
    meta: {
      description: "해석 엔진 개편: MOCK_AI로 다시 만든 golden(실제 AI 호출 없음). 근거 재료 기반 모의 본문",
      sourceOrders: ["mock"],
      orderStatus: "sent",
      computedUsefulElement: chart.usefulElement,
      chartUsefulElement: chart.usefulElement,
      dumpedAt: new Date().toISOString(),
      missingJobs: [],
    },
    input: old.input,
    chart,
    core,
    jobs,
  };
  fs.writeFileSync(file, JSON.stringify(golden, null, 2) + "\n", "utf8");
  console.log(`golden(MOCK) saved: ${Object.keys(jobs).length} jobs, usefulElement=${chart.usefulElement}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.stack : String(e));
  process.exit(1);
});
