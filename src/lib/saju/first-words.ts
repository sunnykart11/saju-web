/**
 * 혜안아씨의 첫마디 미리보기: 문장 은행(일주 60개, 미리 만든 글) + 코드가 만든 다리 문장. 방문자당 AI 0회.
 * 응답 형식 { hook, sentences, bridge, mode }.
 */
import { bankEntryOf, bridgeOf, FIXED_LEAD } from "./first-words-bank";
import type { ChartFacts } from "./compute";

export type FirstWords = { hook: string; sentences: string[]; bridge: string; mode: "bank" };

export function buildFirstWords(chart: ChartFacts): FirstWords {
  const e = bankEntryOf(chart);
  return { hook: e.hook, sentences: [FIXED_LEAD, ...e.body], bridge: bridgeOf(chart), mode: "bank" };
}
