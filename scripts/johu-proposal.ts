/**
 * 조후 단계 설계안(구현 전) 문서 조각. 해석 엔진을 바꾸지 않고, 제안한 계산을 이 파일 안에서만 흉내 낸다.
 * AI 호출 없음. analysis-doc.ts가 docs/analysis/<id>.md 끝에 붙인다.
 */
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis";
import { elementWeights } from "../src/lib/saju/analysis/core";
import { computeChart, type ChartFacts } from "../src/lib/saju/compute";

type El5 = "목" | "화" | "토" | "금" | "수";
const EL5: El5[] = ["목", "화", "토", "금", "수"];
const COLORS: Record<El5, string> = { 목: "초록·연두", 화: "빨강·주황", 토: "노랑·베이지(흙빛)", 금: "흰색·은색", 수: "검정·남색" };
const SUMMER5 = new Set(["巳", "午", "未"]);
const WINTER5 = new Set(["亥", "子", "丑"]);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

type Johu = {
  season: "여름" | "겨울" | "해당 없음";
  pct: Record<El5, number>;
  J: number;
  band: "강" | "중" | "약";
  yong: El5 | null;
  johuTier: Record<El5, number>;
};

/** 제안: 지장간 가중 오행 비율로 조후 필요도 J(0~1)를 계산한다 */
export function johuOf(chart: ChartFacts): Johu {
  const a = analysisOf(chart);
  const w = elementWeights(a.positions) as Record<El5, number>;
  const tot = EL5.reduce((n, e) => n + w[e], 0);
  const pct = Object.fromEntries(EL5.map((e) => [e, w[e] / tot])) as Record<El5, number>;
  const mb = chart.pillars.month.branch;
  if (SUMMER5.has(mb)) {
    const J = pct.수 < 0.15 ? clamp01((pct.화 + pct.토 - 0.4) / 0.2) : 0;
    return { season: "여름", pct, J, band: J >= 0.6 ? "강" : J >= 0.3 ? "중" : "약", yong: "수", johuTier: { 수: 2, 금: 1, 토: -1, 화: -2, 목: 0 } };
  }
  if (WINTER5.has(mb)) {
    const J = pct.화 < 0.15 ? clamp01((pct.수 + pct.금 - 0.4) / 0.2) : 0;
    return { season: "겨울", pct, J, band: J >= 0.6 ? "강" : J >= 0.3 ? "중" : "약", yong: "화", johuTier: { 화: 2, 목: 1, 금: -1, 수: -2, 토: 0 } };
  }
  return { season: "해당 없음", pct, J: 0, band: "약", yong: null, johuTier: { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 } };
}

/** 제안: 억부 등급과 조후 등급을 구간(강·중·약)으로 합친다 */
export function mergeTier(base: Record<El5, number>, j: Johu): Record<El5, number> {
  if (j.band === "약" || !j.yong) return { ...base };
  const out = { ...base };
  if (j.band === "강") {
    const dev = EL5.find((e) => base[e] === 2);
    for (const e of EL5) out[e] = j.johuTier[e];
    if (dev && dev !== j.yong) out[dev] = Math.max(out[dev], 1);
    return out;
  }
  for (const e of EL5) {
    const jt = j.johuTier[e];
    // 억부 용신(+2)은 그대로 둔다. 조후와 부호가 반대인 나머지 오행은 한신(0)으로 낮춘다
    if (base[e] !== 2 && jt !== 0 && base[e] !== 0 && Math.sign(jt) !== Math.sign(base[e])) out[e] = 0;
    else if (base[e] !== 2 && jt !== 0 && base[e] === 0) out[e] = 0;
  }
  out[j.yong] = Math.max(out[j.yong], 1);
  return out;
}

const tierStr = (t: Record<El5, number>) => EL5.map((e) => `${e} ${t[e] > 0 ? "+" : ""}${t[e]}`).join(" · ");
const yongOf = (t: Record<El5, number>) => EL5.filter((e) => t[e] === 2).join("·") || "-";
const heeOf = (t: Record<El5, number>) => EL5.filter((e) => t[e] === 1).join("·") || "-";
const giOf = (t: Record<El5, number>) => EL5.filter((e) => t[e] <= -1).map((e) => `${e}(${t[e]})`).join("·") || "-";

