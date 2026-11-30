/**
 * 번들의 각 장에 후처리만 다시 적용한다(AI 0원). 코드 수정 효과를 같은 AI 문장으로 확인할 때 쓴다.
 *   npx tsx scripts/reprocess-bundle.ts <입력.json> <출력.json>
 */
import fs from "node:fs";
import path from "node:path";
import { reprocessStoredSection } from "../src/lib/ai/generate";
import { SECTION_JOBS } from "../src/lib/ai/sections";
import { sanitizeCoreMonthConflicts } from "../src/lib/saju/month-scores";

async function main() {
  const [inArg, outArg] = process.argv.slice(2);
  if (!inArg || !outArg) throw new Error("사용법: <입력.json> <출력.json>");
  const root = path.resolve(__dirname, "..");
  const b = JSON.parse(fs.readFileSync(path.resolve(root, inArg), "utf8"));
  // 코드가 만드는 핵심 결론(별점·태그·질문 시기·질문 유형)을 현재 규칙으로 다시 계산한다
  b.core = sanitizeCoreMonthConflicts(b.chart, b.core);
  for (const [id, j] of Object.entries(b.jobs as Record<string, { markdown: string }>)) {
    const job = SECTION_JOBS.find((x) => x.jobId === id);
    if (!job) continue;
    const r = await reprocessStoredSection({
      rawMarkdown: j.markdown,
      chart: b.chart,
      core: b.core,
      job,
      runRewrite: false,
    });
    (b.jobs[id] as { markdown: string }).markdown = r.markdown;
  }
  fs.writeFileSync(path.resolve(root, outArg), JSON.stringify(b), "utf8");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
