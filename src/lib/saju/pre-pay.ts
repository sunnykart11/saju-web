/**
 * 결제 직전 화면 데이터(AI 0회). /api/preview 응답에 같이 실려 입력 직후 바로 화면에 나온다.
 *  - 후킹 한 줄: 첫마디 문장 은행(일주별) 한 줄.
 *  - 오행 분포(엔진의 오행 개수)와 많은/부족한 오행 한 줄.
 *  - 열두 달 표: 달 이름만, 전부 잠금(달별 평가는 리포트에서 AI가 한다).
 *  - 장별 카드(노출 1~2개 + 잠금 목록). 노출 문장·잠금 범위는 `config/chapter-guide.ts`, 맛보기는 `config/chapter-teasers.ts`.
 * 이름·생일·질문 원문은 이 값에 들어가지 않는다.
 */
import { bankEntryOf } from "./first-words-bank";
import { chapterWhat, type ChapterCardData } from "../../config/chapter-guide";
import { pickTeaser, type AgeBand, type Marital, type TeaserCtx } from "../../config/chapter-teasers";
import type { ChartFacts } from "./compute";
import { sectionOrderOf } from "../report-v2/outline";
import { hookCards, hookFacts } from "./hook-cards";
import { analysisOf } from "./analysis";
import type { SinsalName } from "./analysis/types";

export type PrePay = {
  /** 후킹 한 줄 */
  hook: string;
  /** 오행 분포(나무·불·흙·쇠·물) + 많은/부족한 한 줄 설명 */
  elements: { name: string; n: number }[];
  elementLine: string;
  /** 신년 열두 달(1~12). 전부 잠금 */
  months: number[];
  /** 다리 문장 아래 후킹 카드(엔진 사실, 달은 [월] 가림 자리) */
  hookCards: string[];
  /**
   * 화면 맨 위 질문 카드의 사실 문장(2026-12-25): 신살 한 줄 + 때 예고 + "전체 풀이에서" 마무리(달은 가림, 횟수는 엔진 값).
   * 질문 줄("방금 네가 물은 것")은 화면이 입력값에서 붙인다 — 이 값에는 질문 원문이 들어가지 않는다.
   * 결제 전 캐시(같은 세션)의 옛 값에는 없어서 선택 항목이다
   */
  chatCard?: string[];
  chapters: ChapterCardData[];
};

/** 질문 카드용 신살 한 줄(원인 서술, 작성 중 화면의 신살 순서와 같은 우선순위, 문장은 다르다) */
const CARD_SINSAL: { name: SinsalName; line: string }[] = [
  { name: "도화", line: "네 사주엔 도화가 있어서 마음을 흔드는 사람과 유혹이 유난히 자주 찾아오는 편이야." },
  { name: "홍염", line: "네 사주엔 홍염이 있어서 은근한 끌림이 끊이지 않는 편이야." },
  { name: "역마", line: "네 사주엔 역마가 있어서 자리를 옮기고 싶은 마음이 주기적으로 올라와." },
  { name: "화개", line: "네 사주엔 화개가 있어서 생각이 깊어질수록 혼자 끙끙 앓기 쉬워." },
  { name: "천을귀인", line: "네 사주엔 천을귀인이 있어서 막힌 일도 사람 덕에 풀리곤 해." },
  { name: "문창귀인", line: "네 사주엔 문창귀인이 있어서 따져 보고 배우면서 답을 찾는 편이야." },
  { name: "귀문관살", line: "네 사주엔 귀문관살이 있어서 촉이 좋은 만큼 생각도 많아지기 쉬워." },
  { name: "양인", line: "네 사주엔 양인이 있어서 한번 마음먹으면 세게 밀어붙이는 편이야." },
  { name: "괴강", line: "네 사주엔 괴강이 있어서 네가 끌고 가야 직성이 풀리는 편이야." },
];

/**
 * 질문 카드의 사실 문장(AI 0회): 마지막 질문(화면이 붙인다)을 엔진 사실과 엮는다.
 * 횟수는 엔진이 계산한 값 그대로, 몇 월인지는 가린다(사용자 결정 2026-12-25). 문장이 가리킨 것은 리포트가 실제로 다룬다
 * (고민 달은 명식표의 [결제 전 화면에 보인 사실]로 AI에 들어간다).
 */
