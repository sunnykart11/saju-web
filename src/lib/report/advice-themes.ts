/**
 * 장 사이 조언 반복 방지. 장마다 '아씨의 한마디'의 주제를 코드가 미리 배정한다.
 * 같은 주제는 리포트 전체에서 최대 2개 장. 순수 함수(AI 호출 없음).
 */
import type { ChapterId } from "../saju/analysis";

export type ThemeId = "help" | "feel" | "rest" | "criteria" | "record" | "delay" | "show" | "meet" | "body" | "distance" | "share" | "talk" | "frame";

export const THEME_MAX_CHAPTERS = 2;
/** 참고/치명 기준: 조언 주제 키워드가 나온 장 수 */
export const THEME_NOTE_AT = 3; // (치명 기준이 3이라 참고는 사실상 쓰이지 않는다)
export const THEME_FATAL_AT = 3;

type Theme = { label: string; re: RegExp };

export const THEMES: Record<ThemeId, Theme> = {
  help: { label: "도움 청하기", re: /도움을?\s*(청|구)|도움\s*요청|도와\s*달라|도와줄\s*사람/ },
  feel: { label: "서운함을 바로 말하기", re: /서운(한|함|하다)[^.\n]{0,24}(말|꺼내)|(말로|한\s*문장)[^.\n]{0,16}서운/ },
  rest: { label: "쉬는 날·쉬는 간격을 먼저 정하기", re: /쉬는\s*(날|간격|시간)[^.\n]{0,16}(정|먼저)|(먼저|미리)[^.\n]{0,10}(쉬어|쉬는)|하루를\s*비워/ },
  criteria: { label: "금액·돈 기준 미리 정하기", re: /(금액|돈|지출|가격|기대)[^.\n]{0,14}기준[^.\n]{0,10}(정|세|맞)|기준(부터|을)\s*(먼저\s*)?(정|세)/ },
  record: { label: "메모·기록으로 남기기", re: /메모|기록(으로|해|을|하)|숫자나\s*사례|글로\s*(한\s*번\s*)?써|메시지로\s*한\s*번\s*더/ },
  delay: { label: "결정·서명을 하루 미루기", re: /하루를?\s*묵|서명\s*전|결정[^.\n]{0,8}미루|미루고\s*(싶|버티)|미뤄/ },
  show: { label: "재주·결과물 밖에 내놓기", re: /내놓|결과물|포트폴리오|밖에\s*꺼내|보여\s*주/ },
  meet: { label: "사람 만나는 자리 만들기", re: /만나는\s*자리|소개\s*자리|모임[^.\n]{0,8}(열어|나가|참여)/ },
  body: { label: "잠·걷기 같은 몸 습관", re: /잠드는\s*시간|걷는\s*시간|산책|수면\s*시간|하루\s*10분/ },
  distance: { label: "거리·혼자 있는 시간 말하기", re: /거리\s*조절|혼자\s*있는\s*시간/ },
  share: { label: "책임·부담을 나누기", re: /(책임|부담|짐)[^.\n]{0,12}(나눠|나누|분담)|혼자\s*(다\s*)?(지지|안지|떠안)/ },
  talk: { label: "대화 시간·방식 정해 두기", re: /대화\s*(시간|방식)|이야기\s*(하는\s*)?시간|하루\s*한\s*번\s*(대화|이야기)/ },
  frame: { label: "흔들리지 않을 틀 하나 만들기", re: /틀\s*(하나|을)\s*(만들|잡|세)|뼈대를?\s*(만들|세)/ },
};

/** 주제 이름을 줄여 쓴 말(본문·소제목에 그대로 쓰면 감사 치명) */
export const THEME_ALIASES: Partial<Record<ThemeId, string[]>> = {
  help: ["도움 청하기"],
  feel: ["서운함 바로 말하기", "서운함 말하기"],
  rest: ["쉬는 날 먼저 정하기", "쉬는 간격 정하기"],
  distance: ["거리·혼자 있는 시간 말하기", "거리 조절 말하기", "혼자 있는 시간 말하기"],
  criteria: ["금액 기준 정하기", "돈 기준 정하기"],
  record: ["메모로 남기기", "기록으로 남기기"],
  delay: ["결정 미루기", "서명 하루 미루기"],
  show: ["결과물 내놓기", "재주 내놓기"],
  meet: ["만나는 자리 만들기"],
  talk: ["대화 시간 정하기"],
  share: ["부담 나누기", "책임 나누기"],
};

