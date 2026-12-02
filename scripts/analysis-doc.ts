/**
 * 해석 엔진 결과를 사람이 검토하는 문서로 출력한다. AI 호출 없음, Redis 읽기만.
 *   npx tsx scripts/analysis-doc.ts <주문 앞자리>   → docs/analysis/<앞자리>.md (+ 끝에 샘플 비교표)
 * 이름·생년월일·질문은 출력하지 않는다(8글자·성별만). docs/analysis/ 는 .gitignore 대상.
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeChart, DAEUN_USED, inputFromChart } from "../src/lib/saju/analysis/index";
import type { AnalysisInput, ChartAnalysis, Evidence } from "../src/lib/saju/analysis/types";
import { EL_EASY, ganjiKo, PALACES, PALACE_SHORT, type ChapterId } from "../src/lib/saju/analysis/tables";
import { renderJohuProposal } from "./johu-proposal";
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
const LABEL: Record<string, string> = { 기회: "좋은 달", 재물: "좋은 달", 귀인: "좋은 달", 연애: "좋은 달", 다지기: "다지기 달", 휴식: "쉬어 가는 달", 주의: "조심할 달" };

const CHANGES3 = `## 변경 요약 (3차 수정)

| # | 고친 것 |
| --- | --- |
| 1 | 일간·일지가 걸린 충은 희기와 무관하게 "크게 흔들려"가 먼저, 희기는 방향만("흔들린 끝에 정리되는 쪽" / "흔들리고 부담이 남는 쪽"). 겁재→재성은 "돈이 나가거나 나눠야 할 일", 일간→재성은 "내가 직접 감당하느라 지치는 쪽" |
| 2 | 세운 이유 최대 4개·월운 2개, 우선순위 ①일간·일지 ②용신 합·충 ③삼합·방합 ④나머지 ⑤오행 줄. 2026 丙午 합거, 2027 丁未 일간 충이 문장에 들어감 |
| 3 | 신강 용신: 인성 과다 → 재성, 비겁 과다 → 식상/관성(재성 아님) |
| 4 | 전왕·종강(丙午 丁巳 丙午 丁巳 → 화), 종격 후보(희기 중립) |
| 5 | 경계 사주(점수 2 또는 |도움−소모| < 0.8)는 관계 희기를 중립으로 |
| 6 | gaewoon 샘플 강약 계산(12절) |
| 7 | 문장: 궁위 "겉과 속 모두", kin:parents " / " 제거, 배우자 별 월지 우선, health:clash-state 삭제→걸린 자리를 구체적으로, 쉼표 이은 문장 정리 |
| 대운 | 지금·다음 대운 2~3문장, 지난 대운·58세 이후 1문장 |
| ③ | 장별 근거 재료 프롬프트, 월운 점수·미리보기 점수 엔진 교체, 신살 허용 용어 정책, 깊이 감사, golden MOCK 재작성 |

`;

const CHANGES = `## 변경 요약 (2차 수정)

| # | 고친 것 |
| --- | --- |
| 1 | 오행 개수 동률 처리("겉 글자로는 나무·흙·쇠가 2글자씩"). 건강 장 주재료는 지장간 가중 기준 가장 약한 기운(\`element:weakest\`) |
| 2 | 대운 문구: 지금 지나는 대운만 "지금 지나는 대운", 나머지는 "그 대운" |
| 3 | 조사: 엔진 문장이 \`ko-particle\`을 거침(괄호·따옴표 뒤는 본말 기준). 조사 테스트 추가 |
| 4 | 과거 연도 라벨이 나이를 본다(만 22세 미만: 일→학업·진로, 돈→집안 형편 등) |
| 5 | 세운·월운에서 부분 형 누락: 같은 글자가 여러 자리에 있으면 첫 글자만 골라 대운 쪽과 겹쳐 지워지던 것을 모든 조합으로 고침(대운·세운·월운은 원래부터 같은 판정 함수). 월운은 **원국 + 그 해 대운**만 상대한다(세운은 안 봄 — 같은 해 안의 흐름이라 별도 축으로 두지 않음) |
| 6 | 과거 연도 동점: 점수 → 가장 센 단일 신호 → 최근 해 |
| 7 | 관계에 희기 판정 {이로운 쪽, 해로운 쪽, 종합}. 용신 쪽이 기신 쪽을 누르면 이로움(감점 없음). 甲庚충은 상관패인으로 풀림 |
| 8 | 원국 관계 거리 가중: 붙은 자리는 그대로, 떨어진 자리(년-일·월-시·년-시)는 강도 −1 |
| 9 | 같은 두 글자의 합+형(巳申)은 복합 근거 하나(결혼 주재료, 연애·건강은 보조) |
| 10 | 년주=월주 같은 기둥이면 궁위·사회 문장을 합치고 "같은 기둥이 두 번" 독립 근거 추가 |
| 11 | 근거 하나의 장 수 최대 2개(첫마디 포함)를 테스트로 강제 |
| 12 | 관계 문장을 (종류 × 두 자리 궁위 × 두 글자 십신 × 희기)로 조립. 같은 문장이 3번 넘게 나오면 실패하는 테스트 추가 |
| 13 | 대운은 앞 ${DAEUN_USED}개만, 칸마다 용신 등급 + 가장 센 관계 1개 |
| 14 | 월운 이유는 가장 센 2개만 |
| 15 | 월운을 길흉 점수 + 변동 강도 두 축으로. 변동 강도 ≥3은 "움직임 큰 달"(별점 최대 3, 좋은 달 자리면 다지기 달로 낮춤) |
| 16 | 달 이름은 24개월 안 상대 순위(좋은 25% · 다지기 25% · 쉬어 30% · 조심 20%). 상한이 우선 |
| 17 | 샘플 비교표(맨 끝) |
| 결정 | 용신 출처를 새 엔진으로 단일화(\`computeChart\`가 호출, \`scoreStrength\`·\`pickUsefulElement\`(gaewoon.ts) 삭제). 일불충이 근거는 PLAN-rewrite 2-8 |
`;

export function renderAnalysis(chart: ChartFacts, id: string): string {
  const input = inputFromChart(chart);
  const a = analyzeChart(input);
  const s = a.strength;
  const y = s.yongshin;
  const L: string[] = [];
  const p = chart.pillars;
  const eight = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ");
  L.push(`# 해석 엔진 결과 — ${id}`, "", CHANGES3, CHANGES, `- 8글자(년 월 일 시): ${eight} · 성별 ${chart.gender === "F" ? "여" : "남"}`, `- 리포트 연도: 복기 ${chart.yearRoles.review} / 신년 ${chart.yearRoles.main}`, "- 이름·생년월일·질문은 싣지 않았다. AI 호출 없음.", "");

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
  L.push(`- computeChart.usefulElement: ${chart.usefulElement} (이제 새 엔진이 출처 — 항상 같다)`);

  L.push("", "## 3. 격", "", `- **${a.gyeok.name}** — 월지 ${a.gyeok.basis.role} ${a.gyeok.basis.stem}(${a.gyeok.basis.tenGod})${a.gyeok.basis.revealed ? " 천간에 투출" : ""}`, `- ${a.gyeok.evidence.plain}`);

  L.push("", "## 4. 십신 구조 판정", "");
  if (!a.structures.length) L.push("- 해당 구조 없음");
  for (const e of a.structures) L.push(`- **${e.key.replace("structure:", "")}** (강도 ${e.strength}, ${place(e.where)}, 장: ${e.chapters.join("·")}) — ${e.plain}`);

  L.push("", "## 5. 원국 안의 관계 (희기·거리 포함)", "", "| 종류 | 글자 | 자리 | 거리 | 희기 | 이로운 쪽 / 해로운 쪽 | 본문 |", "| --- | --- | --- | --- | --- | --- | --- |");
  if (!a.relations.rels.length) L.push("| (없음) | | | | | | |");
  for (const r of a.relations.rels) {
    const j = r.judge;
    L.push(`| ${r.kind}${r.complete ? "" : "(미완)"} | ${r.chars.join("")} | ${r.items.map((i) => `${ko(i)}${i.type === "stem" ? "천간" : "지지"}`).join(" ↔ ")} | ${r.far ? "떨어짐(−1)" : "붙음"} | ${j?.verdict ?? "-"}${j?.tag ? `(${j.tag})` : ""} | ${j ? `${j.good.join(",") || "-"} / ${j.bad.join(",") || "-"}` : "-"} | ${r.bodyUse ? "○" : "× (계산만)"} |`);
  }
  L.push("", "관계 근거(본문 재료):", "");
  for (const e of a.relations.evidence) L.push(`- \`${e.key}\` [강도 ${e.strength} · 장 ${e.chapters.join("·")}${e.assist ? ` · 보조 ${e.assist.join("·")}` : ""}] ${e.plain}`);

  L.push("", "## 6. 신살 (기준 포함)", "", "| 신살 | 기준 | 글자 | 자리 | 조건부 |", "| --- | --- | --- | --- | --- |");
  if (!a.sinsal.hits.length) L.push("| (없음) | | | | |");
  for (const h of a.sinsal.hits) L.push(`| ${h.name} | ${h.basis} | ${h.target} | ${place(h.where)} | ${h.conditional ? "○" : ""} |`);

  L.push("", `## 7. 대운별 작용 (앞 ${DAEUN_USED}개)`, "", "| # | 대운 | 시작 연도 | 십신(천간/지지) | 용신 등급(천간/지지) | 핵심 문장 |", "| --- | --- | --- | --- | --- | --- |");
  for (const d of a.daeun) {
    const now = d.index === chart.currentDaewoonIndex ? " ◀지금" : "";
    const ev = a.evidenceIndex[`daeun:${d.index}`];
    L.push(`| ${d.index + 1}${now} | ${d.stem}${d.branch}(${ganjiKo(d.stem, d.branch)}) | ${d.startYear} | ${d.stemGod}/${d.branchGod} | ${d.stemTier}/${d.branchTier} | ${ev.plain} |`);
  }

  L.push("", "## 8. 과거 연도 스캔 (복기 연도 앞 15년)", "", "| 순위 | 연도 | 나이대 | 간지 | 점수 | 최대 단일 | 이유 라벨 | 신호 |", "| ---: | ---: | --- | --- | ---: | ---: | --- | --- |");
  a.pastScan.forEach((r, i) => {
    const picked = a.pastYears.some((e) => e.key === `past:${r.year}`);
    L.push(`| ${i + 1}${picked ? " ★" : ""} | ${r.year} | ${r.age != null ? (r.age < 22 ? "만 22세 미만" : "성인") : "-"} | ${r.stem}${r.branch} | ${r.score} | ${r.maxSignal} | ${r.labels.join("·") || "-"} | ${r.signals.map((x) => `${x.note} +${x.points}`).join("; ") || "-"} |`);
  });
  L.push("", `★ = 본문에 짚는 해(최소 4점, 상위 최대 4개, 동점은 가장 센 단일 신호 → 최근 해): ${a.pastYears.map((e) => e.key.slice(5)).join(", ") || "없음"}`);
  for (const e of a.pastYears) L.push(`- ${e.plain}  (장: ${e.chapters.join("·")})`);

  L.push("", "## 9. 리포트 2년 월운", "", "길흉 점수(raw) · 변동 강도(vol) · 상대 순위 달 이름. ⚠ = 움직임 큰 달(별점 ≤3). ", "", "| 월 | 월건 | 길흉 | 변동 | 순위 | 달 이름 | 별점 | 이유(가장 센 것) |", "| --- | --- | ---: | ---: | ---: | --- | --- | --- |");
  const dist: Record<string, number> = {};
  for (const w of a.wolun) {
    const ym = w.id.slice(6);
    const t = a.monthTags.find((r) => r.ym === ym)!;
    dist[LABEL[t.tag]] = (dist[LABEL[t.tag]] ?? 0) + 1;
    L.push(`| ${ym} | ${w.stem}${w.branch} | ${w.raw} | ${w.volatility}${w.moving ? " ⚠" : ""} | ${t.rank} | ${LABEL[t.tag]}${t.capped ? "(상한으로 낮춤)" : ""} | ${t.star} ${w.reasons.join(" / ") || "-"} |`);
  }
  L.push("", `새 달 이름 분포: ${Object.entries(dist).map(([k, v]) => `${k} ${v}`).join(" · ")}`);

  L.push("", "## 10. 장별 배정 근거", "");
  const order: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];
  for (const c of order) {
    const keys = a.chapterPlan[c];
    const own = keys.filter((k) => a.evidenceIndex[k].chapters.length === 1);
    L.push(`### ${c} — 근거 ${keys.length}개 (단독 ${own.length}개${a.assistPlan[c].length ? `, 보조 ${a.assistPlan[c].length}개` : ""})`, "");
    if (c === "answer") L.push("- 질문 분류에 맞는 장의 근거를 조립 단계에서 가져온다.", "");
    for (const k of keys) {
      const e: Evidence = a.evidenceIndex[k];
      L.push(`- \`${k}\` [${e.kind}·${e.strength}] ${e.plain}`);
    }
    for (const k of a.assistPlan[c]) L.push(`- (보조) \`${k}\``);
    L.push("");
  }
  return L.join("\n");
}

/* ---------------------------------------------------------------- 샘플 비교 */

