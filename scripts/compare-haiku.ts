/**
 * Haiku vs Sonnet 장 비교 (실제 AI 호출: Haiku 장당 1회, 교정·재시도 없음).
 *   npx tsx scripts/compare-haiku.ts <orderId 앞자리> people_gaewoon,health,answer_futureLetters
 * Sonnet 쪽은 해당 주문에 저장된 본문을 그대로 쓴다(새 호출 없음).
 * 결과: docs/compare/haiku-vs-sonnet.html
 */
import fs from "node:fs";
import path from "node:path";
import { estimateUsd } from "../src/lib/ai/pricing";
import { generateSection } from "../src/lib/ai/generate";
import { inspectSectionIssues } from "../src/lib/ai/postprocess";
import { sanitizeSectionMarkdown } from "../src/lib/ai/section-split";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections";
import { getIljuProfile } from "../src/lib/saju/ilju";
import { buildPreview } from "../src/lib/saju/preview";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
process.env.DEV_SECTION_MODEL = "claude-haiku-5-5";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function main() {
  const [prefix, jobsArg] = process.argv.slice(2);
  const ids = (jobsArg ?? "").split(",").filter(Boolean);
  if (!prefix || ids.length === 0 || ids.length > 3) throw new Error("사용법: <orderId 앞자리> <jobId,jobId[,jobId]> (최대 3장)");

  const store = await import("../src/lib/store");
  const redis = store.getRedis();
  const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
  if (!key) throw new Error("주문 없음");
  const orderId = key.slice("order:".length);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart || !report.core) throw new Error("report 비어 있음");
  const chart = report.chart;
  const ilju = getIljuProfile(chart.ilju);
  let previewText = "";
  try {
    previewText = (await store.getJob(orderId))?.previewText ?? "";
  } catch {
    /* 입력 만료 */
  }
  if (!previewText) previewText = buildPreview(chart, ilju).previewText;

  const rows: string[] = [];
  const stats: string[] = [];
  let totalUsd = 0;
  for (const id of ids) {
    const job = SECTION_JOBS.find((j) => j.jobId === id);
    const sonnet = report.sections[id];
    if (!job || !sonnet) throw new Error(`장 없음: ${id}`);
    const t0 = Date.now();
    const h = await generateSection({ chart, core: report.core, ilju, previewText, job, skipRewrite: true });
    const sec = (md: string) => sanitizeSectionMarkdown(md);
    const issueOpts = {
      jobId: id,
      name: chart.name,
      age: chart.age,
      mainYear: chart.yearRoles.main,
      allowedSectionIds: job.sectionIds,
      daewoon: chart.daewoon,
      currentDaewoonIndex: chart.currentDaewoonIndex,
      gaewoon: chart.gaewoon,
      cautionYms: report.core.cautionYms,
      questionTiming: report.core.questionTiming,
    };
    const count = (md: string) => {
      const m = new Map<string, number>();
      for (const i of inspectSectionIssues(md, issueOpts)) m.set(i.kind, (m.get(i.kind) ?? 0) + 1);
      return [...m.entries()].map(([k, v]) => `${k} ${v}`).join(", ") || "없음";
    };
    const usd = estimateUsd({ model: "claude-haiku-5-5", inputTokens: h.inputTokens ?? 0, outputTokens: h.outputTokens ?? 0 });
    totalUsd += usd;
    stats.push(
      `<tr><td>${id}</td><td>${sonnet.charCount}</td><td>${h.markdown.length}</td><td>${sonnet.outputTokens ?? "-"}</td><td>${h.outputTokens}</td><td>${h.stopReason}</td><td>${esc(count(sonnet.markdown))}</td><td>${esc(count(h.markdown))}</td><td>${Math.round((Date.now() - t0) / 1000)}s</td><td>$${usd.toFixed(4)}</td></tr>`,
    );
    rows.push(
      `<h2>${id}</h2><div class="grid"><div><h3>Sonnet 5.5 (저장본, 교정 후) · ${sonnet.charCount}자</h3><pre>${esc(sec(sonnet.markdown))}</pre></div><div><h3>Haiku 5.5 (후처리만, 교정 없음) · ${h.markdown.length}자</h3><pre>${esc(sec(h.markdown))}</pre></div></div>`,
    );
    console.log(`done ${id} chars=${h.markdown.length} out=${h.outputTokens} stop=${h.stopReason} usd=${usd.toFixed(4)}`);
  }
  const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><title>Haiku vs Sonnet</title><style>body{font:14px/1.7 system-ui,sans-serif;margin:16px;background:#fff;color:#111}table{border-collapse:collapse;margin-bottom:24px}td,th{border:1px solid #bbb;padding:4px 8px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}pre{white-space:pre-wrap;word-break:keep-all;background:#f6f6f6;padding:12px}h3{font-size:13px}</style><body><h1>Haiku vs Sonnet — 같은 사주(주문 ${esc(orderId.slice(0, 8))})</h1><p>Sonnet은 저장된 최종본(Haiku 문장 교정 반영), Haiku는 교정 없이 후처리 코드만 적용한 결과다. 호출: Haiku ${ids.length}회, 합계 약 $${totalUsd.toFixed(4)}.</p><table><tr><th>장</th><th>Sonnet 글자</th><th>Haiku 글자</th><th>Sonnet 출력토큰</th><th>Haiku 출력토큰</th><th>Haiku stop</th><th>Sonnet 문장 경고</th><th>Haiku 문장 경고</th><th>Haiku 시간</th><th>Haiku 비용</th></tr>${stats.join("")}</table>${rows.join("")}</body></html>`;
  fs.mkdirSync(path.join(ROOT, "docs", "compare"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "docs", "compare", "haiku-vs-sonnet.html"), html, "utf8");
  console.log("saved docs/compare/haiku-vs-sonnet.html total $" + totalUsd.toFixed(4));
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
