/**
 * 장별 고유 근거 카드(2026-12-04, 사람 판정 "새로 알게 되는 게 적다"): 장마다 그 장에만 배정되는 명식 근거를 코드가 만든다.
 * 재물=돈 기운 위치와 들어오는 해, 직업=책임·재주 기운 위치와 일터 자리, 연애=속마음 자리·매력 신살, 결혼=배우자 별 위치,
 * 인간관계=내 편 기운·귀인, 건강=오행 많고 적음(전통 해석 범위), 사주명식풀이=일간과 계절.
 * 프롬프트에는 "근거 → 생활 속 해석"으로 쓰라고 주고, 감사는 본문이 카드 낱말을 실제로 썼는지(미반영 기록)와
 * 다른 장 카드를 다시 설명했는지(재설명 기록)를 본다. 순수 함수(AI 호출 없음).
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import { groupOfGod, GROUP_SHORT, PALACE_SHORT, type ChapterId, type Group, type Palace } from "../saju/analysis/tables";
import type { ChartFacts } from "../saju/compute";
import { ageInYear } from "./timing-plan";

export type ChapterCard = { id: string; chapter: ChapterId; title: string; fact: string; keywords: string[] };

const PALACE_ORDER: Palace[] = ["year", "month", "day", "hour"];

function placesOf(chart: ChartFacts, g: Group): { outer: Palace[]; inner: Palace[] } {
  const a = analysisOf(chart);
  const outer = new Set<Palace>();
  const inner = new Set<Palace>();
  for (const p of a.positions) {
    if (!p.isDayMaster && p.group === g) outer.add(p.palace);
    if (p.type === "branch") for (const h of p.hidden) if (h.group === g) inner.add(p.palace);
  }
  const o = PALACE_ORDER.filter((x) => outer.has(x));
  return { outer: o, inner: PALACE_ORDER.filter((x) => inner.has(x) && !outer.has(x)) };
}

const names = (ps: Palace[]): string => ps.map((p) => PALACE_SHORT[p]).join("·");

function whereSentence(chart: ChartFacts, g: Group): string {
  const { outer, inner } = placesOf(chart, g);
  const label = GROUP_SHORT[g];
  if (outer.length) return `${label}이 ${names(outer)}에 겉으로 드러나 있다${inner.length ? ` (속에도 ${names(inner)})` : ""}`;
  if (inner.length) return `${label}이 겉에는 없고 ${names(inner)} 속에만 숨어 있다`;
  return `${label}이 타고난 자리에는 없다`;
}

/** 앞으로 세 해(신년~) 중 이 묶음의 기운이 들어오는 해 */
function yearsOf(chart: ChartFacts, g: Group): number[] {
  const a = analysisOf(chart);
  const out: number[] = [];
  for (let y = chart.yearRoles.main; y <= chart.yearRoles.main + 4; y++) {
    const e = a.seun.find((s) => s.id === `seun:${y}`);
    if (e && (groupOfGod(e.stemGod) === g || groupOfGod(e.branchGod) === g)) out.push(y);
  }
  return out;
}

function yearsSentence(chart: ChartFacts, g: Group): string {
  const ys = yearsOf(chart, g);
  const label = GROUP_SHORT[g];
  return ys.length ? `앞으로 ${ys.map((y) => `${y}년(${ageInYear(chart, y)}세가 되는 해)`).join("·")}에 ${label}이 들어온다` : `신년부터 4년 안에는 ${label}이 뚜렷하게 들어오는 해가 없다`;
}

const EL_WORD: Record<string, string> = { wood: "나무", fire: "불", earth: "흙", metal: "쇠", water: "물" };