export function chatCardOf(chart: ChartFacts): string[] {
  const f = hookFacts(chart);
  const main = chart.yearRoles.main;
  const owned = new Set(analysisOf(chart).sinsal.map((s) => s.name));
  const sin = CARD_SINSAL.find((s) => owned.has(s.name));
  const lines: string[] = [];
  if (sin) lines.push(sin.line);
  const lead = sin ? "게다가" : "마침";
  if (f.concernMonths) {
    lines.push(`${lead} ${main}년엔 네 ${chart.concern} 자리가 움직이는 달이 ${f.concernMonths.months.length}번 있거든.`);
    lines.push("몇 월인지, 그래서 어떻게 하면 좋을지는 전체 풀이에서 바로 짚어 줄게.");
  } else if (f.dayBranch) {
    const word = f.dayBranch.kind === "합·충" ? "묶이고 부딪치는" : f.dayBranch.kind === "합" ? "묶이는" : "부딪치는";
    lines.push(`${lead} ${main}년은 네 일지(태어난 날의 땅 글자)가 ${word} 해거든.`);
    lines.push("무엇이 그렇고 어떻게 하면 좋을지는 전체 풀이에서 바로 짚어 줄게.");
  } else {
    lines.push(`${main}년 네 흐름이 어디서 풀리고 어디서 막히는지, 어떻게 하면 좋을지는 전체 풀이에서 바로 짚어 줄게.`);
  }
  return lines;
}

/** 오행 한글 이름과 여덟 글자(시간 모름이면 여섯 글자) 안의 개수 */
function elementDistribution(chart: ChartFacts): { name: string; n: number }[] {
  const c = chart.elementCount;
  return [
    { name: "나무", n: c.wood },
    { name: "불", n: c.fire },
    { name: "흙", n: c.earth },
    { name: "쇠", n: c.metal },
    { name: "물", n: c.water },
  ];
}

/** 오행 개수 그래프 아래 한 줄: 많은 오행·부족한 오행 */
export function elementLineOf(chart: ChartFacts): string {
  const d = elementDistribution(chart);
  const max = Math.max(...d.map((x) => x.n));
  const min = Math.min(...d.map((x) => x.n));
  const many = d.filter((x) => x.n === max).map((x) => x.name);
  const few = d.filter((x) => x.n === min).map((x) => x.name);
  const manyPart = `${many.join("·")} 기운이 가장 많아`;
  if (min === 0) return `${manyPart}. ${few.join("·")} 기운은 하나도 없어서 따로 채워 주면 좋아.`;
  if (max === min) return "다섯 기운이 고르게 있는 편이야.";
  return `${manyPart}. ${few.join("·")} 기운은 상대적으로 적은 편이야.`;
}

const MARITALS: readonly string[] = ["single", "married", "divorced", "widowed", "unknown"];
function maritalOf(raw: string): Marital {
  return (MARITALS.includes(raw) ? raw : "unknown") as Marital;
}
function ageBandOf(age: number): AgeBand {
  return age < 30 ? "u30" : age < 40 ? "30s" : age < 50 ? "40s" : age < 60 ? "50s" : "60p";
}

export function hasQuestion(chart: Pick<ChartFacts, "question">): boolean {
  return Boolean(chart.question && chart.question.trim());
}

/** 맛보기 문장 조건에 쓰는 입력값(이름·생일·질문 원문 없음) */
function teaserCtxOf(chart: ChartFacts): TeaserCtx {
  return {
    reviewYear: chart.yearRoles.review,
    mainYear: chart.yearRoles.main,
    concern: chart.concern,
    marital: maritalOf(chart.maritalStatus),
    hasQuestion: hasQuestion(chart),
    ageBand: ageBandOf(chart.age),
  };
}

/** seed: 입력값 해시(같은 고객은 같은 문장) */
export function buildPrePay(chart: ChartFacts, seed = "0"): PrePay {
  const ctx = teaserCtxOf(chart);
  const chapters: ChapterCardData[] = [];
  for (const id of sectionOrderOf(chart)) {
    const what = chapterWhat(id, ctx.hasQuestion, chart.yearRoles);
    const tz = pickTeaser(id, ctx, seed);
    if (what && tz) chapters.push({ id, what, teaser: tz.text });
  }
  return {
    hook: bankEntryOf(chart).hook,
    elements: elementDistribution(chart),
    elementLine: elementLineOf(chart),
    months: Array.from({ length: 12 }, (_, i) => i + 1),
    hookCards: hookCards(chart),
    chatCard: chatCardOf(chart),
    chapters,
  };
}
