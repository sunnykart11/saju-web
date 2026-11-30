/**
 * 주문의 저장된 리포트를 번들(JSON)로 덤프한다(AI 호출 없음, Redis 읽기만).
 *   npx tsx scripts/dump-order.ts <주문 앞자리> <출력.json>
 * 번들에는 이름·생년월일·질문이 들어 있으므로 저장소 밖(임시 폴더)에 저장할 것.
 */
import fs from "node:fs";
import path from "node:path";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const [prefix, outArg] = process.argv.slice(2);
  if (!prefix || !outArg) throw new Error("사용법: <주문 앞자리> <출력.json>");
  const store = await import("../src/lib/store");
  const redis = store.getRedis();
  const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
  if (!key) throw new Error("주문 없음");
  const orderId = key.slice("order:".length);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart || !report.core) throw new Error("report 비어 있음");
  let input: unknown = null;
  let previewText = "";
  try {
    const job = await store.getJob(orderId);
    input = job?.input ?? null;
    previewText = job?.previewText ?? "";
  } catch {
    /* 입력 만료 */
  }
  const jobs: Record<string, { markdown: string; jobId: string }> = {};
  for (const [k, v] of Object.entries(report.sections)) jobs[k] = { markdown: v.markdown, jobId: k };
  fs.writeFileSync(
    path.resolve(outArg),
    JSON.stringify({ meta: { source: `order:${orderId.slice(0, 8)}`, partial: false, previewText }, input, chart: report.chart, core: report.core, jobs }),
    "utf8",
  );
  console.log(`dumped order:${orderId.slice(0, 8)} jobs=${Object.keys(jobs).length}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