/** '말 꺼내기' 조언 계열(서운함 말하기·도움 청하기·대화 시간 정하기·거리 말하기): 계열 전체로 최대 3개 장에만 배정한다 */
export const SPEAK_FAMILY: readonly ThemeId[] = ["feel", "help", "talk", "distance"];
export const SPEAK_FAMILY_MAX_CHAPTERS = 3;

/** 후보가 모자란 장을 채우는 말 꺼내기 계열이 아닌 주제 */
const FALLBACK: ThemeId[] = ["record", "criteria", "frame", "show", "delay", "body", "share"];

/** 장별 후보 주제(앞에서부터 남은 자리가 있는 것을 2개 고른다) */
const CANDIDATES: Partial<Record<ChapterId, ThemeId[]>> = {
  myeongsik: ["share", "feel", "help"],
  daewoon: ["frame", "share", "record"],
  threeYears: ["delay", "record", "criteria"],
  money: ["criteria", "record", "show"],
  career: ["show", "help", "record"],
  love: ["feel", "meet", "talk"],
  marriage: ["talk", "distance", "criteria"],
  health: ["rest", "body"],
  people: ["help", "distance", "meet"],
};

// 질문 장(answer)의 조언은 질문 주제에서만 나오므로 주제 배정에서 뺀다
const ORDER: ChapterId[] = ["myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people"];

/** 조언 주제를 다루는 장 */
export const ADVICE_CHAPTERS: ReadonlySet<ChapterId> = new Set(ORDER);

let cache: Partial<Record<ChapterId, ThemeId[]>> | null = null;

/** 장별 배정 주제(2개). 같은 주제는 전체에서 최대 2개 장 */
export function adviceThemePlan(): Partial<Record<ChapterId, ThemeId[]>> {
  if (cache) return cache;
  const used: Partial<Record<ThemeId, number>> = {};
  const speakChapters = new Set<ChapterId>();
  const out: Partial<Record<ChapterId, ThemeId[]>> = {};
  for (const ch of ORDER) {
    const picks: ThemeId[] = [];
    const tryPick = (t: ThemeId): void => {
      if (picks.length >= 2 || picks.includes(t)) return;
      if ((used[t] ?? 0) >= THEME_MAX_CHAPTERS) return;
      // 말 꺼내기 계열은 계열 전체로 3개 장까지만(이미 이 계열을 가진 장은 그 장 안에서 더 가져도 장 수는 늘지 않는다)
      if (SPEAK_FAMILY.includes(t) && !speakChapters.has(ch) && speakChapters.size >= SPEAK_FAMILY_MAX_CHAPTERS) return;
      picks.push(t);
      used[t] = (used[t] ?? 0) + 1;
      if (SPEAK_FAMILY.includes(t)) speakChapters.add(ch);
    };
    for (const t of CANDIDATES[ch] ?? []) tryPick(t);
    for (const t of FALLBACK) tryPick(t);
    out[ch] = picks;
  }
  cache = out;
  return out;
}

/** 프롬프트용 조언 주제 배정 줄 */
export function adviceBlockForPrompt(chapters: ChapterId[]): string[] {
  const plan = adviceThemePlan();
  const lines: string[] = [];
  for (const ch of chapters) {
    const mine = plan[ch];
    if (!mine?.length) continue;
    const others = (Object.keys(THEMES) as ThemeId[]).filter((t) => !mine.includes(t)).map((t) => THEMES[t].label);
    lines.push(
      "",
      `[조언 주제 배정 — ${ch}]`,
      `- 행동 조언은 '아씨의 한마디'에만 쓰고(소제목 본문에는 할 일 목록을 쓰지 않는다) 이 두 주제로만 쓴다: ${mine.map((t) => THEMES[t].label).join(" / ")}`,
      `- 다른 장이 맡은 주제는 이 장의 조언으로 쓰지 않는다: ${others.join(" · ")}`,
      "- 주제 이름(위 목록의 말)을 소제목·문장에 그대로 쓰지 않는다. 이 사람의 생활 장면으로 풀어 쓴다.",
    );
  }
  return lines;
}

