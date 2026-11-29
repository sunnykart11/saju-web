/**
 * 실제 AI로 장을 생성해 번들(JSON)로 저장한다. dev 서버·QStash 없이 직접 호출한다.
 * 재시도하지 않는다: 어떤 호출이든 실패하면 멈추고 보고한다. 예산(USD)을 넘으면 멈춘다.
 *
 *   npx tsx scripts/gen-sections.ts <orderId 앞자리> <jobId,jobId,...> <예산USD> <출력.json>
 *   npx tsx scripts/gen-sections.ts <orderId 앞자리> all <예산USD> <출력.json> --core   (core 새로 + 11장)
 *
 * 사주·핵심 결론·미리보기 문구는 해당 주문에서 읽는다(Redis 읽기). 사주 내용은 출력하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";
import { estimateUsd } from "../src/lib/ai/pricing";
import { generateCore, generateSection } from "../src/lib/ai/generate";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections";
import type { CoreInsight } from "../src/lib/ai/types";
import type { ChartFacts } from "../src/lib/saju/compute";
import { getIljuProfile } from "../src/lib/saju/ilju";
import { sanitizeCoreMonthConflicts } from "../src/lib/saju/month-scores";
import { buildPreview } from "../src/lib/saju/preview";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
// 전부 Sonnet(운영과 같은 설정). 개발용 덮어쓰기·MOCK은 끈다.
process.env.DEV_SECTION_MODEL = "";
process.env.MOCK_AI = "";

type Call = {
  model?: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheCreationInputTokens?: number | null;
  cacheReadInputTokens?: number | null;
  phase: string;
};

function usd(calls: Call[]): number {
  return calls.reduce(
    (s, c) =>
      s +
      estimateUsd({
        model: (c.model as "claude-sonnet-5-5" | "claude-haiku-5-5") ?? "claude-sonnet-5-5",
        inputTokens: c.inputTokens ?? 0,
        outputTokens: c.outputTokens ?? 0,
        cacheCreationInputTokens: c.cacheCreationInputTokens ?? 0,
        cacheReadInputTokens: c.cacheReadInputTokens ?? 0,
      }),
    0,
  );
}

async function main() {
  const [prefix, jobsArg, budgetArg, outArg, flag] = process.argv.slice(2);
  const budget = Number(budgetArg);
  if (!prefix || !jobsArg || !(budget > 0) || !outArg) {
    throw new Error("사용법: <orderId 앞자리> <jobIds|all> <예산USD> <출력.json> [--core]");
  }
  let orderId = prefix;
  let report: { chart: ChartFacts; core: CoreInsight };
  let previewText = "";
  let input: Record<string, unknown> | null = null;
  if (prefix === "golden") {
    // 주문이 Redis에서 만료됐을 때: golden 파일의 같은 사주(chart·core·input)를 쓴다
    const g = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/report-golden.json"), "utf8"));
    orderId = "golden";
    report = { chart: g.chart, core: g.core };
    input = g.input ?? null;
  } else {
    const store = await import("../src/lib/store");
    const redis = store.getRedis();
    const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) throw new Error("주문 없음");
    orderId = key.slice("order:".length);
    const r = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    if (!r?.chart || !r.core) throw new Error("report 비어 있음");
    report = { chart: r.chart, core: r.core };
    try {
      const job = await store.getJob(orderId);
      previewText = job?.previewText ?? "";
      input = job ? (job.input as unknown as Record<string, unknown>) : null;
    } catch {
      /* 입력 만료 */
    }
  }
  const chart = report.chart;
  const ilju = getIljuProfile(chart.ilju);
  if (!previewText) previewText = buildPreview(chart, ilju).previewText;

  const allCalls: Call[] = [];
  let spent = 0;
  let core: CoreInsight = report.core;
  const guard = () => {
    if (spent > budget) throw new Error(`예산 초과: $${spent.toFixed(4)} > $${budget}`);
  };

  if (flag === "--core") {
    const g = await generateCore({ chart, ilju, previewText });
    allCalls.push(...(g.calls as Call[]));
    spent += usd(g.calls as Call[]);
    core = g.core;
    console.log(`core done usd=${spent.toFixed(4)}`);
    guard();
  }
  core = sanitizeCoreMonthConflicts(chart, core);

  const ids = jobsArg === "all" ? SECTION_JOBS.map((j) => j.jobId) : jobsArg.split(",");
  const jobs: Record<
    string,
    { markdown: string; jobId: string; rawBody: string; charCount: number; outputTokens: number | null; stopReason: string | null; costUsd: number }
  > = {};
  const outPath = path.resolve(ROOT, outArg);
  const save = () =>
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          meta: {
            source: orderId === "golden" ? "golden(사주)" : `order:${orderId.slice(0, 8)}`,
            partial: ids.length < SECTION_JOBS.length,
            createdAt: new Date().toISOString(),
            spentUsd: spent,
          },
          input,
          chart,
          core,
          jobs,
          calls: allCalls,
        },
        null,
        2,
      ),
      "utf8",
    );

  const run = async (id: string) => {
    const job = SECTION_JOBS.find((j) => j.jobId === id);
    if (!job) throw new Error(`장 없음: ${id}`);
    const t0 = Date.now();
    const r = await generateSection({ chart, core, ilju, previewText, job });
    const cost = usd(r.calls as Call[]);
    allCalls.push(...(r.calls as Call[]));
    spent += cost;
    jobs[id] = {
      markdown: r.markdown,
      jobId: id,
      rawBody: r.rawBody,
      charCount: r.markdown.length,
      outputTokens: r.outputTokens,
      stopReason: r.stopReason,
      costUsd: cost,
    };
    console.log(
      `done ${id} chars=${r.markdown.length} out=${r.outputTokens} stop=${r.stopReason} calls=${r.calls.length} rewrites=${r.styleRewrites.length} ${Math.round((Date.now() - t0) / 1000)}s usd=${cost.toFixed(4)} total=${spent.toFixed(4)}`,
    );
    save();
  };

  if (jobsArg === "all") {
    // 운영과 같이 병렬. 하나라도 실패하면 끝난 장만 저장하고 멈춘다(재시도 없음)
    const results = await Promise.allSettled(ids.map((id) => run(id)));
    const failed = results
      .map((r, i) => (r.status === "rejected" ? `${ids[i]}: ${String(r.reason?.message ?? r.reason)}` : null))
      .filter(Boolean);
    save();
    guard();
    if (failed.length) throw new Error(`실패: ${failed.join(" | ")}`);
  } else {
    for (const id of ids) {
      await run(id);
      guard();
    }
  }
  save();
  console.log(`saved ${outArg} total=$${spent.toFixed(4)}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
