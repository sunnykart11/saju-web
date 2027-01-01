/**
 * 무료 대화의 고정 문장(AI가 쓰지 않는 말). 부르는 이름은 여기서만 넣는다(AI에는 이름을 보내지 않는다).
 */
import { callName } from "@/config/intake-lines";
import type { Concern } from "../birth";

/** 분야 이름(문장 속) */
export const CONCERN_WORD: Record<Concern, string> = { 사랑: "연애", 일: "일", 돈: "돈", 방향: "앞으로의 방향", 건강: "건강", 가족: "가족" };

/** 질문 화면 첫 말 */
export function chatOpening(name: string, concern: Concern): string {
  return `${callName(name)} 특별히 첫 질문은 복비 없이 무료로 봐 줄게. ${CONCERN_WORD[concern]} 쪽에서 가장 고민되는 게 뭐야?`;
}

/** 이 기기에서 오늘 이미 무료 대화를 했을 때의 첫 말: 답은 하지 않고 질문만 받는다(2026-12-31 사용자 결정). 질문의 결론은 리포트 첫 장 맨 위에 나온다 */
export function chatAskOnly(name: string, concern: Concern): string {
  return `${callName(name)} 무료 상담은 하루에 한 번이라 오늘은 바로 답해 줄 수가 없어. 대신 ${CONCERN_WORD[concern]} 쪽에서 가장 궁금한 걸 적어 줘. 네 전체 풀이 맨 앞에서 답해 줄게.`;
}

/** 회원이 사주 목록에서 고른 사람의 첫 말: 무료 답 없이 리포트가 답할 질문만 받는다(2027-01-01 사용자 결정) */
export function chatMemberAsk(name: string, concern: Concern): string {
  return `${callName(name)} 사주는 잘 받아 뒀어. ${CONCERN_WORD[concern]} 쪽에서 가장 궁금한 걸 하나 적어 줘. 네 전체 풀이 맨 앞에서 답해 줄게.`;
}

export function chatOffTopic(concern: Concern): string {
  return `아까 고른 ${CONCERN_WORD[concern]} 얘기만 물어봐 줘. 다른 쪽까지 알고 싶으면 전체 리포트에서 다 풀어 줄게.`;
}

export const CHAT_CRISIS = "많이 힘들구나. 이건 사주보다 사람이 먼저야. 지금 바로 자살예방 상담전화 109(24시간)에 연락해 줘. 혼자 버티지 않아도 돼.";
/** 질문을 받아 둔 뒤의 끝말: 이 뒤에 무료 미리보기(결제 직전 화면)로 가는 버튼이 뜬다 */
const PREVIEW_NEXT = "그 전에 네 사주가 어떤 모양인지부터 보여 줄게. 여기까지는 무료야.";
/** 답을 주지 못했을 때(꺼짐·하루 비용 상한·AI 실패): 적은 질문은 리포트가 답한다(2026-12-31 사용자 결정, 전에는 질문이 사라졌다) */
export const CHAT_UNAVAILABLE = `지금 아씨가 잠깐 자리를 비웠어. 네 질문은 적어 뒀으니까 전체 풀이 맨 앞에서 답해 줄게. ${PREVIEW_NEXT}`;
/** 같은 IP의 요청이 많아 답을 주지 못했을 때 */
export const CHAT_LIMIT = `오늘은 무료 상담이 끝났어. 네 질문은 적어 뒀으니까 전체 풀이 맨 앞에서 답해 줄게. ${PREVIEW_NEXT}`;
export const CHAT_CTA = "응, 알려줘";
/** 두 번째 질문(질문만 받을 때는 첫 질문)을 받고 나서(AI 호출 없음, 2026-12-25) */
export const CHAT_HOLD = `오, 그 질문 잘 꺼냈어. 그 답은 네 전체 풀이에 바로 적어 줄게. ${PREVIEW_NEXT}`;
/** 버튼에 가격을 적지 않는다(2026-12-31: 가격이 적힌 버튼에서 82%가 나갔는데, 다음 화면은 결제가 아니라 무료 미리보기다) */
export const CHAT_PREVIEW_CTA = "내 풀이 먼저 보기 · 무료";

/** 대화 끝 표시(이 뒤는 화면에 보이지 않는다): 호출이 끝내 실패했을 때 */
export const CHAT_ERROR_MARK = "\n[[chat-error]]";
