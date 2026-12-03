/**
 * 열두 달 문장 다듬기 시험(소량 실호출, 주문당 Haiku 1회): 저장된 주문의 신년 열두 달 블록에 다듬기를 돌려 채택·거절을 본다.
 *   npx tsx scripts/polish-check.ts [주문앞자리 ...]  → docs/compare/polish-check-<시각>.md
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const prefixes = process.argv.slice(2).length ? process.argv.slice(2) : ["11e055ee", "6b16f357", "82d07dd3", "09bad89d", "31f864ab"];
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { polishMonthBlocks } = await import("../src/lib/report/month-polish");
  const { haikuReviewCall, reviewCostUsd } = await import("../src/lib/ai/consistency");
  const redis = store.getRedis();
  const out: string[] = ["# 열두 달 문장 다듬기 시험", "", "열두 달 문장만 싣는다(이 파일은 커밋하지 않는다).", ""];
  let usd = 0;
  for (const prefix of prefixes) {
    const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) continue;
    const orderId = key.slice("order:".length);
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    if (!report?.chart || !report.core) continue;
    const job = SECTION_JOBS.find((j) => j.jobId === "threeYears");
    if (!job) continue;
    const md = report.sections[sectionStorageKey(job)]?.markdown ?? "";
    const r = await polishMonthBlocks({ chart: report.chart, core: report.core, threeYears: md, call: haikuReviewCall });
    usd += reviewCostUsd(r.calls);
    out.push(`## ${prefix}`, `- 상태 ${r.status}${r.error ? `(${r.error})` : ""} · 다듬은 달 ${r.rewritten.length}개 · 거절 ${r.rejected.length}개`);
    for (const x of r.rejected) out.push(`  - 거절 ${x.ym}: ${x.why}`);
    if (r.updated) {
      const before = md.split("\n");
      r.updated.split("\n").forEach((l, i) => {
        if (l !== before[i] && l.trim()) {
          out.push(`  - 전: ${before[i]}`);
          out.push(`  - 후: ${l}`);
        }
      });
    }
    out.push("");
  }
  out.push(`합계 추정 비용 $${usd.toFixed(4)}`);
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  const file = path.join(ROOT, "docs", "compare", `polish-check-${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(out.join("\n"));
  console.log(`저장: ${path.relative(ROOT, file)}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
