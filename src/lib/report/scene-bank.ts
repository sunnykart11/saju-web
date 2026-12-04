/**
 * 장면 은행(2026-12-04, 사람 판정 "이 분량에 새로 알게 되는 게 적다"): 모든 고객에게 같은 장면("약속 시간에 늦는 사람")을 쓰던 것을
 * 명식 특징(힘의 세기·내 편 수·돈 감각·표현력·책임·일간 오행·신살)에 맞는 장면으로 배정한다.
 * - 장면은 장마다 주인이 있고(같은 리포트 안에서 같은 장면은 한 번만), 그 사람의 특징 태그와 겹치는 장면부터 고른다.
 * - 같은 점수면 이 사람의 명식(일주·출생 연도·성별)으로 정한 순서로 고른다(고객마다 다르게, 같은 고객은 항상 같게).
 * 순수 함수(AI 호출 없음).
 */
import type { ChapterId } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { coreTraitsOf } from "./core-traits";

/** only: 이 혼인 상태의 고객에게만(married 기혼 · single 미혼 · open 이혼·사별·선택 안 함). 없으면 모두 */
export type Scene = { id: string; chapter: ChapterId; text: string; tags: string[]; only?: "married" | "single" | "open" };

const S = (id: string, chapter: ChapterId, text: string, ...tags: string[]): Scene => {
  const only = tags.find((t) => t.startsWith("only:"))?.slice(5) as Scene["only"];
  return { id, chapter, text, tags: tags.filter((t) => !t.startsWith("only:")), only };
};

/** 태그: power:strong|weak · ally:none|few|many · money/expr/duty:strong|weak · el:wood|fire|earth|metal|water · sin:도화|역마|화개|천을귀인 */
export const SCENE_BANK: Scene[] = [
  // 사주명식풀이(성향이 드러나는 순간)
  S("my-late", "myeongsik", "약속 시간에 늦는 사람을 보는 순간", "duty:strong", "el:metal"),
  S("my-desk", "myeongsik", "정리 안 된 책상을 보는 순간", "duty:strong", "power:strong"),
  S("my-alone", "myeongsik", "혼자 결정하고 나서 괜히 마음이 쓰이는 순간", "ally:none", "power:weak"),
  S("my-crowd", "myeongsik", "모임에서 분위기를 먼저 읽고 말을 고르는 순간", "expr:strong", "el:fire"),
  S("my-plan", "myeongsik", "계획이 틀어졌을 때 바로 다음 수를 찾는 순간", "power:strong", "el:wood"),
  S("my-quiet", "myeongsik", "아무 말 없이 한참 생각하다 한마디로 결론을 내는 순간", "expr:weak", "el:water"),
  S("my-travel", "myeongsik", "낯선 길에 접어들면 오히려 눈이 밝아지는 순간", "sin:역마", "el:wood"),
  S("my-room", "myeongsik", "혼자 있는 방에서 생각이 끝없이 깊어지는 순간", "sin:화개", "el:water"),
  S("my-eye", "myeongsik", "처음 만난 사람이 자꾸 내 쪽을 돌아보는 순간", "sin:도화", "el:fire"),
  S("my-help", "myeongsik", "막힌 일이 의외의 사람 한마디로 풀리는 순간", "sin:천을귀인", "power:weak"),
  // 재물
  S("mo-night", "money", "영수증·가계부를 정리하는 밤", "money:strong", "duty:strong"),
  S("mo-bargain", "money", "가격·조건을 흥정하는 자리", "money:strong", "expr:strong"),
  S("mo-lend", "money", "빌려 달라는 부탁을 받고 망설이는 순간", "ally:many", "money:weak"),
  S("mo-sale", "money", "할인 문구에 손이 먼저 가는 순간", "money:weak", "el:fire"),
  S("mo-save", "money", "통장에 남은 숫자를 한 번 더 확인하는 순간", "money:weak", "duty:strong"),
  S("mo-skill", "money", "내 솜씨가 값으로 매겨지는 순간", "expr:strong", "money:weak"),
  // 직업
  S("ca-meet", "career", "회의에서 말이 막히는 순간", "expr:weak", "power:weak"),
  S("ca-due", "career", "마감 앞의 보고서", "duty:strong", "el:earth"),
  S("ca-lead", "career", "맡은 자리를 정리해서 앞에 나서야 하는 순간", "power:strong", "duty:strong"),
  S("ca-idea", "career", "아이디어가 떠올라 바로 말하고 싶어지는 순간", "expr:strong", "el:fire"),
  S("ca-team", "career", "팀이 갈라질 때 중간에서 말을 고르는 순간", "ally:many", "el:earth"),
  S("ca-solo", "career", "혼자 맡은 일을 끝까지 밀고 가는 순간", "ally:none", "power:strong"),
  // 연애
  S("lo-reply", "love", "답장을 기다리는 시간", "el:water", "expr:weak"),
  S("lo-date", "love", "데이트 약속을 잡는 장면", "sin:도화", "expr:strong", "only:single"),
  S("lo-slow", "love", "마음이 가는데 한 걸음이 늦어지는 순간", "expr:weak", "power:weak", "only:single"),
  S("lo-lead", "love", "먼저 연락을 해도 될지 따져 보는 순간", "power:strong", "duty:strong", "only:single"),
  S("lo-old", "love", "오래된 사이가 어느 날 낯설게 느껴지는 순간", "el:earth", "ally:many"),
  S("lo-talk", "love", "함께 저녁을 먹으면서도 각자 휴대폰을 보게 되는 순간", "el:metal", "expr:weak", "only:married"),
  S("lo-word", "love", "건넨 한마디에 괜히 마음이 상하는 순간", "el:water", "power:weak", "only:married"),
  S("lo-warm", "love", "말없이 곁에 앉아 있어도 편한 순간", "el:earth", "ally:few", "only:married"),
  S("lo-easy", "love", "오래 알고 지낸 사람과의 대화가 편하게 느껴지는 순간", "el:earth", "expr:weak", "only:open"),
  S("lo-greet", "love", "안부를 먼저 건넬지 잠깐 망설이는 순간", "power:strong", "ally:none", "only:open"),
  S("lo-pace", "love", "마음의 속도를 내 식대로 맞추고 싶은 순간", "power:strong", "el:water", "only:open"),
  // 결혼·가정
  S("ma-talk", "marriage", "살림 기준을 정하는 대화", "money:strong", "duty:strong"),
  S("ma-family", "marriage", "가족이 한자리에 모이는 날", "ally:many", "el:earth"),
  S("ma-space", "marriage", "각자의 시간을 지키고 싶어지는 순간", "ally:none", "power:strong"),
  S("ma-small", "marriage", "작은 서운함이 하룻밤을 넘기는 순간", "expr:weak", "el:water"),
  // 건강
  S("he-snack", "health", "늦은 밤 야식", "el:water", "money:weak"),
  S("he-morning", "health", "아침에 몸이 무거운 순간", "power:weak", "el:earth"),
  S("he-run", "health", "일이 몰리면 점심을 건너뛰는 순간", "duty:strong", "el:fire"),
  S("he-walk", "health", "걷고 나면 생각이 정리되는 순간", "el:wood", "sin:역마"),
  S("he-sleep", "health", "자리에 누워도 머리가 쉬지 않는 순간", "el:metal", "sin:화개"),
  // 사람 관계
  S("pe-chat", "people", "단체방에서 말없이 있는 순간", "expr:weak", "ally:few"),
  S("pe-ask", "people", "부탁하기 전에 망설이는 순간", "power:strong", "ally:none"),
  S("pe-intro", "people", "처음 만난 자리에서 첫인상을 정리하는 순간", "sin:천을귀인", "el:metal"),
  S("pe-host", "people", "모임을 챙기느라 정작 내 얘기는 못 하는 순간", "ally:many", "duty:strong"),
  S("pe-old", "people", "오랜 친구에게 먼저 안부를 묻기 쉽지 않은 순간", "el:earth", "expr:weak"),
];

