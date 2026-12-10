/**
 * 결제 후 리포트 대기 화면의 혜안아씨 문구(결제 전 첫마디와 다른 글). AI 0회, 엔진이 계산한 사실(원국 신살·오행 개수)과
 * 입력한 질문·고민 분야만 고정 문장에 끼운다. 화면은 이 문장들을 한 어절씩 보여 준다.
 *  1. 질문(없으면 고민 분야)을 중점적으로 보고 있다는 말
 *  2. 원국 신살 최대 3개(아래 순서) — 신살이 하나도 없으면 가장 많은 오행 한 줄
 *  3. 신년 운세로 넘어가는 말
 */
import { analysisOf } from "./analysis";
import type { SinsalName } from "./analysis/types";
import type { ChartFacts } from "./compute";

/** 보여 줄 순서와 신살마다 붙는 고정 문장(사람이 검토한 문장) */
export const WAITING_SINSAL: { name: SinsalName; line: string }[] = [
  { name: "도화", line: "평소에 어딜 가나 눈에 띈다는 말을 들었을 거야." },
  { name: "홍염", line: "화려하진 않아도 자꾸 생각난다는 말을 듣는 편이지." },
  { name: "역마", line: "한곳에 오래 있으면 답답해지고, 어디론가 떠나고 싶을 때가 많았을 거야." },
  { name: "화개", line: "사람들 속에 있다가도 혼자만의 시간이 꼭 필요했을 거야." },
  { name: "천을귀인", line: "막힐 때마다 신기하게 도와주는 사람이 나타났을 거야." },
  { name: "문창귀인", line: "배우고 정리하는 일에서 칭찬을 자주 들었을 거야." },
  { name: "귀문관살", line: "'어쩐지 이상하다' 싶은 촉이 잘 맞았을 거야." },
  { name: "양인", line: "한번 마음먹으면 남들보다 훨씬 세게 밀어붙이는 편이지." },
  { name: "괴강", line: "모임에서 자연스럽게 앞에 서서 정리하는 역할을 맡곤 했을 거야." },
];

/** 결제 전 다리 문장과 같은 고민 분야 표현 */
const CONCERN_PHRASE: Record<string, string> = { 돈: "돈 문제", 사랑: "사랑", 일: "일", 가족: "가족 일", 방향: "앞으로의 방향", 건강: "몸 컨디션" };

type ElementKey = "wood" | "fire" | "earth" | "metal" | "water";
/** 동률이면 목·화·토·금·수 순서로 앞의 것 */
const ELEMENT_ORDER: ElementKey[] = ["wood", "fire", "earth", "metal", "water"];
const ELEMENT_NAME: Record<ElementKey, string> = { wood: "나무(목)", fire: "불(화)", earth: "흙(토)", metal: "쇠(금)", water: "물(수)" };
const ELEMENT_LINE: Record<ElementKey, string> = {
  wood: "밀고 나가는 힘이 좋은 대신 고집이 세다는 말을 들었을 거야.",
  fire: "표현이 시원한 대신 마음이 급해질 때가 있었을 거야.",
  earth: "믿음직하다는 말을 듣는 대신 변화엔 느린 편이었을 거야.",
  metal: "결단이 빠른 대신 말이 날카롭다는 말을 들었을 거야.",
  water: "생각이 깊은 대신 결정이 늦어질 때가 있었을 거야.",
};

/** 받침이 있으면 '이', 없으면 '가' */
function subjectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? "이" : "가";
}

const LINKS = ["그런데 너의 사주에", "그리고", "게다가"];

type WaitingChart = Pick<ChartFacts, "question" | "concern" | "yearRoles" | "elementCount"> & Parameters<typeof analysisOf>[0];

export function buildWaitingMessage(chart: WaitingChart, sinsalNames?: readonly string[]): string[] {
  const q = chart.question?.trim();
  const out: string[] = [
    q ? `너의 "${q}", 이걸 중점적으로 꼼꼼하게 분석 중이야.` : `네가 신경 쓰는 ${CONCERN_PHRASE[chart.concern] ?? "앞으로의 방향"} 이야기를 중점적으로 꼼꼼하게 분석 중이야.`,
    "조금만 기다려 줘.",
  ];
  const owned = new Set(sinsalNames ?? analysisOf(chart).sinsal.map((s) => s.name));
  const picks = WAITING_SINSAL.filter((s) => owned.has(s.name)).slice(0, 3);
  if (picks.length) {
    picks.forEach((s, i) => out.push(i === 0 ? `${LINKS[0]} ${s.name}${subjectParticle(s.name)} 있네? ${s.line}` : `${LINKS[i]} ${s.name}도 있어서 ${s.line}`));
  } else {
    let strong: ElementKey = ELEMENT_ORDER[0];
    for (const k of ELEMENT_ORDER) if ((chart.elementCount[k] ?? 0) > (chart.elementCount[strong] ?? 0)) strong = k;
    out.push(`그런데 너의 사주엔 ${ELEMENT_NAME[strong]} 기운이 가장 많네? ${ELEMENT_LINE[strong]}`);
  }
  out.push(`이제 너의 ${chart.yearRoles.main}년 신년 운세를 디테일하게 들여다볼까?`);
  return out;
}
