/**
 * 핵심 한 줄 말투 통일: '~다'로 끝나는 평서체를 반말 해체(~야/~해/~어)로 바꾼다.
 * 확실한 어미만 바꾸고 나머지는 그대로 둔다. 순수 함수(AI 호출 없음).
 */

const RULES: [RegExp, string][] = [
  [/(?:할|볼|올|갈|될|줄|낼)\s*것이다(?=[.!]*$)/, "거야"],
  [/않는다(?=[.!]*$)/, "않아"],
  [/없다(?=[.!]*$)/, "없어"],
  [/있다(?=[.!]*$)/, "있어"],
  [/이다(?=[.!]*$)/, "이야"],
  [/온다(?=[.!]*$)/, "와"],
  [/된다(?=[.!]*$)/, "돼"],
  [/한다(?=[.!]*$)/, "해"],
  [/간다(?=[.!]*$)/, "가"],
  [/난다(?=[.!]*$)/, "나"],
  [/진다(?=[.!]*$)/, "져"],
  [/주는다(?=[.!]*$)/, "줘"],
  [/는다(?=[.!]*$)/, "어"],
  [/([었았였했])다(?=[.!]*$)/, "$1어"],
];

/** 한 문장을 해체로 바꾼다(끝의 마침표·느낌표는 유지) */
export function toBanmalSentence(s: string): string {
  const m = /^([\s\S]*?)([.!]*)$/.exec(s.trimEnd());
  if (!m) return s;
  const [, body, tail] = m;
  for (const [re, rep] of RULES) {
    if (re.test(body)) return body.replace(re, rep) + tail;
  }
  return s;
}

/** 여러 문장을 해체로 */
export function toBanmal(text: string): string {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((p) => (/[가-힣]다[.!]*$/.test(p.trimEnd()) ? toBanmalSentence(p) : p))
    .join(" ");
}

/** '~다'로 끝나는 평서체인가(해체 아님) */
export function endsPlainDa(text: string): boolean {
  return text
    .split(/(?<=[.!?])\s+/)
    .some((p) => /[가-힣]다[.!]*$/.test(p.trim()));
}

/** 재료·본문 문장 중 평서체('~다.')로 끝나는 문장(해체가 아님). 따옴표 안·📜 줄·제목은 호출하는 쪽에서 거른다 */
export function plainDaSentences(text: string): string[] {
  return text
    .split("\n")
    .filter((l) => l.trim() && !/^\s*(?:#|📜|\[|-\s*\d+\.)/.test(l))
    .flatMap((l) => l.split(/(?<=[.!?])\s+/))
    .map((x) => x.trim())
    .filter((x) => /[가-힣]다[.!]?$/.test(x));
}