/** 이 장 전용 카드(2개 이상). 해당 없는 장은 빈 배열 */
export function cardsOf(chart: ChartFacts, chapter: ChapterId): ChapterCard[] {
  const c = (id: string, title: string, fact: string, keywords: string[]): ChapterCard => ({ id: `${chapter}:${id}`, chapter, title, fact, keywords });
  const a = analysisOf(chart);
  switch (chapter) {
    case "money":
      return [
        c("jae-where", "돈 기운의 자리", whereSentence(chart, "재성"), ["돈 기운", ...new Set(PALACE_ORDER.flatMap((p) => (placesOf(chart, "재성").outer.concat(placesOf(chart, "재성").inner).includes(p) ? [PALACE_SHORT[p]] : [])))]),
        c("jae-years", "돈 기운이 들어오는 해", yearsSentence(chart, "재성"), ["돈 기운", "해"]),
      ];
    case "career":
      return [
        c("gwan-where", "책임 기운의 자리", whereSentence(chart, "관성"), ["책임 기운"]),
        c("sik-where", "재주 기운의 자리", whereSentence(chart, "식상"), ["재주 기운"]),
        c("month", "일터 자리의 기운", `일터 자리(태어난 달)의 기운은 ${a.positions.filter((p) => p.palace === "month" && !p.isDayMaster && p.group).map((p) => GROUP_SHORT[p.group as Group]).filter((x, i, arr) => arr.indexOf(x) === i).join("·") || "뚜렷하지 않다"}이다`, ["일터 자리"]),
      ];
    case "love": {
      const day = a.positions.filter((p) => p.palace === "day" && p.type === "branch" && p.group).map((p) => GROUP_SHORT[p.group as Group])[0];
      const dohwa = chart.sinsal.includes("도화");
      return [
        c("day-branch", "속마음 자리", `속마음 자리(일지)에 ${day ?? "뚜렷한 기운이 없"}${day ? "이 앉아 있다" : "다"}`, ["속마음 자리"]),
        c("dohwa", "끌림의 신호", dohwa ? "사람의 눈길을 끄는 매력(도화)이 계산되어 있다" : "눈에 띄게 끄는 매력(도화)은 계산되지 않는다", dohwa ? ["도화", "매력"] : ["끌림"]),
      ];
    }
    case "marriage": {
      // 결혼 장 전용: 배우자 자리(일지) 쪽의 움직임. (남성의 돈 기운·여성의 책임 기운은 재물·직업 장 카드와 겹치지 않게 쓰지 않는다)
      const dayBranch = a.positions.find((p) => p.palace === "day" && p.type === "branch");
      const hiddenGroups = [...new Set((dayBranch?.hidden ?? []).filter((h) => h.role !== "본기").map((h) => GROUP_SHORT[h.group]))];
      const moving: string[] = [];
      for (let y = chart.yearRoles.main; y <= chart.yearRoles.main + 4; y++) {
        const e = a.seun.find((x) => x.id === `seun:${y}`);
        if (e?.palaces.includes("day")) moving.push(`${y}년(${ageInYear(chart, y)}세가 되는 해)`);
      }
      return [
        c("spouse-palace", "배우자 자리의 속사정", `배우자 자리(일지) 깊은 곳에는 ${hiddenGroups.join("·") || "따로 숨은 기운이 없"}${hiddenGroups.length ? "이 숨어 있다" : "다"}`, ["배우자 자리", "속마음 자리"]),
        c("spouse-moving", "배우자 자리가 움직이는 해", moving.length ? `앞으로 ${moving.join("·")}에 속마음·배우자 자리가 운과 맞물려 움직인다` : "신년부터 4년 안에 속마음·배우자 자리를 건드리는 운은 크지 않다", ["배우자 자리", "속마음 자리", "해"]),
      ];
    }
    case "people":
      return [
        c("ally-where", "내 편 기운의 자리", whereSentence(chart, "비겁"), ["내 편"]),
        c("noble", "귀인 신호", chart.sinsal.includes("천을귀인") ? "어려울 때 도와주는 귀인(천을귀인)이 계산되어 있다" : "천을귀인은 계산되지 않는다", chart.sinsal.includes("천을귀인") ? ["귀인"] : ["도움"]),
      ];
    case "health": {
      const cnt = chart.elementCount;
      const entries = Object.entries(cnt).sort((x, y) => y[1] - x[1]);
      const most = entries[0];
      const miss = chart.missingElements;
      return [
        c("excess", "가장 많은 기운", `여덟 글자에서 ${EL_WORD[most[0]] ?? most[0]} 기운이 ${most[1]}개로 가장 많다`, [EL_WORD[most[0]] ?? most[0]]),
        c("lack", "모자란 기운", miss.length ? `${miss.join("·")} 기운이 하나도 없다` : "다섯 기운이 모두 있고 가장 적은 쪽이 상대적으로 약하다", miss.length ? miss : ["기운"]),
      ];
    }
    case "myeongsik":
      return [
        c("master", "나를 뜻하는 글자", `내 중심 글자는 ${chart.dayMaster.stem}(${EL_WORD[chart.dayMaster.element] ?? chart.dayMaster.element})이고 ${chart.pillars.month.branch}월에 태어났다`, [EL_WORD[chart.dayMaster.element] ?? "중심"]),
        c("strength", "힘의 세기", `타고난 힘은 ${a.strength.verdict === "신강" ? "센" : "약한"} 편이다`, [a.strength.verdict === "신강" ? "센" : "약"]),
      ];
    default:
      return [];
  }
}

