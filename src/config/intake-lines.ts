/**
 * 첫 화면 → 입력 단계(한 화면 한 액션)의 아씨 말풍선 문구. 고정 문장이고 AI를 쓰지 않는다(2026-12-20).
 * 고민 → 생년월일 → 시간 → 성별 → 호칭(+필수 동의) → 질문(선택) 순서.
 */
import type { Concern } from "@/lib/birth";

/** 첫 화면 질문 */
export const INTAKE_ASK = "요즘 가장 마음에 걸리는 게 뭐야?";
export const INTAKE_ASK_SUB = "하나만 골라. 네 사주로 바로 봐 줄게.";

/** 첫 화면 고민 버튼(보이는 순서) */
export const CONCERN_BUTTONS: { value: Concern; label: string }[] = [
  { value: "사랑", label: "연애·인연" },
  { value: "일", label: "일·직장" },
  { value: "돈", label: "돈" },
  { value: "방향", label: "앞으로의 방향" },
  { value: "건강", label: "건강" },
  { value: "가족", label: "가족" },
];

/** 고민을 고른 바로 다음(생년월일 화면) 첫 문장 */
export const CONCERN_ACK: Record<Concern, string> = {
  사랑: "연애 때문에 마음이 복잡하구나.",
  일: "일 때문에 고민이 많구나.",
  돈: "돈 문제가 마음에 걸리는구나.",
  방향: "앞으로 어디로 가야 할지 막막하구나.",
  건강: "몸이 예전 같지 않구나.",
  가족: "가족 일로 마음이 무겁구나.",
};

/** 질문 화면 예시 칩(고민별 3개) */
export const QUESTION_EXAMPLES: Record<Concern, string[]> = {
  사랑: ["지금 만나는 사람이랑 잘될까?", "새로운 인연은 언제 와?", "헤어진 사람이 다시 연락 올까?"],
  일: ["지금 회사 계속 다녀도 될까?", "이직하기 좋은 때는 언제야?", "내 사업을 해도 될까?"],
  돈: ["올해는 돈이 모일까?", "큰돈 쓰기 좋은 때는 언제야?", "빚을 언제쯤 정리할 수 있을까?"],
  방향: ["나한테 맞는 일은 뭐야?", "지금 하는 걸 계속해도 될까?", "새로 시작하기 좋은 때는 언제야?"],
  건강: ["요즘 왜 이렇게 지칠까?", "어떤 걸 조심해야 할까?", "쉬어 가기 좋은 때는 언제야?"],
  가족: ["부모님과 사이가 나아질까?", "가족 일은 언제쯤 풀릴까?", "아이 일로 걱정이야. 어떻게 해야 할까?"],
};

/** 단계별 말풍선 */
export function intakeLine(step: "birth" | "time" | "gender" | "name" | "question", ctx: { concern: Concern; name?: string }): string {
  switch (step) {
    case "birth":
      return `${CONCERN_ACK[ctx.concern]} 네 사주부터 볼게. 언제 태어났어?`;
    case "time":
      return "몇 시쯤 태어났어? 몰라도 괜찮아.";
    case "gender":
      return "남자야, 여자야?";
    case "name":
      return "마지막으로, 뭐라고 불러 줄까?";
    case "question":
      return `${callName(ctx.name ?? "")} 하나만 물어봐도 돼. 리포트에서 따로 답해 줄게.`;
  }
}

/** 부르는 말: 한글로 끝나면 받침에 따라 '아/야'(희수야, 민준아), 그 밖은 쉼표(Kim,) */
export function callName(name: string): string {
  const n = name.trim();
  if (!n) return "";
  const code = n.charCodeAt(n.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${n},`;
  return `${n}${code % 28 ? "아" : "야"},`;
}
