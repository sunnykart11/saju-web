/**
 * 부분 생성 모드(유료, 최소 범위): 이미 저장된 주문의 명식·핵심 해석(입력 보존)을 그대로 쓰고, 지정한 장만 다시 생성한 뒤 그 장만 감사한다.
 *   npx tsx scripts/partial-run.ts --plan "7=c26264fd:intro_letter;8=36ef7322:myeongsik,daewoon;9=bad91789:threeYears;10=fdbff822:answer_futureLetters" [--budget 4] [--confirm]
 *
 * - --confirm이 없으면 호출 없이 예상 비용만 출력한다(계획·예상 비용을 사용자에게 보여 주는 단계).
 * - 예상 비용 = 그 주문의 원장(usageLedger)에서 같은 장의 실측 비용(없으면 장당 $0.15). 예상 합계 ×1.5가 예산을 넘으면 호출하지 않고 멈춘다.
 * - 실제 생성은 scripts/gen-sections.ts(재시도 없음, 예산 초과 시 멈춤)에 맡긴다. 장 하나가 끝날 때마다 예산을 다시 확인한다.
 * - 결과: docs/compare/partial-<시각>.md (자동 감사 = 기계 결과. 사람 읽기 판정은 별도 칸이며 '미판정'으로 둔다). 본문은 커밋하지 않는다.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const argv = process.argv.slice(2);
const opt = (name: string, def = ""): string => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const CONFIRM = argv.includes("--confirm");
// 생성 뒤 라이브 경로와 같은 후처리(문장 수리 Haiku + 코드 대체)를 거친 본문을 감사한다. --post-only는 이미 생성된 번들에만 적용(Sonnet 재생성 없음)
const POST_ONLY = argv.includes("--post-only");
process.env.MOCK_AI = "";
const BUDGET = Number(opt("--budget", "4"));
const FALLBACK_PER_JOB = 0.15;

type Entry = { no: string; prefix: string; jobs: string[] };

function parsePlan(plan: string): Entry[] {
  return plan
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(\d+)=([0-9a-f]{4,}):([A-Za-z_,]+)$/.exec(s);
      if (!m) throw new Error(`계획 형식 오류: ${s} (예: 8=36ef7322:myeongsik,daewoon)`);
      return { no: m[1], prefix: m[2], jobs: m[3].split(",") };
    });
}

const stamp = (): string => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
};

async function main() {
  const plan = parsePlan(opt("--plan"));
  if (!plan.length) throw new Error('사용법: --plan "8=36ef7322:myeongsik,daewoon;..." [--budget 4] [--confirm]');
  const store = await import("../src/lib/store");
  const { estimateUsd } = await import("../src/lib/ai/pricing");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const redis = store.getRedis();

  const rows: { e: Entry; orderId: string; est: Record<string, number> }[] = [];
  for (const e of plan) {
    const key = ((await redis.keys(`order:${e.prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) throw new Error(`${e.no}번(${e.prefix}): 주문이 Redis에 없다(72시간 만료). 새 주문이 필요하다`);
    const orderId = key.slice("order:".length);
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    if (!report?.chart || !report.core) throw new Error(`${e.no}번: report 비어 있음`);
    const est: Record<string, number> = {};
    for (const j of e.jobs) {
      if (!SECTION_JOBS.some((x) => x.jobId === j)) throw new Error(`장 없음: ${j}`);
      const entries = (report.usageLedger ?? []).filter((x) => x.jobId === j && x.phase === "primary");
      const usd = entries.reduce(
        (s, x) =>
          s +
          estimateUsd({
            model: (x.model as "claude-sonnet-5-5" | "claude-haiku-5-5") ?? "claude-sonnet-5-5",
            inputTokens: x.inputTokens ?? 0,
            outputTokens: x.outputTokens ?? 0,
            cacheCreationInputTokens: x.cacheCreationInputTokens ?? 0,
            cacheReadInputTokens: x.cacheReadInputTokens ?? 0,
          }),
        0,
      );
      est[j] = usd > 0 ? usd : FALLBACK_PER_JOB;
    }
    rows.push({ e, orderId, est });
  }
  const total = POST_ONLY ? 0.01 * calls0(rows.length) : rows.reduce((s, r) => s + Object.values(r.est).reduce((a, b) => a + b, 0), 0);
  const calls = rows.reduce((s, r) => s + r.e.jobs.length, 0);
  function calls0(n: number) {
    return n * 2;
  }
  console.log(`[partial] 계획: ${rows.length}건 · 장 ${calls}개 · Sonnet 호출 ${calls}회(재시도 없음, 문장 수리 Haiku는 이 도구에서 부르지 않음)`);
  for (const r of rows) console.log(`  - ${r.e.no}번 ${r.orderId.slice(0, 8)}: ${r.e.jobs.map((j) => `${j} ≈$${r.est[j].toFixed(3)}`).join(", ")}`);
  console.log(`[partial] 예상 합계 ≈ $${total.toFixed(2)} (여유 ×1.5 = $${(total * 1.5).toFixed(2)}), 예산 $${BUDGET.toFixed(2)}`);
  if (total * 1.5 > BUDGET) {
    console.error("[partial] 예상 합계×1.5가 예산을 넘어 호출하지 않고 멈춘다.");
    process.exit(3);
  }
  if (!CONFIRM) {
    console.log("[partial] --confirm이 없어 호출하지 않았다.");
    process.exit(0);
  }

  const dir = path.join(ROOT, "docs", "compare", "partial");
  fs.mkdirSync(dir, { recursive: true });
  const out: string[] = [`# 부분 생성 ${stamp()}`, "", "자동 감사는 기계 결과다(합격 아님). 사람 읽기 판정은 아래 '미판정'을 본문을 읽은 뒤에만 채운다.", "", "| # | 주문 | 장 | 비용 | 자동 감사 치명(기계) | 사람 읽기 판정 |", "| --- | --- | --- | ---: | --- | --- |"];
  let spent = 0;
  for (const r of rows) {
    const per = Math.max(0.3, Object.values(r.est).reduce((a, b) => a + b, 0) * 2);
    const left = BUDGET - spent;
    if (left <= 0.05) {
      out.push(`| ${r.e.no} | ${r.orderId.slice(0, 8)} | ${r.e.jobs.join(", ")} | $0.00 | 예산 소진으로 시작하지 않음 | 미판정 |`);
      continue;
    }
    const file = path.join(dir, `${r.orderId.slice(0, 8)}.json`);
    const spentBefore = spent;
    const g = POST_ONLY ? { status: 0, stdout: "saved total=$0", stderr: "" } : spawnSync("npx", ["tsx", "scripts/gen-sections.ts", r.orderId.slice(0, 8), r.e.jobs.join(","), String(Math.min(per, left).toFixed(2)), path.relative(ROOT, file)], { cwd: ROOT, encoding: "utf8", shell: true });
    const cost = Number(/total=\$?([0-9.]+)/.exec(`${g.stdout}`.split("\n").filter((l) => l.startsWith("saved")).pop() ?? "")?.[1] ?? 0);
    spent += cost;
    if (g.status !== 0 || !fs.existsSync(file)) {
      out.push(`| ${r.e.no} | ${r.orderId.slice(0, 8)} | ${r.e.jobs.join(", ")} | $${cost.toFixed(2)} | 생성 실패: ${(g.stderr || g.stdout).trim().split("\n").pop()} | 미판정 |`);
      console.error(`[partial] ${r.e.no}번 실패: ${(g.stderr || g.stdout).trim().split("\n").pop()}`);
      break;
    }
    // 라이브 경로와 같은 순서: 문장 수리(Haiku) → 코드 대체(finalizeSentenceFixes). generateSection 자체는 이 단계를 하지 않는다
    {
      const { jobDeps } = await import("../src/lib/jobs/handlers");
      const { finalizeSentenceFixes } = await import("../src/lib/report/sentence-repair");
      // 생성 직후 원본(후처리 전)은 .gen.json으로 한 번만 남기고, 후처리는 항상 그 원본에서 시작한다
      const genCopy = file.replace(/\.json$/, ".gen.json");
      if (!fs.existsSync(genCopy)) fs.copyFileSync(file, genCopy);
      const bundle = JSON.parse(fs.readFileSync(genCopy, "utf8")) as { chart: never; core: { questionTiming?: string }; jobs: Record<string, { markdown: string; jobId: string }> };
      for (const [id, job] of Object.entries(bundle.jobs)) {
        const rep = await jobDeps.repair({ chart: bundle.chart, jobId: id, markdown: job.markdown, core: bundle.core });
        const { estimateUsd: est } = await import("../src/lib/ai/pricing");
        for (const c of rep.calls) spent += est({ model: "claude-haiku-5-5", inputTokens: c.inputTokens ?? 0, outputTokens: c.outputTokens ?? 0, cacheCreationInputTokens: c.cacheCreationInputTokens ?? 0, cacheReadInputTokens: c.cacheReadInputTokens ?? 0 });
        job.markdown = finalizeSentenceFixes(bundle.chart, rep.markdown, id, bundle.core);
      }
      fs.writeFileSync(file, JSON.stringify(bundle), "utf8");
    }
    const a = spawnSync("npx", ["tsx", "scripts/audit.ts", `bundle:${path.relative(ROOT, file).replace(/\\/g, "/")}`], { cwd: ROOT, encoding: "utf8", shell: true });
    const af = /→ (docs\/audit\/\S+\.md)/.exec(`${a.stdout}${a.stderr}`)?.[1];
    const codes: string[] = [];
    if (af && fs.existsSync(path.join(ROOT, af))) {
      for (const l of fs.readFileSync(path.join(ROOT, af), "utf8").split(/\r?\n/)) {
        const c = /^\| 치명 \| (.+?) \| (\d+) \|$/.exec(l);
        if (c) codes.push(`${c[1]} ${c[2]}`);
      }
    }
    const rowCost = spent - spentBefore;
    out.push(`| ${r.e.no} | ${r.orderId.slice(0, 8)} | ${r.e.jobs.join(", ")} | $${rowCost.toFixed(2)} | ${codes.join(", ") || "0건"} (${af ?? "감사 파일 없음"}) | 미판정 |`);
    console.log(`[partial] ${r.e.no}번 완료 $${rowCost.toFixed(2)} 누계 $${spent.toFixed(2)}`);
  }
  out.push("", `실측 합계 $${spent.toFixed(2)} (예산 $${BUDGET.toFixed(2)}). 본문 번들: docs/compare/partial/<주문앞자리>.json (이름 마스킹 전 — 커밋하지 않는다).`);
  const file = path.join(ROOT, "docs", "compare", `partial-${stamp()}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(`[partial] 결과: ${path.relative(ROOT, file)}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