type Sample = { name: string; input: AnalysisInput };

function syn(name: string, y: string, m: string, d: string, h: string): Sample {
  return {
    name,
    input: {
      gender: "F",
      pillars: { year: { stem: y[0], branch: y[1] }, month: { stem: m[0], branch: m[1] }, day: { stem: d[0], branch: d[1] }, hour: { stem: h[0], branch: h[1] } },
      reviewYear: 2026,
      mainYear: 2027,
      birthYear: 1990,
    },
  };
}

export function sampleRow(sample: Sample): string {
  const a: ChartAnalysis = analyzeChart(sample.input);
  const p = sample.input.pillars;
  const eight = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ");
  const dist: Record<string, number> = { "좋은 달": 0, "다지기 달": 0, "쉬어 가는 달": 0, "조심할 달": 0 };
  for (const t of a.monthTags) dist[LABEL[t.tag]] += 1;
  const moving = a.monthTags.filter((t) => t.moving).length;
  const top3 = a.pastScan.slice(0, 3).map((r) => `${r.year}(${r.score}${r.labels[0] ? `·${r.labels[0]}` : ""})`).join(" ");
  return `| ${sample.name} | ${eight} | ${a.strength.verdict}${a.strength.neutralish ? "(중화)" : ""} · 용신 ${a.strength.yongshin.element} | ${dist["좋은 달"]} / ${dist["다지기 달"]} / ${dist["쉬어 가는 달"]} / ${dist["조심할 달"]} | ${moving} | ${top3} |`;
}

