/**
 * 무료 대화의 고정 문장(AI가 쓰지 않는 말). 부르는 이름은 여기서만 넣는다(AI에는 이름을 보내지 않는다).
 */
import { callName } from "@/config/intake-lines";
import type { Concern } from "../birth";

/** 분야 이름(문장 속) */
export const CONCERN_WORD: Record<Concern, string> = { 사랑: "연애", 일: "일", 돈: "돈", 방향: "앞으로의 방향", 건강: "건강", 가족: "가족" };

/** 받침 있으면 '은/이', 없으면 '는/가' */
function josa(word: string, withBatchim: string, without: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return without;
  return code % 28 ? withBatchim : without;
}

/** 질문 화면 첫 말 */
export function chatOpening(name: string, concern: Concern): string {
  return `${callName(name)} 특별히 첫 질문은 복비 없이 무료로 봐 줄게. ${CONCERN_WORD[concern]} 쪽에서 가장 고민되는 게 뭐야?`;
}

/** 첫 답 뒤 선심 쓰는 말 + 고민별 제안 */
const OFFER: Record<Concern, string> = {
  사랑: "운명의 상대를 만날 시기나 장소를 알려줄까? 아니면 네 매력을 키우는 방법을 알려줄까?",
  일: "일이 확 풀리는 때를 알려줄까? 아니면 너한테 딱 맞는 일하는 방식을 알려줄까?",
  돈: "돈이 들어오는 때를 알려줄까? 아니면 너한테 맞는 돈 모으는 방법을 알려줄까?",
  방향: "새로 시작하기 좋은 때를 알려줄까? 아니면 네가 제일 빛나는 길을 알려줄까?",
  건강: "몸이 약해지기 쉬운 때를 알려줄까? 아니면 너한테 맞는 회복 방법을 알려줄까?",
  가족: "가족 일이 풀리는 때를 알려줄까? 아니면 사이가 좋아지는 방법을 알려줄까?",
};
export function chatOffer(name: string, concern: Concern): string {
  const n = name.trim();
  return `아니 그런데 원래는 여기까지 하려고 했는데, ${n ? `${n} ` : "네 "}사주가 굉장히 흥미롭네? 이어서 좀 더 알려줄게. ${OFFER[concern]}`;
}

/** 두 번째 답 끝 궁금증(분야 두 개는 AI가 표에서 고른 것, 문장은 고정) */
export function chatTeaser(name: string, mainYear: number, areas: string[]): string {
  const n = name.trim();
  const who = n ? `${n}${josa(n, "은", "는")}` : "너는";
  const [a, b] = areas;
  return `그런데 ${who} ${mainYear}년에 ${a}${b ? `·${b}` : ""} 쪽으로 큰 변화가 들어오는데? 그쪽도 알려줄까?`;
}

export function chatOffTopic(concern: Concern): string {
  return `아까 고른 ${CONCERN_WORD[concern]} 얘기만 물어봐 줘. 다른 쪽까지 알고 싶으면 전체 리포트에서 다 풀어 줄게.`;
}

export const CHAT_CRISIS = "많이 힘들구나. 이건 사주보다 사람이 먼저야. 지금 바로 자살예방 상담전화 109(24시간)에 연락해 줘. 혼자 버티지 않아도 돼.";
export const CHAT_UNAVAILABLE = "지금 아씨가 잠깐 자리를 비웠어. 대신 네 전체 풀이를 바로 보여 줄게.";
export const CHAT_LIMIT = "오늘 무료 상담은 여기까지야. 이어지는 이야기는 전체 풀이에서 다 보여 줄게.";
/** 이 기기에서 오늘 이미 무료 대화를 했을 때 */
export const CHAT_DEVICE_USED = "오늘 무료 상담은 이미 한 번 했어. 이어지는 이야기는 전체 풀이에서 다 보여 줄게.";
export const CHAT_CTA = "응, 알려줘";

/** 두 번째 답 뒤 분야 후보(고른 분야는 뺀다) */
export const TEASER_AREAS = ["연애", "일", "돈", "건강", "가족", "이동·변화"] as const;
export function teaserCandidates(concern: Concern): string[] {
  return TEASER_AREAS.filter((a) => a !== CONCERN_WORD[concern]);
}

/** 대화 끝 표시(이 뒤는 화면에 보이지 않는다): 호출이 끝내 실패했을 때 */
export const CHAT_ERROR_MARK = "\n[[chat-error]]";
