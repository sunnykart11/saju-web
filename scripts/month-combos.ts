/**
 * 열두 달 문장의 자리 × 십신 × 세기 조합을 실제 문장으로 전부 뽑아 검수표를 만든다. AI 호출 없음.
 *   npx tsx scripts/month-combos.ts   → docs/compare/month-combos.md (커밋 제외)
 * 허용 조합(화이트리스트)은 src/lib/report/signals.ts의 PLACE_OK. ✗는 자리 말을 빼고 서술만 쓰는 조합이다.
 */
import fs from "node:fs";
import path from "node:path";
import { BROKE, CUR_DOWN, CUR_STEADY, CUR_UP, PARTNER, PAST_DOWN, PAST_STEADY, PAST_UP, PREG, TOPIC_CUR, TOPIC_PAST } from "../src/lib/report/life-language";
import { markerFrames } from "../src/lib/report/life-language";
import { MEANING, MEANING_STRONG, PLACE_OK, PRED, TAKE, placed, placeOfDomain, type Domain } from "../src/lib/report/signals";

const ROOT = path.resolve(__dirname, "..");
const GROUPS = ["인성", "관성", "식상", "재성", "비겁"] as const;
const PLACES = ["work", "family", "close", "plan", "multi"] as const;
const PLACE_NAME: Record<string, string> = { work: "직장(월주)", family: "집안(년주)", close: "가까운 사이(일지)", plan: "진행 중인 일(시주)", multi: "일 전반" };
const TONES = [
  ["pos", "strong", "좋음(좋은 달)"],
  ["pos", "normal", "좋음-차분(다지기 달)"],
  ["neg", "mild", "약함(쉬어 가는 달)"],
  ["neg", "normal", "나쁨(조심할 달)"],
  ["neg", "hard", "센 나쁨(조심할 달·충)"],
] as const;
const L: string[] = ["# 월 문장 조합 검수표", "", "AI 호출 없음. ✓=자리 말을 붙이는 허용 조합, ✗=자리 말을 빼고 서술만 쓰는 조합(화이트리스트 밖). 문장은 실제 코드가 만드는 문장이다.", ""];

L.push("## 1. 자리 × 십신 × 세기 (신호 문장)", "");
for (const place of PLACES) {
  L.push(`### ${PLACE_NAME[place]}`, "", "| 십신 | 세기 | 허용 | 문장(변형 1) | 문장(변형 2) |", "| --- | --- | --- | --- | --- |");
  for (const g of GROUPS) {
    for (const [pol, tone, label] of TONES) {
      const preds = (PRED[g] as unknown as Record<string, Record<string, string[]>>)[pol][tone];
      const ok = PLACE_OK[place][pol].includes(g);
      const s = preds.map((p, k) => placed(place as Domain, g, pol, p, { kids: false }, k));
      L.push(`| ${g} | ${label} | ${ok ? "✓" : "✗"} | ${s[0]} | ${s[1] ?? ""} |`);
    }
  }
  L.push("");
}
L.push("### 시주(진행 중인 일) 변형: 기혼·자녀 질문 / 임신 중", "");
for (const [name, ctx] of [["기혼·자녀 질문", { kids: true }], ["임신 중", { kids: true, pregnant: true }]] as const) {
  L.push(`- ${name}: ${[0, 1].map((k) => placeOfDomain("plan", ctx, k)).join(" / ")}`);
}
L.push("", "## 2. 십신 뜻이 그대로 들어올 때(자리 말 없음)", "", "| 십신 | 약한/기본 | 좋은 달용 |", "| --- | --- | --- |");
for (const g of GROUPS) L.push(`| ${g} | ${MEANING[g]} | ${g === "관성" || g === "비겁" ? "-" : MEANING_STRONG[g]} |`);
L.push("", "## 3. 일간·일지가 걸린 센 신호", "", "| 십신 | 문장 |", "| --- | --- |");
for (const g of GROUPS) L.push(`| ${g} | ${TAKE[g]} |`);

L.push("", "## 4. 지난 달 / 지금 달 문장", "", "### 장소 영역(자리 말 + 서술)", "");
for (const place of PLACES) {
  const P = placeOfDomain(place as Domain, { kids: false }, 0);
  L.push(`- **${PLACE_NAME[place]}** (${P})`);
  for (const [dir, past, cur] of [["좋음", PAST_UP, CUR_UP], ["평범", PAST_STEADY, CUR_STEADY], ["나쁨", PAST_DOWN, CUR_DOWN]] as const) {
    L.push(`  - 지난 달·${dir}: ${past.map((x) => x.replace("{P}", P)).join(" / ")}`);
    L.push(`  - 지금 달·${dir}: ${cur.map((x) => x.replace("{P}", P)).join(" / ")}`);
  }
}
L.push("", "### 십신·분야 영역(자리 말 없이 전용 문장)", "");
for (const k of Object.keys(TOPIC_PAST)) {
  L.push(`- **${k}**`);
  for (const dir of ["up", "steady", "down"] as const) {
    L.push(`  - 지난 달·${dir}: ${TOPIC_PAST[k][dir].join(" / ")}`);
    L.push(`  - 지금 달·${dir}: ${TOPIC_CUR[k][dir].join(" / ")}`);
  }
}

L.push("", "## 5. 상황별 문장(질문 달)", "");
for (const [name, o] of [["이미 임신 중(건강 달)", PREG], ["지금 만나는 사람이 있음(인연 달)", PARTNER], ["이미 헤어진 뒤(인연 달)", BROKE]] as const) {
  L.push(`### ${name}`, "", `- 일어나는 일: ${o.event.join(" / ")}`, `- 할 일: ${o.todo.join(" / ")}`, "");
}

L.push("## 6. 분야 표식 틀(한 문장)", "", "같은 블록에서는 앞 세 어절이 겹치지 않게 달마다 하나씩 배정한다(assignMarkers).", "");
for (const p of ["이직 이야기를 꺼내기", "둘 사이를 솔직하게 짚어 보기", "몸을 챙기며 출산 준비하기"]) {
  L.push(`### ${p}`, "");
  for (const [label, r] of [["1순위", 1], ["2순위", 2], ["3순위", 3], ["장이 짚은 달", null]] as const) {
    L.push(`- ${label}`);
    markerFrames(p, r).forEach((s, i) => L.push(`  ${i + 1}. ${s}`));
  }
  L.push("");
}
const file = path.join(ROOT, "docs", "compare", "month-combos.md");
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, L.join("\n"), "utf8");
console.log(path.relative(ROOT, file));
