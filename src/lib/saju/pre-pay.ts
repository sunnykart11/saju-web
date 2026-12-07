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
import { hookCards } from "./hook-cards";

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
  chapters: ChapterCardData[];
};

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
    const what = chapterWhat(id, ctx.hasQuestion);
    const tz = pickTeaser(id, ctx, seed);
    if (what && tz) chapters.push({ id, what, teaser: tz.text });
  }
  return {
    hook: bankEntryOf(chart).hook,
    elements: elementDistribution(chart),
    elementLine: elementLineOf(chart),
    months: Array.from({ length: 12 }, (_, i) => i + 1),
    hookCards: hookCards(chart),
    chapters,
  };
}