const hash = (s: string): number => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 17);

const EL_KEY: Record<string, string> = { wood: "wood", fire: "fire", earth: "earth", metal: "metal", water: "water", 목: "wood", 화: "fire", 토: "earth", 금: "metal", 수: "water" };

/** 이 사람의 명식 특징 태그 */
export function featureTagsOf(chart: ChartFacts): Set<string> {
  const t = coreTraitsOf(chart);
  const tags = new Set<string>();
  tags.add(`power:${t.power.verdict === "신강" ? "strong" : "weak"}`);
  tags.add(`ally:${t.allies.count === 0 ? "none" : t.allies.count === 1 ? "few" : "many"}`);
  for (const [k, lv] of [["money", t.money.level], ["expr", t.expression.level], ["duty", t.duty.level]] as const) {
    if (lv === "강함") tags.add(`${k}:strong`);
    else if (lv === "없음" || lv === "약함") tags.add(`${k}:weak`);
  }
  const el = EL_KEY[chart.dayMaster.element];
  if (el) tags.add(`el:${el}`);
  for (const s of chart.sinsal) tags.add(`sin:${s}`);
  return tags;
}

/** 이 장에서 이 사람이 쓸 장면(특징 태그가 많이 겹치는 순, 같으면 이 사람의 명식으로 정한 순서) */
export function scenesOf(chart: ChartFacts, chapter: ChapterId, n = 2): string[] {
  const tags = featureTagsOf(chart);
  const seed = `${chart.ilju}|${chart.birthYear}|${chart.gender}`;
  const rel = chart.maritalStatus === "married" ? "married" : chart.maritalStatus === "single" ? "single" : "open";
  return SCENE_BANK.filter((s) => s.chapter === chapter && (!s.only || s.only === rel))
    .map((s) => ({ s, score: s.tags.filter((t) => tags.has(t)).length, tie: hash(`${seed}|${s.id}`) }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie)
    .slice(0, n)
    .map((x) => x.s.text);
}

export const SCENE_CHAPTERS: ChapterId[] = ["myeongsik", "money", "career", "love", "marriage", "health", "people"];
