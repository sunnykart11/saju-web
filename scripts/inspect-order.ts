/**
 * 주문 한 건의 실측(호출 원장·비용·후처리 이슈)을 보고, 본문을 마스킹해 docs/compare/<id>-rewrite.md로 저장한다.
 * AI 호출 없음, Redis 읽기만. docs/compare/ 는 .gitignore 대상.
 *   npx tsx scripts/inspect-order.ts <주문 앞자리>
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const prefix = process.argv[2];
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { estimateUsd } = await import("../src/lib/ai/pricing");
  const redis = store.getRedis();
  const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
  if (!key) throw new Error("주문 없음");
  const orderId = key.slice("order:".length);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart) throw new Error("report 비어 있음");
  const order = (await redis.get(key)) as { createdAt?: string; sentAt?: string } | null;
  type OrderInput = { name?: string; year?: number; month?: number; day?: number; question?: string | null };
  let input = null as OrderInput | null;
  try {
    input = ((await store.getJob(orderId))?.input as unknown as OrderInput) ?? null;
  } catch {
    /* 입력 만료 */
  }

  const per: Record<string, { calls: { phase: string; model: string; in: number; out: number }[]; usd: number }> = {};
  let usdTotal = 0;
  for (const e of report.usageLedger ?? []) {
    const model = (e.model ?? (e.phase === "rewrite" || e.jobId === "core" ? "claude-haiku-5-5" : "claude-sonnet-5-5")) as "claude-haiku-5-5" | "claude-sonnet-5-5";
    const inTok = (e.inputTokens ?? 0) + (e.cacheCreationInputTokens ?? 0) + (e.cacheReadInputTokens ?? 0);
    const usd = estimateUsd({ model, inputTokens: e.inputTokens ?? 0, outputTokens: e.outputTokens ?? 0, cacheCreationInputTokens: e.cacheCreationInputTokens ?? 0, cacheReadInputTokens: e.cacheReadInputTokens ?? 0 });
    usdTotal += usd;
    const row = (per[e.jobId] ??= { calls: [], usd: 0 });
    row.calls.push({ phase: e.phase, model, in: inTok, out: e.outputTokens ?? 0 });
    row.usd += usd;
  }
  const issues: Record<string, Record<string, number>> = {};
  const rewrites: Record<string, number> = {};
  for (const [k, s] of Object.entries(report.sections)) {
    for (const i of s.styleIssues ?? []) (issues[k] ??= {})[i.kind] = ((issues[k] ??= {})[i.kind] ?? 0) + 1;
    rewrites[k] = s.styleRewrites?.length ?? 0;
  }
  const t0 = Date.parse(order?.createdAt ?? "");
  const t1 = Date.parse(order?.sentAt ?? "");

  // 본문 저장(마스킹)
  const masks: [RegExp, string][] = [];
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (input?.question) masks.push([new RegExp(esc(input.question.trim()), "g"), "(질문)"]);
  if (input?.year) masks.push([new RegExp(String.raw`${input.year}년\s*${input.month}월\s*${input.day}일`, "g"), "(생일)"]);
  const nm = (input?.name ?? "").trim();
  if (nm) masks.push([nm.length >= 3 ? new RegExp(esc(nm), "g") : new RegExp(String.raw`(?<![가-힣])${esc(nm)}(?=[아야이은는을를에의와과도]|[\s,.!?]|$)`, "g"), "(이름)"]);
  const mask = (t: string) => masks.reduce((a, [re, to]) => a.replace(re, to), t);
  const out: string[] = [`# ${orderId.slice(0, 8)} 본문 (마스킹)`, ""];
  for (const job of SECTION_JOBS) {
    const s = report.sections[sectionStorageKey(job)];
    out.push(`<!-- ${job.jobId} -->`, mask(s?.markdown ?? "(없음)").replace(/^\s*<<<SAJU:[A-Za-z_]+>>>\s*$/gm, ""), "");
  }
  const dir = path.join(ROOT, "docs", "compare");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${orderId.slice(0, 8)}-rewrite.md`), out.join("\n"), "utf8");

  const p = report.chart.pillars;
  console.log(
    JSON.stringify({
      eight: [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" "),
      years: report.chart.yearRoles,
      usdTotal,
      durationSec: Number.isNaN(t0) || Number.isNaN(t1) ? null : Math.round((t1 - t0) / 1000),
      per,
      issues,
      rewrites,
    }),
  );
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