/** 감사: 장×주제 표. 조언 부분(✅ 줄)만 본다 — 옛 '지금 할 일' 소제목이 있으면 그 본문도 본다 */
export function adviceTextOf(md: string): string {
  const out: string[] = [];
  let on = false;
  for (const l of md.split("\n")) {
    if (/^\s*#{2,3}\s/.test(l)) on = /(지금\s*할\s*일|오늘부터|할\s*일)/.test(l);
    else if (/^\s*📜/.test(l)) continue;
    else if (/^\s*✅/.test(l) || (on && l.trim())) out.push(l);
  }
  return out.join("\n");
}

export function themesIn(text: string): ThemeId[] {
  return (Object.keys(THEMES) as ThemeId[]).filter((t) => THEMES[t].re.test(text));
}

export function adviceThemeCounts(secs: Record<string, string>): Record<string, string[]> {
  const byTheme: Record<string, string[]> = {};
  for (const [ch, md] of Object.entries(secs)) {
    if (!md?.trim() || !ADVICE_CHAPTERS.has(ch as ChapterId)) continue;
    for (const t of themesIn(adviceTextOf(md))) (byTheme[t] ??= []).push(ch);
  }
  return byTheme;
}

/**
 * 핵심 조언 5개의 주 설명 장(조언마다 1개). 다른 장은 그 조언이 자기 분야에 어떤 결과로 나타나는지 한두 문장으로 잇기만 한다.
 * 판정은 키워드 횟수가 아니라 '같은 조언을 다시 설명하는 문단'(한 문단에서 그 조언 문장이 2개 이상)인지 본다.
 */
export const CORE_ADVICE: { id: string; label: string; owner: ChapterId; re: RegExp }[] = [
  { id: "show", label: "재주를 밖으로 내놓기", owner: "career", re: /재주[^.\n]{0,14}(밖|내놓|드러)|결과물[^.\n]{0,10}(내놓|보여)|포트폴리오|밖에\s*꺼내/ },
  { id: "share", label: "혼자 짊어지지 않기", owner: "myeongsik", re: /혼자\s*(다\s*)?(짊어|지지|안지|떠안|끌어안)|(책임|부담|짐)[^.\n]{0,12}(나눠|나누|분담)/ },
  { id: "distance", label: "혼자 있는 시간 지키기", owner: "people", re: /혼자\s*있는\s*시간|거리\s*조절|혼자만의\s*시간/ },
  { id: "frame", label: "확장 말고 기반 다지기", owner: "daewoon", re: /확장[^.\n]{0,14}(말고|보다|대신)|기반[^.\n]{0,10}(다지|먼저|단단)|틀\s*(하나|을)\s*(만들|잡|세)/ },
  { id: "feel", label: "서운함은 바로 말하기", owner: "love", re: /서운(한|함|하다)[^.\n]{0,24}(말|꺼내)|(말로|한\s*문장)[^.\n]{0,16}서운/ },
];

/** 프롬프트용: 이 장이 주인인 핵심 조언은 풀어 쓰고, 나머지는 결과만 잇는다 */
export function coreAdviceBlockForPrompt(chapters: ChapterId[]): string[] {
  const lines: string[] = [];
  for (const ch of chapters) {
    if (!ADVICE_CHAPTERS.has(ch)) continue;
    const mine = CORE_ADVICE.filter((a) => a.owner === ch).map((a) => a.label);
    const others = CORE_ADVICE.filter((a) => a.owner !== ch).map((a) => a.label);
    lines.push("", `[핵심 조언 주인 — ${ch}]`);
    if (mine.length) lines.push(`- 이 장이 길게 풀어 설명하는 핵심 조언: ${mine.join(" / ")}`);
    lines.push(`- 다음 조언은 다른 장이 설명한다. 이 장에서는 설명을 되풀이하지 말고, 이 분야에 어떤 결과로 나타나는지 한두 문장으로 잇기만 한다: ${others.join(" · ")}`);
    lines.push("- 조언 이름은 소제목·문장에 그대로 쓰지 않는다.");
  }
  return lines;
}

export type ReExplain = { chapter: string; advice: string; paragraph: string };

/** 감사: 주인이 아닌 장에서 같은 핵심 조언을 문단 단위로 다시 설명한 곳(한 문단에 그 조언 문장이 2개 이상) */
export function findCoreAdviceReExplains(secs: Record<string, string>): ReExplain[] {
  const out: ReExplain[] = [];
  for (const [ch, md] of Object.entries(secs)) {
    if (!md?.trim() || !ADVICE_CHAPTERS.has(ch as ChapterId)) continue;
    const paras = md.split(/\n{2,}/).map((p) => p.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n")).filter((p) => p.trim());
    for (const a of CORE_ADVICE) {
      if (a.owner === ch) continue;
      for (const p of paras) {
        const hits = p.split(/(?<=[.!?。])\s+/).filter((x) => a.re.test(x)).length;
        if (hits >= 2) out.push({ chapter: ch, advice: a.label, paragraph: p.trim().slice(0, 80) });
      }
    }
  }
  return out;
}
