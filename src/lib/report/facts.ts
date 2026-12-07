/**
 * 사실 블록 — 코드가 문장까지 만든다 (AI는 이 값을 쓰지 않는다).
 * 대운 목록, 개운 목록, 열두 달 제목·별점·근거 줄, 두 해 요약, 질문 시기 결론.
 * 화면·메일·인쇄가 모두 <pre> 텍스트라 마크다운 표 대신 줄 목록으로 만든다.
 */
import { introPrefixOf } from "../saju/first-words-bank";
import { daewoonGrades } from "./daewoon-grade";
import { EVIDENCE_TEN_GOD_MAP } from "../ai/postprocess";
import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";
import { monthTagToCustomerLabel } from "../saju/month-scores";
export { buildQuestionTiming, daewoonChangeYms, formatQuestionTiming, planQuestionTiming } from "../saju/month-scores";
import { sectionTitle } from "../saju/preview";

const STEMS = "甲乙丙丁戊己庚辛壬癸";
const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
const STEM_KO = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"];
const BRANCH_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"];
const STEM_EL = ["나무", "나무", "불", "불", "흙", "흙", "쇠", "쇠", "물", "물"];
const BRANCH_EL = ["물", "흙", "나무", "나무", "흙", "불", "불", "흙", "쇠", "쇠", "흙", "물"];

export function ganjiKo(stem: string, branch: string): string {
  const s = STEMS.indexOf(stem);
  const b = BRANCHES.indexOf(branch);
  return s >= 0 && b >= 0 ? `${STEM_KO[s]}${BRANCH_KO[b]}` : "";
}

/** 하늘·땅 오행을 쉬운 말로 (예: 壬午 → "물·불") */
export function ganjiElementsKo(stem: string, branch: string): string {
  const s = STEMS.indexOf(stem);
  const b = BRANCHES.indexOf(branch);
  if (s < 0 || b < 0) return "";
  return STEM_EL[s] === BRANCH_EL[b] ? STEM_EL[s] : `${STEM_EL[s]}·${BRANCH_EL[b]}`;
}

export function stars(score: number): string {
  const n = Math.max(0, Math.min(5, Math.round(score)));
  return "★".repeat(n) + "☆".repeat(5 - n);
}

export function dateKo(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

export function ymKo(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
}

/* ------------------------------------------------------------------ 대운 */

export const DAEWOON_BLOCK_TITLE = "대운 한눈에";

/** 대운 장 맨 앞 목록. 나이는 시작 나이만 쓴다(끝 나이를 쓰면 "N세 대운" 검사와 어긋남) */
export function buildDaewoonListBlock(chart: ChartFacts): string {
  // 78세 무렵까지(앞 8개)만 보여 준다
  const grades = daewoonGrades(chart);
  const lines = chart.daewoon.slice(0, 8).map((d, i) => {
    const now = i === chart.currentDaewoonIndex ? " ◀ 지금" : "";
    const grade = grades[i] ? ` · ${grades[i].customerLabel}` : "";
    const start = d.startDate ? dateKo(d.startDate) : `${d.startYear}년`;
    return `- ${d.startAge}세부터 · ${start} · ${d.stem}${d.branch}(${ganjiKo(d.stem, d.branch)}) · ${ganjiElementsKo(d.stem, d.branch)} 기운${grade}${now}`;
  });
  const next = chart.nextDaewoonDate ? [`- 다음 대운이 바뀌는 날: ${dateKo(chart.nextDaewoonDate)}`] : [];
  return [`**${DAEWOON_BLOCK_TITLE}** (나이는 지금 기준 만 나이이고, 본문의 연도별 나이와 같은 기준)`, ...lines, ...next].join("\n");
}

/* ------------------------------------------------------------------ 개운 */

export const GAEWOON_BLOCK_TITLE = "개운 한눈에";

export function buildGaewoonListBlock(chart: ChartFacts): string {
  const g = chart.gaewoon;
  return [
    `**${GAEWOON_BLOCK_TITLE}**`,
    `- 색: ${g.colors.join("·")}`,
    `- 방향: ${g.directions.join("·")}`,
    `- 숫자: ${g.numbers.join("·")}`,
    `- 계절: ${g.season}`,
  ].join("\n");
}

/* ------------------------------------------------------------------ 열두 달 */

export function monthHeadingLine(core: CoreInsight, ym: string): string {
  const m = core.months.find((x) => x.ym === ym);
  const label = m ? monthTagToCustomerLabel(m.tag) : "다지기 달";
  return `**${ymKo(ym)} · ${label} · ${stars(m?.score ?? 3)}**`;
}

export function mainYearMonthYms(chart: ChartFacts): string[] {
  return chart.monthly.filter((m) => m.ym.startsWith(`${chart.yearRoles.main}-`)).map((m) => m.ym);
}

export function buildYearSummaryBlock(core: CoreInsight): string {
  // 키워드에 십신 이름이 섞여 나오면 쉬운 말로 바꿔 쓴다
  const easy = (k: string) =>
    k.replace(/비견|겁재|식신|상관|편재|정재|편관|정관|편인|정인/g, (t) => EVIDENCE_TEN_GOD_MAP[t] ?? t);
  const lines = core.yearThemes.map((y) => `- ${y.year}년 · ${easy(y.keyword)} · ${stars(y.score)}`);
  return ["**두 해 한눈에 보기**", ...lines].join("\n");
}

/* ------------------------------------------------------------------ 삽입 */

/** `## 제목` 줄 바로 뒤에 블록을 넣는다. 이미 들어 있으면 그대로 둔다. */
export function injectAfterHeading(md: string, sectionId: string, mainYear: number, block: string, blockTitle: string): string {
  if (md.includes(`**${blockTitle}**`)) return md;
  const title = sectionTitle(sectionId, mainYear);
  const lines = md.split("\n");
  const idx = lines.findIndex((l) => /^##\s+/.test(l) && l.replace(/^##\s+/, "").trim() === title);
  if (idx >= 0) {
    lines.splice(idx + 1, 0, "", block);
    return lines.join("\n");
  }
  const marker = lines.findIndex((l) => l.includes(`<<<SAJU:${sectionId}>>>`));
  if (marker >= 0) {
    lines.splice(marker + 1, 0, "", block);
    return lines.join("\n");
  }
  return `${block}\n\n${md}`;
}

/** 장 단위 사실 블록 삽입 (daewoon, people_gaewoon). 그 밖의 장은 그대로 */
export function injectFactBlocks(jobId: string, md: string, chart: ChartFacts): string {
  const main = chart.yearRoles.main;
  if (jobId === "daewoon") {
    return injectAfterHeading(md, "daewoon", main, buildDaewoonListBlock(chart), DAEWOON_BLOCK_TITLE);
  }
  if (jobId === "people_gaewoon") {
    return injectAfterHeading(md, "gaewoon", main, buildGaewoonListBlock(chart), GAEWOON_BLOCK_TITLE);
  }
  if (jobId === "intro_letter") {
    // 결제 전 화면에서 보여 준 첫마디(본문+노란 다리 문장)를 한 글자도 바꾸지 않고 첫마디 장 맨 앞에 둔다. 이어 쓰기는 AI가 한다
    const prefix = introPrefixOf(chart);
    if (prefix && !md.includes(prefix)) return injectAfterHeading(md, "intro", main, prefix, "__intro_prefix__");
  }
  return md;
}
