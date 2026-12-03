/**
 * 일관성 검수 튜닝(소량 실호출): 저장된 주문 5건의 본문에 검수(찾기만)를 돌려, 하위 에이전트가 지적했던 장끼리 모순을 얼마나 잡는지 본다.
 *   npx tsx scripts/consistency-check.ts [--no-call]
 * - 실제 Haiku 호출: 주문당 1회(찾기만, 다시 쓰기 없음). 예상 비용 $0.1 이하. 사용자 승인 범위 안에서만 쓴다.
 * - 결과: docs/compare/consistency-check-<시각>.md (본문 원문은 싣지 않고 80자 이내 인용만, 이름 마스킹)
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

type Issue = { para: string; kind: string; quote: string; reason: string };
type Truth = { label: string; job: RegExp; test: RegExp };

/** 하위 에이전트(2026-12-03 실배치 판정)가 지적한 장끼리 모순. job = 어느 장(잡 id)에서 잡혀야 하는지, test = 이유·인용에 나올 낱말 */
const TRUTH: Record<string, Truth[]> = {
  "11e055ee": [
    { label: "건강 '흙 기운 넘침' ↔ 신약", job: /health/, test: /흙|힘/ },
    { label: "건강 '불 기운 가장 약해' ↔ 명식", job: /health/, test: /불|도움|배움/ },
    { label: "결혼 '속마음 자리 조용' ↔ 명식 책임", job: /marriage|love/, test: /속마음/ },
    { label: "2028 결혼 ↔ 대운 장", job: /marriage|daewoon/, test: /2028/ },
    { label: "삼키다 터뜨리는 습관 4개 장 반복", job: /career|myeongsik|people|answer/, test: /삼키|서운|혼자|반복|되풀이/ },
  ],
  "6b16f357": [
    { label: "돈 바탕 평균 ↔ 얇음", job: /money|myeongsik/, test: /돈/ },
    { label: "책임 맡은 만큼 ↔ 혼자 다", job: /myeongsik|daewoon/, test: /책임/ },
    { label: "몸 신호 해 2028 ↔ 2029", job: /health|daewoon/, test: /2028|2029/ },
    { label: "건강 차가움 ↔ 개운 열기", job: /health|people_gaewoon/, test: /차갑|열|물 기운|불 기운/ },
    { label: "혼자 버티기 반복", job: /intro|myeongsik|daewoon|career|people|answer/, test: /혼자|버티|반복|되풀이/ },
  ],
  "82d07dd3": [
    { label: "건강 흙 넘침 ↔ 신약", job: /health/, test: /흙|힘/ },
    { label: "결혼 속마음 자리 ↔ 명식 책임", job: /marriage|love|myeongsik/, test: /속마음/ },
    { label: "2028 결혼 ↔ 대운", job: /marriage|daewoon/, test: /2028/ },
    { label: "삼키다 터뜨리는 습관 반복", job: /.*/, test: /삼키|요구|반복|되풀이/ },
  ],
  "09bad89d": [
    { label: "2028 대운 ↔ 직업", job: /daewoon|career/, test: /2028/ },
    { label: "4월 가장 재물 ↔ 6월 별점", job: /threeYears/, test: /4월|6월|재물/ },
    { label: "나와 같은 기운 없다 ↔ 있다", job: /myeongsik|people|health/, test: /나와 같은|내 편/ },
    { label: "혼자 버티기 반복", job: /.*/, test: /혼자|버티|서운|반복|되풀이/ },
  ],
  "31f864ab": [
    { label: "8월 평가 신년 문단 ↔ 열두 달", job: /threeYears/, test: /8월/ },
    { label: "대운 1970·1980 상반", job: /daewoon/, test: /1970|1980/ },
    { label: "책임·인맥·도움 기운 어긋남", job: /myeongsik|career|people/, test: /책임|인맥|도움|쇠/ },
    { label: "같은 편 없음·서운함 반복", job: /.*/, test: /같은 편|내 편|나와 같은|서운|반복|되풀이/ },
  ],
};

async function main() {
  const noCall = process.argv.includes("--no-call");
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { splitParagraphs, runConsistencyReview } = await import("../src/lib/report/consistency-review");
  const { haikuReviewCall, reviewCostUsd } = await import("../src/lib/ai/consistency");
  const redis = store.getRedis();
  const out: string[] = ["# 일관성 검수 튜닝 결과", "", "하위 에이전트가 지적한 장끼리 모순(TRUTH) 대비 검수가 잡은 비율. 본문은 80자 이내 인용만, 이름 마스킹(이 파일은 커밋하지 않는다).", ""];
  let totalTruth = 0;
  let totalHit = 0;
  let totalUsd = 0;
  let totalCalls = 0;
  for (const prefix of Object.keys(TRUTH)) {
    const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) {
      out.push(`## ${prefix}`, "- 주문 없음(만료)", "");
      continue;
    }
    const orderId = key.slice("order:".length);
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    if (!report?.chart || !report.core) continue;
    const name = report.chart.name || "고객";
    const mask = (s: string) => s.split(name).join("고객").slice(0, 80);
    const sections: Record<string, string> = {};
    for (const job of SECTION_JOBS) {
      const sec = report.sections[sectionStorageKey(job)];
      if (sec?.markdown) sections[job.jobId] = sec.markdown;
    }
    const paraCount = Object.entries(sections).reduce((n, [j, md]) => n + splitParagraphs(j, md).length, 0);
    let issues: Issue[] = [];
    let status = "skipped";
    if (!noCall) {
      const r = await runConsistencyReview({ chart: report.chart, core: report.core, sections, call: haikuReviewCall, findOnly: true });
      issues = r.issues;
      status = r.status + (r.error ? `(${r.error})` : "");
      totalUsd += reviewCostUsd(r.calls);
      totalCalls += r.calls.length;
    }
    out.push(`## ${prefix}`, `- 검수 대상 문단 ${paraCount}개 · 상태 ${status} · 찾은 어긋남 ${issues.length}개`);
    const truth = TRUTH[prefix];
    let hit = 0;
    for (const t of truth) {
      const found = issues.find((i) => t.job.test(i.para.split(":")[0]) && t.test.test(`${i.reason} ${i.quote}`));
      if (found) hit += 1;
      out.push(`- ${found ? "✓" : "✗"} ${t.label}${found ? ` ← [${found.kind}] ${mask(found.reason)}` : ""}`);
    }
    totalTruth += truth.length;
    totalHit += hit;
    out.push(`- 잡은 비율: ${hit}/${truth.length}`);
    const extra = issues.filter((i) => !truth.some((t) => t.job.test(i.para.split(":")[0]) && t.test.test(`${i.reason} ${i.quote}`)));
    if (extra.length) {
      out.push("- 지적 목록 밖에서 찾은 것(참고):");
      for (const i of extra) out.push(`  - ${i.para} [${i.kind}] "${mask(i.quote)}" — ${mask(i.reason)}`);
    }
    out.push("");
  }
  out.push(`## 합계`, `- 지적 대비 잡은 비율: ${totalHit}/${totalTruth} = ${totalTruth ? Math.round((totalHit / totalTruth) * 100) : 0}%`, `- 호출 ${totalCalls}회 · 추정 비용 $${totalUsd.toFixed(4)}`);
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  const file = path.join(ROOT, "docs", "compare", `consistency-check-${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(out.join("\n"));
  console.log(`저장: ${path.relative(ROOT, file)}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