export function renderSamples(samples: Sample[]): string {
  const L = ["", "## 11. 샘플 확인 (AI 0회)", "", "달 이름 분포는 좋은 / 다지기 / 쉬어 가는 / 조심할 달(24개월), 변동 큰 달 수, 과거 연도 상위 3개(점수·대표 라벨).", "", "| 샘플 | 8글자 | 강약·용신 | 달 이름 분포 | 움직임 큰 달 | 과거 상위 3 |", "| --- | --- | --- | --- | ---: | --- |"];
  for (const s of samples) L.push(sampleRow(s));
  return L.join("\n");
}

/** gaewoon 테스트 샘플(1995-08-12 10:00 남): 옛 방식은 신약, 새 엔진은 신강(중화)으로 나온 사주의 득령·득지·득세 계산 */
export async function renderGaewoonSample(): Promise<string> {
  const { computeChart } = await import("../src/lib/saju/compute");
  const { buildPositions, analyzeStrength } = await import("../src/lib/saju/analysis/core");
  const { hiddenShares } = await import("../src/lib/saju/analysis/tables");
  const c = computeChart({ name: "t", gender: "M", calendar: "solar", year: 1995, month: 8, day: 12, hour: 10, minute: 0, concern: "방향", question: null, maritalStatus: "single", asOf: "2026-11-18T03:00:00.000Z" });
  const input = inputFromChart(c);
  const pos = buildPositions(input);
  const st = analyzeStrength(input, pos);
  const p = c.pillars;
  const L: string[] = ["", "## 12. gaewoon 샘플의 강약 계산 (옛 신약 → 새 신강)", "", `- 8글자: ${[p.year, p.month, p.day, p.hour!].map((x) => `${x.stem}${x.branch}`).join(" ")} · 남`, `- 일간 ${p.day.stem}(나)`, "", "| 자리 | 천간 | 천간 십신 | 지지 | 지장간(몫, 십신·묶음) |", "| --- | --- | --- | --- | --- |"];
  for (const pal of PALACES) {
    const sp = pos.find((x) => x.slot === `${pal}Stem`)!;
    const bp = pos.find((x) => x.slot === `${pal}Branch`)!;
    const sh = hiddenShares(bp.char);
    L.push(`| ${PALACE_SHORT[pal]} | ${sp.char} | ${sp.isDayMaster ? "나" : `${sp.tenGod}(${sp.group})`} | ${bp.char} | ${bp.hidden.map((h, i) => `${h.stem} ${h.role} ${sh[i].share} ${h.tenGod}(${h.group})`).join(" / ")} |`);
  }
  const mb = pos.find((x) => x.slot === "monthBranch")!;
  const db = pos.find((x) => x.slot === "dayBranch")!;
  const help = (b: typeof mb) => hiddenShares(b.char).reduce((acc, h, i) => acc + (b.hidden[i].group === "비겁" || b.hidden[i].group === "인성" ? h.share : 0), 0);
  L.push("", `- **득령** ${st.deukryeong ? "○" : "×"}: 월지 ${mb.char}의 도움(비겁+인성) 몫 ${help(mb).toFixed(2)} (기준 0.5 이상)`);
  L.push(`- **득지** ${st.deukji ? "○" : "×"}: 일지 ${db.char}의 도움 몫 ${help(db).toFixed(2)} (기준 0.5 이상)`);
  L.push(`- **득세** ${st.deukse ? "○" : "×"}: 월지·일지를 뺀 나머지(년간·월간·시간, 년지·시지)의 도움 ≥ 소모 (천간 1, 지지는 자리 힘 1 × 지장간 몫)`);
  L.push(`- 점수 = 득령 2 + 득지 1 + 득세 1 = **${st.points}/4** → ${st.points === 2 ? "중화(경계): 도움−소모 부호로 정함" : st.verdict}`);
  L.push(`- 도움 − 소모 = ${st.balance.toFixed(2)} (십성 가중: ${Object.entries(st.weights).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(" · ")}) → **${st.verdict}**, 경계 사주=${st.borderline ? "예(관계 희기는 중립)" : "아니오"}`);
  L.push(`- 용신: ${st.yongshin.element} · ${st.yongshin.stage} · ${st.yongshin.note}`);
  L.push("- 옛 방식(본기만, 월지 ×2, 동점이면 득령): 도움 4 − 소모 4 = 0 → 동점 → 월지 본기 庚(정관)이라 신약 → 용신 수. 새 방식은 지장간 중기·여기와 일지(득지)를 반영해 도움이 조금 앞선다.");
  return L.join("\n");
}

