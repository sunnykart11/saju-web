/**
 * 마지막 관문 리플레이(AI 0회): replay가 만든 docs/compare/raw/<앞자리>/after-bundle.json에 전체 감사(auditWholeReport)를 돌려
 * 치명·표면을 코드별로 표로 만든다. 결과: docs/compare/gate-replay-<시각>.md
 *   npx tsx scripts/gate-replay.ts <앞자리> [...]
 */
import fs from "node:fs";
import path from "node:path";
import { auditWholeReport } from "../src/lib/report/section-audit";

const ROOT = path.resolve(__dirname, "..");
const prefixes = process.argv.slice(2);
const rows: string[] = ["| 주문 | 치명 | 치명 항목 | 표면(기록만) |", "| --- | ---: | --- | ---: |"];
const detail: string[] = [];
let total = 0;
for (const p of prefixes) {
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/compare/raw", p, "after-bundle.json"), "utf8")) as { chart: Parameters<typeof auditWholeReport>[0]; core: { questionTiming?: string }; jobs: Record<string, { markdown: string; jobId: string }> };
  const md: Record<string, string> = {};
  for (const j of Object.values(b.jobs)) md[j.jobId] = j.markdown;
  const a = auditWholeReport(b.chart, md, b.core);
  total += a.fatal.length;
  const codes = new Map<string, number>();
  for (const f of a.fatal) codes.set(`${f.code}(${f.section})`, (codes.get(`${f.code}(${f.section})`) ?? 0) + 1);
  rows.push(`| ${p} | ${a.fatal.length} | ${[...codes].map(([k, n]) => `${k}×${n}`).join(", ") || "-"} | ${a.surface.length} |`);
  for (const f of a.fatal) detail.push(`- ${p} ${f.code} ${f.section}:L${f.line} — ${f.snippet.slice(0, 70)} (${f.note?.slice(0, 80) ?? ""})`);
}
const d = new Date(Date.now() + 9 * 3600 * 1000);
const stamp = d.toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{4})(\d{2})(\d{2})(\d{4})$/, "$1-$2-$3-$4");
const out = path.join(ROOT, "docs/compare", `gate-replay-${stamp}.md`);
fs.writeFileSync(out, [`# 마지막 관문 리플레이 (AI 0회) — 치명 합계 ${total}`, "", ...rows, "", "## 치명 상세(본문 조각 70자, 이 파일은 커밋하지 않는다)", ...detail].join("\n"), "utf8");
console.log(`치명 합계 ${total} → ${path.relative(ROOT, out)}`);
