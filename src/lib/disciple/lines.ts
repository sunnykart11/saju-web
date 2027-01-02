/** 제자 대화창의 고정 문장(AI가 쓰지 않는 말)과 받은 글을 말풍선으로 나누는 법. 화면과 서버가 같이 쓴다 */
import type { DiscipleId } from "@/config/disciples";
import { cleanExamples, splitChatOutput } from "../chat/prompt";

/** 답 끝 표시(이 뒤는 화면에 보이지 않는다). 답을 끝맺지 못해 복주머니를 돌려줬을 때 */
export const ASK_ERROR_MARK = "\n[[ask-error]]";
/** 상담 전화를 안내한 답이라 복주머니를 받지 않았을 때 */
export const ASK_FREE_MARK = "\n[[ask-free]]";
/** 가입하지 않은 손님의 둘째 질문부터: 여기까지가 앞부분이고 나머지는 결제하거나 가입한 뒤에 들려준다(disciple/guest.ts) */
export const ASK_MORE_MARK = "\n[[ask-more]]";

/** 답 한 줄이 말풍선 하나다. 줄 대신 ' / '로 이어 온 답도 거기서 나눈다(2026-12-31 이전에 저장된 답에 있다). 글 자체는 고치지 않는다 */
export const bubblesOf = (answer: string): string[] => answer.split(/(?:^|\s+)\/(?:\s+|$)|\n/).map((l) => l.trim()).filter(Boolean);

export type Answer = {
  bubbles: string[];
  /** 이어서 물을 말 */
  next: string[];
  failed: boolean;
  free: boolean;
  /** 앞부분을 다 들었고 나머지가 남아 있다 */
  more: boolean;
  /** 끝까지 받았는가. 아니면 연결이 중간에 끊긴 것이라 저장된 답을 다시 읽는다 */
  ended: boolean;
};

/** 지금까지 받은 글 → 말풍선. 끝 표시와 구분선은 조각만 들어온 동안에도 화면에 보이지 않게 자른다 */
export function readAnswer(raw: string): Answer {
  const failed = raw.includes(ASK_ERROR_MARK);
  const free = raw.includes(ASK_FREE_MARK);
  const more = raw.includes(ASK_MORE_MARK);
  const { answer, tail } = splitChatOutput(raw.replace(/\n(?:\[(?:\[[\s\S]*)?|-{1,2})$/, ""));
  return { bubbles: bubblesOf(answer), next: cleanExamples(tail), failed, free, more, ended: failed || free || more || raw.includes("\n---") };
}

/** 스스로를 해치려는 뜻이 비칠 때. 어느 제자든 자기 말투를 멈추고 같은 말을 한다 */
export const ASK_CRISIS = "많이 힘드셨겠어요. 이 이야기는 사주보다 사람과 먼저 나누셨으면 해요. 지금 바로 자살예방상담전화 109(24시간)에 전화해 주세요. 혼자 버티지 않으셔도 돼요.";

/** 무엇이 궁금한지 알 수 없을 때(복주머니를 쓰지 않는다) */
export const ASK_BLANK: Record<DiscipleId, string> = {
  hong: "뭐가 궁금한지를 말해야 봐 주든가 하지. 한 줄이라도 제대로 적어.",
  daon: "어떤 일이 궁금하신지 한 줄만 더 적어 주시겠어요?",
  baek: "무엇이 궁금한지 한 줄만 더 일러 주거라.",
};

/** 답을 들은 손님이 고맙다거나 알겠다고만 했을 때(복주머니를 쓰지 않는다) */
export const ASK_THANKS: Record<DiscipleId, string> = {
  hong: "됐어. 또 궁금한 거 생기면 와. 방금 말에는 복주머니 안 썼어.",
  daon: "저도 고마워요. 또 궁금한 일이 생기면 편하게 적어 주세요. 방금 말씀에는 복주머니를 쓰지 않았어요.",
  baek: "허허, 그리 말해 주니 고맙구나. 또 궁금한 것이 생기거든 언제든 묻거라. 방금 말에는 복주머니를 쓰지 않았느니라.",
};
