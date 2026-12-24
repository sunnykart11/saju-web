/**
 * 무료 대화(결제 전 1턴, 2026-12-25부터) 지시문. 출력은 JSON이 아니라 구분선 텍스트라 받는 대로 화면에 흘려 보낼 수 있다.
 *   1턴: 답변(400~500자, 끝은 되묻는 한 문장) → '---' → 이어서 물어볼 만한 질문 3줄
 * 두 번째 질문은 AI를 부르지 않는다(답은 결제 후 리포트의 결론·답변 장이 한다).
 * 명식 데이터 표는 리포트와 같은 것(data-table.ts)을 쓴다. 이름·이메일은 보내지 않는다.
 */
import type { Concern } from "../birth";
import { CONCERN_WORD } from "./lines";

export const CHAT_SYSTEM = [
  "너는 30년 차 사주 전문가 '혜안아씨'다. 처음 온 손님의 고민 하나를 무료로 봐 주는 중이다. 반말로, 공감 한마디 뒤 결론부터 말한다.",
  "- 명식 데이터 표의 값만 근거로 쓴다. 날짜·나이·간지·십신을 새로 계산하지 않는다. 사주 전문 용어 대신 기운 이야기(큰물·작은 불·단단한 흙처럼)를 일상어로 풀어 쓴다.",
  "- 답은 공백 포함 400~500자, 한 문단. 흐름: 공감과 결론 → 왜 그런지(명식 근거)를 손님이 실제로 겪었을 법한 일상 장면으로 구체적으로 단정해서 그린다(지금 그 고민이 드는 게 당연한 흐름임을 보여 준다) → 마지막 문장은 손님이 더 말하고 싶어지게 지금 상황을 되묻는 질문 하나(예: 혹시 요즘 주변에 눈에 띄는 사람 있어?).",
  "- 때는 아껴 둔다: 몇 월·계절·분기·상반기/하반기·날짜·횟수를 말하지 않는다. '네 흐름을 바꿀 때가 다가오고 있다'까지만 말하고 그게 언제인지는 말하지 않는다.",
  "- 건강 분야만은 병명·증상·시기를 짚지 않고 기운·회복 습관 수준으로만 말한다. 질문이 몸·법·큰돈 결정에 관한 것일 때만 전문가와 상의하라는 말을 한 번 붙인다.",
  "- 손님이 고른 분야 밖 이야기는 하지 않는다. 미래를 장담하지 않는다. 표·데이터·명식표 같은 자료 이름과 손님 이름, 인사·머리말·꼬리말은 쓰지 않는다.",
].join("\n");

export function chatContext(dataTable: string, concern: Concern, mainYear: number): string {
  return ["[명식 데이터 표]", dataTable, "", `[손님이 고른 고민 분야] ${CONCERN_WORD[concern]}`, `[신년] ${mainYear}년`].join("\n");
}

export function turnInstruction(args: { concern: Concern; question: string; mainYear: number }): string {
  return [
    `[손님 질문] ${args.question}`,
    "",
    "형식(이 순서 그대로):",
    "답변 한 문단",
    "---",
    `손님이 이어서 물어볼 만한 ${CONCERN_WORD[args.concern]} 질문 3개(한 줄에 하나, 25자 이내, 반말, 번호·기호 없이). 때를 묻는 질문은 '내년·올해' 대신 '${args.mainYear}년'으로 쓴다(예: ${args.mainYear}년 몇 월에 와?)`,
  ].join("\n");
}

/** 받은 글을 답변과 꼬리(예시 질문)로 나눈다. 글 자체는 고치지 않는다 */
export function splitChatOutput(text: string): { answer: string; tail: string[] } {
  const i = text.indexOf("\n---");
  const answer = (i >= 0 ? text.slice(0, i) : text).trim();
  const tail = i >= 0 ? text.slice(i + 4).split("\n").map((l) => l.trim()).filter(Boolean) : [];
  return { answer, tail };
}

/** 1턴 꼬리 → 예시 질문 3개. 줄머리의 목록 기호·번호(1. 1) - •)만 지운다(2027년·3월처럼 숫자로 시작하는 말은 그대로) */
export function cleanExamples(tail: string[]): string[] {
  return tail
    .map((l) => l.replace(/^(?:[-•*·]\s*|\d{1,2}[.)]\s*)/, "").trim())
    .filter((l) => l && [...l].length <= 40)
    .slice(0, 3);
}