function baseTier(chart: ChartFacts): Record<El5, number> {
  const t = analysisOf(chart).strength.yongshin.tier as Record<string, number>;
  return Object.fromEntries(EL5.map((e) => [e, t[e]])) as Record<El5, number>;
}

export function renderJohuProposal(mainChart: ChartFacts, mainId: string): string {
  const asOf = "2026-12-02T12:00:00+09:00";
  const case1 = computeChart({ name: "합성1", gender: "M", calendar: "solar", year: 1978, month: 12, day: 14, hour: 8, minute: 30, concern: "돈", question: "큰돈을 모으려면 언제부터 시작해야 해?", maritalStatus: "married", asOf });
  const case2 = computeChart({ name: "합성2", gender: "F", calendar: "solar", year: 1998, month: 7, day: 22, hour: null, minute: null, concern: "사랑", question: "언제쯤 연애할 수 있을까?", maritalStatus: "single", asOf });
  const rows = [
    { label: `${mainId}(테스트 A)`, chart: mainChart },
    { label: "5건 중 1번(겨울생·남·기혼)", chart: case1 },
    { label: "5건 중 2번(여름생·여·미혼·시간 모름)", chart: case2 },
  ];
  const L: string[] = [];
  L.push("## 13. 조후 단계 설계안 (구현 전 · AI 0회)", "");
  L.push("### 13-1. 지금 엔진의 조후 단계", "");
  L.push("- 여름 달(巳午未)이면서 **겉 글자** 불이 3개 이상이거나 물이 0개일 때만 물을 용신으로 본다. 겨울 달(亥子丑)은 불이 0개이거나 물이 3개 이상일 때만 불을 본다(`analysis/core.ts` 1단계 조후).");
  L.push("- 겉 글자 개수만 보고 지장간(속)의 힘은 보지 않는다. 이 사주처럼 불·흙이 속에 많아도 조건에 안 걸린다.");
  L.push("- 조후가 안 걸리면 억부(신약이면 내 편 기운 등)로 간다. 억부 희신이 흙이라 개운법이 흙빛 소품을 권한다.", "");
  L.push("### 13-2. 제안: 조후 필요도 J로 구간을 나눠 합친다", "");
  L.push("1. **조후 필요도 J(0~1)** — 지장간 가중 오행 비율로 계산한다.");
  L.push("   - 여름 달: 물 비율이 15% 미만일 때만 J = clamp((불+흙 비율 − 40%) / 20%, 0, 1). 물 비율이 15% 이상이면 J = 0.");
  L.push("   - 겨울 달: 불 비율이 15% 미만일 때만 J = clamp((물+쇠 비율 − 40%) / 20%, 0, 1).");
  L.push("2. **구간**: 강(J 0.6 이상) · 중(0.3 이상 0.6 미만) · 약(0.3 미만).");
  L.push("3. **합치는 방법** — 억부 등급(용신 +2 · 희신 +1 · 한신 0 · 구신 −1 · 기신 −2)과 조후 등급(여름: 물 +2 · 쇠 +1 · 흙 −1 · 불 −2 / 겨울: 불 +2 · 나무 +1 · 쇠 −1 · 물 −2)을 구간별로 합친다.");
  L.push("   - 강: 조후 등급을 그대로 쓰고, 억부 용신이던 오행은 최소 희신(+1)으로 남긴다. 조후가 용신, 억부 용신이 희신.");
  L.push("   - 중: 억부 용신(+2)은 그대로 두고, 나머지 오행 중 조후와 부호가 반대인 것은 한신(0)으로 낮추고, 조후 용신은 최소 희신(+1)으로 올린다. 용신은 그대로, 조후 용신이 희신으로 추가.");
  L.push("   - 약: 억부만(지금과 같음).");
  L.push("4. **판정 단계 표시**: 강이면 stage = 조후, 중이면 억부(조후 보정), 약이면 억부.", "");
  L.push("### 13-3. 이 사주와 5건 입력 1번(겨울생)·2번(여름생)에서 용신이 어떻게 바뀌나", "");
  L.push("| 사주 | 월지 | 지장간 가중 비율(목·화·토·금·수) | 조후 필요도 J · 구간 | 지금: 용신 / 희신 / 기신 | 제안: 용신 / 희신 / 기신 | 개운 색(지금 → 제안) |");
  L.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const r of rows) {
    const base = baseTier(r.chart);
    const j = johuOf(r.chart);
    const merged = mergeTier(base, j);
    const colors = (t: Record<El5, number>) => EL5.filter((e) => t[e] >= 1).map((e) => `${COLORS[e]}(${t[e] === 2 ? "용신" : "희신"})`).join(" / ");
    L.push(
      `| ${r.label} | ${r.chart.pillars.month.branch}(${j.season}) | ${EL5.map((e) => `${(j.pct[e] * 100).toFixed(0)}%`).join("·")} | ${j.J.toFixed(2)} · ${j.band} | ${yongOf(base)} / ${heeOf(base)} / ${giOf(base)} (${analysisOf(r.chart).strength.yongshin.stage}) | ${yongOf(merged)} / ${heeOf(merged)} / ${giOf(merged)} | ${colors(base)} → ${colors(merged)} |`,
    );
  }
  L.push("", "등급 전체(지금 → 제안):", "");
  for (const r of rows) L.push(`- ${r.label}: ${tierStr(baseTier(r.chart))}  →  ${tierStr(mergeTier(baseTier(r.chart), johuOf(r.chart)))}`);
  L.push("", "### 13-4. 개운법·월운 점수에 어떻게 반영하나", "");
  L.push("- **엔진 한 곳만 바꾼다**: `analysis/core.ts`의 용신 등급(tier)이 곧 `yongshin.tier`이고, 세운·월운·대운·분야별 점수가 모두 이 값을 읽는다. 합친 등급을 `tier`로 내보내면 점수·태그·열두 달 이름·대운 평가(`gradeLabel`)가 한 번에 따라온다.");
  L.push("- **개운법**: 개운 색·방향·숫자·계절은 용신 오행으로 정하고, 희신 오행은 '거들어 주는 기운'으로만 쓴다. 중 구간에서는 용신(예: 쇠)은 그대로이고 희신에 물이 추가돼 \"검정·남색을 섞어도 좋아\"가 나온다. 억부 희신이던 흙은 한신(0)으로 내려가 \"흙빛 소품\" 권유가 사라진다. 강 구간에서는 용신 자체가 물이다.");
  L.push("- **월운·세운 점수**: 물(여름) 또는 불(겨울)이 들어오는 해·달의 등급이 올라가고 반대 기운이 들어오는 해·달은 내려가 달 이름(좋은 달·조심할 달)과 별점이 바뀐다. golden·미리보기 점수·열두 달 배정·질문 달이 모두 달라지므로 구현 뒤 golden과 테스트 기대값을 다시 만들어야 한다.");
  L.push("- **테스트 A**: J가 중 구간이면 용신 쇠는 그대로, 물이 희신으로 추가되고 흙은 한신이 된다(표 참고).");
  L.push("- **건강운**: 가장 약한 기운(물)을 근거로 한 '찬 음료 피하기'와 개운법의 충돌 방지 규칙은 그대로 둔다.", "");
  L.push("### 13-5. 확인이 필요한 결정", "");
  L.push("1. 비율 기준(40%·20%)과 구간 경계(0.3·0.6)를 이대로 쓸지.");
  L.push("2. 강 구간에서 억부 용신을 희신으로 낮출지(또는 한신으로).");
  L.push("3. 종격·전왕(종강) 판정이 우선이면 조후를 건너뛰는 지금 순서를 유지할지.");
  L.push("4. 구현 뒤 golden·테스트 기대값 재생성 범위(대운 평가·열두 달 이름·질문 달이 바뀐다).");
  return L.join("\n");
}
