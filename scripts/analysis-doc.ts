/**
 * 해석 엔진 결과를 사람이 검토하는 문서로 출력한다. AI 호출 없음, Redis 읽기만.
 *   npx tsx scripts/analysis-doc.ts <주문 앞자리>   → docs/analysis/<앞자리>.md
 * 이름·생년월일·질문은 출력하지 않는다(8글자·성별만). docs/analysis/ 는 .gitignore 대상.
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeChart, inputFromChart } from "../src/lib/saju/analysis/index";
import type { Evidence } from "../src/lib/saju/analysis/types";
import { EL_EASY, ganjiKo, PALACES, PALACE_SHORT, type ChapterId } from "../src/lib/saju/analysis/tables";
import { fortuneRawToTag, starForTag, monthTagToCustomerLabel } from "../src/lib/saju/month-scores";
import { scoreMonthFortune } from "../src/lib/saju/preview";
import type { ChartFacts } from "../src/lib/saju/compute";

const ROOT = path.resolve(__dirname, "..");

function loadEnv() {
  const f = path.join(ROOT, ".env.local");
  if (!fs.existsSync(f)) return;
  for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const ko = (it: { src: string }) => (it.src === "daeun" ? "대운" : it.src === "seun" ? "세운" : it.src === "wolun" ? "월운" : PALACE_SHORT[it.src as keyof typeof PALACE_SHORT]);
const place = (ws: string[]) => (ws.length ? ws.map((w) => PALACE_SHORT[w as keyof typeof PALACE_SHORT] ?? w).join("·") : "-");

export function renderAnalysis(chart: ChartFacts, id: string): string {
  const a = analyzeChart(inputFromChart(chart));
  const s = a.strength;
  const y = s.yongshin;
  const L: string[] = [];
  const p = chart.pillars;
  const eight = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ");
  L.push(`# 해석 엔진 결과 — ${id}`, "", `- 8글자(년 월 일 시): ${eight} · 성별 ${chart.gender === "F" ? "여" : "남"}`, `- 리포트 연도: 복기 ${chart.yearRoles.review} / 신년 ${chart.yearRoles.main}`, "- 이름·생년월일·질문은 싣지 않았다. AI 호출 없음.", "");

  L.push("## 1. 자리별 십신(지장간 포함)", "", "| 자리 | 천간 | 십신 | 지지 | 본기 십신 | 지장간(여기→중기→본기, 십신, ✓=천간에 투출) |", "| --- | --- | --- | --- | --- | --- |");
  for (const pal of PALACES) {
    const st = a.positions.find((x) => x.slot === `${pal}Stem`);
    const br = a.positions.find((x) => x.slot === `${pal}Branch`);
    if (!st || !br) continue;
    L.push(`| ${PALACE_SHORT[pal]} | ${st.char}(${EL_EASY[st.element]}) | ${st.isDayMaster ? "일간(나)" : st.tenGod} | ${br.char}(${EL_EASY[br.element]}) | ${br.tenGod} | ${br.hidden.map((h) => `${h.stem} ${h.role} ${h.tenGod}${h.revealed ? "✓" : ""}`).join(" → ")} |`);
  }

  L.push("", "## 2. 강약·용신", "");
  L.push(`- 판정: **${s.verdict}** (득령 ${s.deukryeong ? "○" : "×"} · 득지 ${s.deukji ? "○" : "×"} · 득세 ${s.deukse ? "○" : "×"} → ${s.points}/4점${s.neutralish ? ", 중화에 가까워 도움−소모 부호로 정함" : ""})`);
  L.push(`- 도움(비겁+인성) − 소모(식상+재성+관성) = ${s.balance.toFixed(2)}`);
  L.push(`- 십성 가중 합: ${Object.entries(s.weights).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(" · ")}`);
  L.push(`- 십성 개수(겉): ${Object.entries(s.counts).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  L.push(`- **용신 ${y.element}(${EL_EASY[y.element]})** · 단계 ${y.stage} · ${y.note}`);
  L.push(`- 오행 등급: ${(["목", "화", "토", "금", "수"] as const).map((e) => `${e} ${y.tier[e] > 0 ? "+" : ""}${y.tier[e]}`).join(" · ")} (+2 용신 / +1 희신 / 0 한신 / −1 구신 / −2 기신)`);
  L.push(`- 기존 개운 기준(computeChart.usefulElement): ${chart.usefulElement} ${chart.usefulElement === y.element ? "— 새 엔진과 **같음**" : "— 새 엔진과 **다름** (③에서 어느 쪽을 쓸지 결정 필요)"}`);

  L.push("", "## 3. 격", "", `- **${a.gyeok.name}** — 월지 ${a.gyeok.basis.role} ${a.gyeok.basis.stem}(${a.gyeok.basis.tenGod})${a.gyeok.basis.revealed ? " 천간에 투출" : ""}`, `- ${a.gyeok.evidence.plain}`);

  L.push("", "## 4. 십신 구조 판정", "");
  if (!a.structures.length) L.push("- 해당 구조 없음");
  for (const e of a.structures) L.push(`- **${e.key.replace("structure:", "")}** (강도 ${e.strength}, ${place(e.where)}, 장: ${e.chapters.join("·")}) — ${e.plain}`);

  L.push("", "## 5. 원국 안의 관계", "", "| 종류 | 글자 | 자리 | 본문 사용 |", "| --- | --- | --- | --- |");
  if (!a.relations.rels.length) L.push("| (없음) | | | |");
  for (const r of a.relations.rels) L.push(`| ${r.kind}${r.complete ? "" : "(미완)"} | ${r.chars.join("")} | ${r.items.map((i) => `${ko(i)}${i.type === "stem" ? "천간" : "지지"}`).join(" ↔ ")} | ${r.bodyUse ? "○" : "× (계산만)"} |`);

  L.push("", "## 6. 신살 (기준 포함)", "", "| 신살 | 기준 | 글자 | 자리 | 조건부 |", "| --- | --- | --- | --- | --- |");
  if (!a.sinsal.hits.length) L.push("| (없음) | | | | |");
  for (const h of a.sinsal.hits) L.push(`| ${h.name} | ${h.basis} | ${h.target} | ${place(h.where)} | ${h.conditional ? "○" : ""} |`);

  L.push("", "## 7. 대운별 작용", "", "| # | 대운 | 시작 연도 | 십신(천간/지지) | 용신 등급(천간/지지) | 원국과의 관계 | 영향 궁위 |", "| --- | --- | --- | --- | --- | --- | --- |");
  for (const d of a.daeun) {
    const now = d.index === chart.currentDaewoonIndex ? " ◀지금" : "";
    L.push(`| ${d.index + 1}${now} | ${d.stem}${d.branch}(${ganjiKo(d.stem, d.branch)}) | ${d.startYear} | ${d.stemGod}/${d.branchGod} | ${d.stemTier}/${d.branchTier} | ${d.relations.map((r) => `${r.kind} ${r.chars.join("")}`).join(", ") || "-"} | ${place(d.palaces)} |`);
  }

  L.push("", "## 8. 과거 연도 스캔 (복기 연도 앞 15년)", "", "| 순위 | 연도 | 간지 | 점수 | 이유 라벨 | 신호 |", "| ---: | ---: | --- | ---: | --- | --- |");
  a.pastScan.forEach((r, i) => {
    const picked = a.pastYears.some((e) => e.key === `past:${r.year}`);
    L.push(`| ${i + 1}${picked ? " ★" : ""} | ${r.year} | ${r.stem}${r.branch} | ${r.score} | ${r.labels.join("·") || "-"} | ${r.signals.map((x) => `${x.note} +${x.points}`).join("; ") || "-"} |`);
  });
  L.push("", `★ = 본문에 짚는 해(최소 4점, 상위 최대 4개): ${a.pastYears.map((e) => e.key.slice(5)).join(", ") || "없음"}`);
  for (const e of a.pastYears) L.push(`- ${e.plain}  (장: ${e.chapters.join("·")})`);

  L.push("", "## 9. 리포트 2년 월운 (새 점수 vs 기존 점수)", "", "| 월 | 월건 | 새 점수 | 새 태그 | 새 별점 | 기존 태그 | 기존 별점 | 이유 |", "| --- | --- | ---: | --- | --- | --- | --- | --- |");
  const dist: Record<string, number> = {};
  for (const w of a.wolun) {
    const ym = w.id.slice(6);
    const tag = fortuneRawToTag(w.raw);
    const star = starForTag(tag, w.raw);
    const old = chart.monthly.find((m) => m.ym === ym)!;
    const oraw = scoreMonthFortune(old.tenGod);
    const otag = fortuneRawToTag(oraw);
    dist[monthTagToCustomerLabel(tag)] = (dist[monthTagToCustomerLabel(tag)] ?? 0) + 1;
    L.push(`| ${ym} | ${w.stem}${w.branch} | ${w.raw} | ${tag} | ${star} | ${otag} | ${starForTag(otag, oraw)} | ${w.reasons.join(" / ") || "-"} |`);
  }
  L.push("", `새 점수 달 이름 분포: ${Object.entries(dist).map(([k, v]) => `${k} ${v}`).join(" · ")}`);

  L.push("", "## 10. 장별 배정 근거", "");
  const order: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];
  for (const c of order) {
    const keys = a.chapterPlan[c];
    const own = keys.filter((k) => a.evidenceIndex[k].chapters.length === 1);
    L.push(`### ${c} — 근거 ${keys.length}개 (단독 ${own.length}개)`, "");
    if (c === "answer") L.push("- 질문 분류에 맞는 장의 근거를 조립 단계에서 가져온다(10절 표 참고).", "");
    for (const k of keys) {
      const e: Evidence = a.evidenceIndex[k];
      L.push(`- \`${k}\` [${e.kind}·${e.strength}] ${e.plain}`);
    }
    L.push("");
  }
  return L.join("\n");
}

async function main() {
  loadEnv();
  const prefix = process.argv[2];
  if (!prefix) throw new Error("사용법: <주문 앞자리>");
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const redis = store.getRedis();
  const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
  if (!key) throw new Error("주문 없음");
  const orderId = key.slice("order:".length);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart) throw new Error("report 비어 있음");
  const id = orderId.slice(0, 8);
  const out = path.join(ROOT, "docs", "analysis", `${id}.md`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, renderAnalysis(report.chart as ChartFacts, id), "utf8");
  console.log(`wrote docs/analysis/${id}.md`);
  process.exit(0);
}
if (require.main === module) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
