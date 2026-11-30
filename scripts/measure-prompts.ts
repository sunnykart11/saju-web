/**
 * 장별 프롬프트 길이(글자 수)와 실제 호출 입력 토큰(원장)을 나란히 본다. AI 호출 없음, Redis 읽기만.
 *   npx tsx scripts/measure-prompts.ts <주문 앞자리>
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
  const { buildSectionUserPrompt, SYSTEM_PROMPT } = await import("../src/lib/ai/prompts");
  const { getIljuProfile } = await import("../src/lib/saju/ilju");
  const { buildPreview } = await import("../src/lib/saju/preview");
  const redis = store.getRedis();
  const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
  if (!key) throw new Error("주문 없음");
  const orderId = key.slice("order:".length);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart || !report.core) throw new Error("report 비어 있음");
  const chart = report.chart as never;
  const ilju = getIljuProfile((report.chart as { ilju: string }).ilju);
  const previewText = buildPreview(chart, ilju).previewText;
  const out: Record<string, { chars: number; ledgerInputTokens: number | null; ledgerOutputTokens: number | null }> = {};
  for (const job of SECTION_JOBS) {
    const user = buildSectionUserPrompt({ chart, core: report.core, ilju, previewText, job });
    const l = (report.usageLedger ?? []).find((e) => e.jobId === job.jobId && e.phase === "primary");
    const inTok = l ? (l.inputTokens ?? 0) + (l.cacheCreationInputTokens ?? 0) + (l.cacheReadInputTokens ?? 0) : null;
    out[job.jobId] = { chars: SYSTEM_PROMPT.length + user.length, ledgerInputTokens: inTok, ledgerOutputTokens: l?.outputTokens ?? null };
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
