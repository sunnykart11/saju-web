/**
 * 운(대운·세운·월운)이 원국과 맺는 관계. 들어오는 천간·지지마다 십신, 원국(과 그 해의 대운)과 새로 생기는 합충형파해, 신살 글자를 계산한다.
 * 해석·점수는 만들지 않는다(AI가 쓴다).
 */
import type { AnalysisInput, Item, LuckEffect, Position } from "./types";
import { baseItems, incomingItems, relationsFromIncoming } from "./relations";
import { luckSinsalOf } from "./sinsal";
import { mainStemOf, tenGodOf } from "./tables";

type LuckContext = {
  input: AnalysisInput;
  base: Item[];
  dayStem: string;
  dayBranch: string;
  yearBranch: string;
};

export function makeContext(input: AnalysisInput, positions: Position[]): LuckContext {
  return {
    input,
    base: baseItems(positions),
    dayStem: input.pillars.day.stem,
    dayBranch: input.pillars.day.branch,
    yearBranch: input.pillars.year.branch,
  };
}

/** withDaeun: 세운·월운은 그 해의 대운 글자도 상대로 본다 */
export function effectOf(
  ctx: LuckContext,
  src: LuckEffect["src"],
  id: string,
  stem: string,
  branch: string,
  withDaeun?: { stem: string; branch: string } | null,
): LuckEffect {
  const base = withDaeun ? [...ctx.base, ...incomingItems("daeun", withDaeun.stem, withDaeun.branch)] : ctx.base;
  return {
    id,
    src,
    stem,
    branch,
    stemGod: tenGodOf(ctx.dayStem, stem),
    branchGod: tenGodOf(ctx.dayStem, mainStemOf(branch)),
    relations: relationsFromIncoming(base, incomingItems(src, stem, branch)),
    sinsal: luckSinsalOf(branch, ctx.dayStem, ctx.dayBranch, ctx.yearBranch),
  };
}

/** 대운 목록에서 해당 연도에 걸린 대운 */
export function daeunAtYear(input: AnalysisInput, year: number): { stem: string; branch: string; startYear: number; index: number } | null {
  let found: { stem: string; branch: string; startYear: number; index: number } | null = null;
  (input.daewoon ?? []).forEach((d, i) => {
    if (d.startYear <= year) found = { stem: d.stem, branch: d.branch, startYear: d.startYear, index: i };
  });
  return found;
}
