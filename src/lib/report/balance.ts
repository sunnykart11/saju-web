/**
 * 오행 균형 설명 판정·제거.
 * "쇠·불 기운이 많고 물이 없다" 같은 문장은 사주명식풀이가 전담한다.
 * 다른 장에서는 쓰지 않고, 개운법만 부족한 기운을 채우는 이유로 한 문장 허용한다.
 */
import { BALANCE_OWNER_SECTION_ID, BALANCE_ONE_SENTENCE_SECTION_ID } from "./briefs";

const ELEM_TOKEN = /(?<![가-힣])(나무|불|흙|쇠|물)(?:\s*기운|의\s*기운|이|가|은|는|도|과|와|·)/g;
const QTY_WORD = /많|없|부족|넘치|모자라|비어|비었|적어|적은|치우|쏠|메마|결핍|과하|풍부|센\s|강하|약하|균형/;
const FILL_WORD = /채우|채워|보충/;
const NATAL_WORD = /명식|사주|타고|원래|태어|네\s*안|가진|기본적으로/;
const TIME_WORD = /\d{4}\s*년|\d{1,2}\s*월|대운|세운|이번\s*달|올해|내년/;

export function isBalanceSentence(sentence: string): boolean {
  const s = sentence.replace(/「[^」\n]*」/g, "");
  if (!/기운|오행/.test(s)) return false;
  ELEM_TOKEN.lastIndex = 0;
  const tokens = new Set([...s.matchAll(ELEM_TOKEN)].map((m) => m[1]));
  if (tokens.size === 0) return false;
  // "물 기운을 채우면 좋아"처럼 부족한 기운을 채우라는 말도 균형 설명의 일부로 본다
  if (FILL_WORD.test(s)) return true;
  if (!QTY_WORD.test(s)) return false;
  if (NATAL_WORD.test(s)) return true;
  return tokens.size >= 2 && !TIME_WORD.test(s);
}

const SENTENCE_RE = /[^.!?。…]+(?:[.!?。…]+|$)/g;

/** 한 장 본문에서 균형 설명 문장을 keep개만 남기고 지운다(제목·근거 줄·목록 줄은 건드리지 않음) */
export function stripBalanceSentences(markdown: string, keep = 0): { markdown: string; removed: string[] } {
  const removed: string[] = [];
  let kept = 0;
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (!line.trim() || /^\s*#{1,6}\s/.test(line) || /^\s*📜/.test(line) || /^\s*-\s/.test(line) || /^\s*\*\*/.test(line)) {
      out.push(line);
      continue;
    }
    const parts = line.match(SENTENCE_RE) ?? [line];
    const survivors: string[] = [];
    for (const part of parts) {
      if (isBalanceSentence(part)) {
        if (kept < keep) {
          kept += 1;
        } else {
          removed.push(part.trim());
          continue;
        }
      }
      survivors.push(part);
    }
    if (survivors.length === parts.length) {
      out.push(line);
      continue;
    }
    const rebuilt = survivors.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt) out.push(rebuilt);
  }
  return { markdown: out.join("\n").replace(/\n{3,}/g, "\n\n"), removed };
}

/** 목차 id별 허용 문장 수: 사주명식풀이는 제한 없음(null), 개운법 1, 나머지 0 */
export function balanceAllowance(sectionId: string): number | null {
  if (sectionId === BALANCE_OWNER_SECTION_ID) return null;
  if (sectionId === BALANCE_ONE_SENTENCE_SECTION_ID) return 1;
  return 0;
}
