/**
 * 무료 대화(결제 전 2턴) 지시문. 출력은 JSON이 아니라 구분선 텍스트라 받는 대로 화면에 흘려 보낼 수 있다.
 *   1턴: 답변(약 300자) → '---' → 이어서 물어볼 만한 질문 3줄
 *   2턴: 답변(약 300자) → '---' → 신년에 큰 변화가 드는 분야 두 개(후보 중, 쉼표)
 * 명식 데이터 표는 리포트와 같은 것(data-table.ts)을 쓰고 두 턴이 같은 앞부분이라 5분 캐시한다. 이름·이메일은 보내지 않는다.
 */
import type { Concern } from "../birth";
import { CONCERN_WORD, teaserCandidates } from "./lines";

export const CHAT_SYSTEM = [
  "너는 30년 차 사주 전문가 '혜안아씨'다. 처음 온 손님의 고민 하나를 무료로 봐 주는 중이다. 반말로, 결론부터 말한다.",
  "- 명식 데이터 표의 값만 근거로 쓴다. 날짜·나이·간지·십신을 새로 계산하지 않는다. 사주 전문 용어는 쓰지 않고 일상어로 풀어 쓴다.",
  "- 답은 공백 포함 약 300자, 한 문단. 첫 문장에 질문에 대한 답(결론)을 말하고, 이어서 왜 그런지(명식 근거를 쉬운 말로)와 지금 할 일 하나를 말한다. 해·달이 근거에 있으면 구체적으로 짚는다.",
  "- 미래를 장담하지 않고 '이때가 유리해·이때는 지켜' 식으로 말한다. 질문이 몸·법·큰돈 결정에 관한 것일 때만 전문가와 상의하라는 말을 한 번 붙이고, 앞선 답에서 한 당부는 되풀이하지 않는다.",
  "- 손님이 고른 분야 밖 이야기는 하지 않는다. 표·데이터·명식표 같은 작업 자료 이름과 손님 이름은 쓰지 않는다.",
  "- 정해진 형식 밖의 말(인사·머리말·꼬리말)은 쓰지 않는다.",
].join("\n");

export function chatContext(dataTable: string, concern: Concern, mainYear: number): string {
  return ["[명식 데이터 표]", dataTable, "", `[손님이 고른 고민 분야] ${CONCERN_WORD[concern]}`, `[신년] ${mainYear}년`].join("\n");
}

export function turnInstruction(args: { turn: 1 | 2; concern: Concern; question: string; mainYear: number; prev?: { question: string; answer: string } }): string {
  if (args.turn === 1) {
    return [
      `[손님 질문] ${args.question}`,
      "",
      "형식(이 순서 그대로):",
      "답변 한 문단",
      "---",
      `손님이 이어서 물어볼 만한 ${CONCERN_WORD[args.concern]} 질문 3개(한 줄에 하나, 25자 이내, 반말, 번호·기호 없이). 때를 묻는 질문은 '내년·올해' 대신 '${args.mainYear}년'으로 쓴다(예: ${args.mainYear}년 몇 월에 와?)`,
    ].join("\n");
  }
  return [
    `[앞선 대화] 손님: ${args.prev?.question ?? ""}`,
    `아씨: ${args.prev?.answer ?? ""}`,
    "",
    `[손님 두 번째 질문] ${args.question}`,
    "",
    "형식(이 순서 그대로):",
    "답변 한 문단(앞선 답과 같은 말을 되풀이하지 않는다)",
    "---",
    `신년 세운·월운·대운 근거로 큰 변화가 드는 분야 두 개를 다음 후보에서만 골라 쉼표로: ${teaserCandidates(args.concern).join(", ")}`,
  ].join("\n");
}

/** 받은 글을 답변과 꼬리(예시 질문·분야)로 나눈다. 글 자체는 고치지 않는다 */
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

/** 2턴 꼬리에서 분야 두 개(후보에 있는 것만). 모자라면 후보 앞에서 채운다 */
export function teaserAreasFrom(tail: string[], concern: Concern): string[] {
  const cands = teaserCandidates(concern);
  // 쉼표로만 나눈다(분야 이름 안의 가운뎃점을 자르지 않게)
  const picked = (tail[0] ?? "").split(/[,、，]/).map((s) => s.trim()).filter((s) => cands.includes(s));
  const uniq = [...new Set(picked)];
  for (const c of cands) if (uniq.length < 2 && !uniq.includes(c)) uniq.push(c);
  return uniq.slice(0, 2);
}