async function main() {
  loadEnv();
  const prefix = process.argv[2];
  if (!prefix) throw new Error("사용법: <주문 앞자리>");
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const redis = store.getRedis();
  const load = async (pre: string): Promise<{ id: string; chart: ChartFacts } | null> => {
    const key = ((await redis.keys(`order:${pre}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) return null;
    const orderId = key.slice("order:".length);
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    return report?.chart ? { id: orderId.slice(0, 8), chart: report.chart as ChartFacts } : null;
  };
  const main = await load(prefix);
  if (!main) throw new Error("주문 없음 또는 report 비어 있음");
  const samples: Sample[] = [{ name: `${main.id}(이 문서)`, input: inputFromChart(main.chart) }];
  const golden = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/report-golden.json"), "utf8")) as { chart: ChartFacts };
  samples.push({ name: "golden", input: inputFromChart(golden.chart) });
  const other = await load("66d6f2d4");
  samples.push(other ? { name: "66d6f2d4", input: inputFromChart(other.chart) } : { name: "66d6f2d4 (Redis에 없음 — 건너뜀)", input: samples[1].input });
  if (!other) samples.pop();
  samples.push(syn("합성: 신강", "甲寅", "乙卯", "甲子", "丙寅"));
  samples.push(syn("합성: 중화", "丙寅", "甲戌", "丁卯", "庚子"));
  samples.push(syn("합성: 한 오행이 아주 많음(불)", "丙午", "丁巳", "丙午", "丁巳"));
  const out = path.join(ROOT, "docs", "analysis", `${main.id}.md`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${renderAnalysis(main.chart, main.id)}\n${renderSamples(samples)}\n${await renderGaewoonSample()}\n\n${renderJohuProposal(main.chart, main.id)}\n`, "utf8");
  console.log(`wrote docs/analysis/${main.id}.md (샘플 ${samples.length}개${other ? "" : ", 66d6f2d4 없음"})`);
  process.exit(0);
}
if (require.main === module) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