/** 프롬프트용: 이 장 전용 근거 카드 */
export function cardLinesForPrompt(chart: ChartFacts, chapters: ChapterId[]): string[] {
  const lines: string[] = [];
  for (const ch of chapters) {
    const cards = cardsOf(chart, ch);
    if (!cards.length) continue;
    lines.push("", `[이 장 전용 명식 근거 카드 — ${ch}. 이 장에서만 풀고, 다른 장의 카드를 다시 설명하지 않는다]`);
    for (const k of cards) lines.push(`- ${k.title}: ${k.fact}`);
    lines.push("- 각 카드는 '근거(이 사람의 자리·해) → 생활 속 해석(이 사람이 겪을 장면)' 순서로 한 문단씩 쓴다. 카드의 사실을 바꾸지 않는다.");
  }
  return lines;
}

export type CardFinding = { code: "장 전용 카드 미반영" | "다른 장 카드 재설명"; section: ChapterId; card: string; note: string };

/** 감사(기록용, 치명 아님): 본문이 자기 카드 낱말을 썼는가 / 다른 장 카드의 낱말·사실을 다시 설명했는가 */
export function auditCards(chart: ChartFacts, secs: Record<string, string>): CardFinding[] {
  const out: CardFinding[] = [];
  for (const [id, body] of Object.entries(secs)) {
    const cards = cardsOf(chart, id as ChapterId);
    for (const k of cards) {
      const hit = k.keywords.filter(Boolean).some((w) => body.includes(w));
      if (!hit) out.push({ code: "장 전용 카드 미반영", section: id as ChapterId, card: k.title, note: `낱말(${k.keywords.join("·")})이 본문에 없다` });
    }
    // 다른 장 카드의 사실 문장(자리 이름 + 그 기운 이름 쌍)을 다시 설명
    for (const other of ["money", "career", "love", "marriage", "people", "health"] as ChapterId[]) {
      if (other === id) continue;
      for (const k of cardsOf(chart, other)) {
        const specific = k.keywords.find((w) => w.length >= 3 && /기운|자리/.test(w));
        if (!specific) continue;
        const sentenceHit = body.split(/(?<=[.!?])\s+/).find((s) => s.includes(specific) && /겉|속에|숨어|들어온|앉아/.test(s));
        if (sentenceHit && !cardsOf(chart, id as ChapterId).some((m) => m.keywords.includes(specific))) out.push({ code: "다른 장 카드 재설명", section: id as ChapterId, card: k.title, note: sentenceHit.slice(0, 40) });
      }
    }
  }
  return out;
}
