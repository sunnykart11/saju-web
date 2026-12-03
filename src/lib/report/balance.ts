/**
 * 오행 균형·약점 설명 판정·제거.
 * "쇠·불 기운이 많고 물이 없다" 같은 문장과 일주 약점 설명은 사주명식풀이가 전담한다.
 * 다른 장에서는 쓰지 않고, 개운법만 부족한 기운을 채우는 이유로 한 문장 허용한다.
 */
import { sentRe } from "../ai/sentence-src";
import { BALANCE_OWNER_SECTION_ID, BALANCE_ONE_SENTENCE_SECTION_ID } from "./briefs";

const EL = "나무|불|흙|쇠|물";
const ELEM_TOKEN = /(?<![가-힣])(나무|불|흙|쇠|물)(?:\s*기운|의\s*기운|이|가|은|는|도|과|와|·)/g;
const QTY_WORD = /많|없|부족|넘치|모자라|비어|비었|적어|적은|치우|쏠|메마|결핍|과하|풍부|센\s|강하|약하|균형/;
const FILL_WORD = /채우|채워|보충/;
const NATAL_WORD = /명식|사주|타고|원래|태어|네\s*안|가진|기본적으로/;
const TIME_WORD = /\d{4}\s*년|\d{1,2}\s*월|대운|세운|이번\s*달|올해|내년/;
/** 오행 개수: "쇠 넷", "불 기운 셋", "불이 세 개", "물이 3개" */
const COUNT_RE = new RegExp(
  `(?<![가-힣])(?:${EL})(?:\\s*기운)?(?:이|은|가|는)?\\s*(?:하나|둘|셋|넷|다섯|여섯|[한두세네]\\s*(?:개|군데|곳)|\\d+\\s*개)(?![가-힣]{0,1}(?:번|달|해|년))`,
);
/** "물이 하나도 없다", "물 기운은 아예 없다" */
const ZERO_RE = new RegExp(
  `(?<![가-힣])(?:${EL})(?:\\s*기운)?(?:이|은|가|는|도)?\\s*(?:하나도|전혀|아예|거의)\\s*(?:없|비어|비었)`,
);

export function isBalanceSentence(sentence: string): boolean {
  const s = sentence.replace(/「[^」\n]*」/g, "");
  if (ZERO_RE.test(s)) return true;
  if (COUNT_RE.test(s) && /기운|오행|명식|사주|원국/.test(s)) return true;
  if (!/기운|오행/.test(s)) return false;
  ELEM_TOKEN.lastIndex = 0;
  const tokens = new Set([...s.matchAll(ELEM_TOKEN)].map((m) => m[1]));
  if (tokens.size === 0) return false;
  // "물 기운을 채우면 좋아"처럼 부족한 기운을 채우라는 말도 균형 설명의 일부로 본다
  // 다만 "손 닿는 곳부터 물의 기운을 채워 줘"처럼 어떻게 하라는 권유(명령형 끝맺음)는 균형 설명이 아니라 개운 행동이다
  if (FILL_WORD.test(s)) return !/(?:줘|봐|둬|써|해|라)\s*[.!?]?\s*$/.test(s.trim());
  if (!QTY_WORD.test(s)) return false;
  if (NATAL_WORD.test(s)) return true;
  return tokens.size >= 2 && !TIME_WORD.test(s);
}

/* ------------------------------------------------------------------ 약점 재설명 */

const WEAK_STOP = new Set(["강한", "있는", "있다", "쉽다", "기준", "쉬운", "한다", "하는", "없다"]);
const PARTICLE_TAIL = /(?:으로|에게|에서|을|를|이|가|은|는|에|로|와|과|의|도|만)$/;

/** 일주 약점 문장에서 구별되는 낱말(2자 이상)을 뽑는다 */
export function weaknessTokens(item: string): string[] {
  const out = new Set<string>();
  for (const w of item.match(/[가-힣]{2,}/g) ?? []) {
    let t = w.replace(PARTICLE_TAIL, "");
    t = t.replace(/(?:기|다)$/, "");
    if (t.length >= 2 && !WEAK_STOP.has(t) && !WEAK_STOP.has(w)) out.add(t);
  }
  return [...out];
}

/** 같은 약점 문장의 낱말이 한 문장에 2개 이상 나오면 약점을 다시 설명한 것으로 본다 */
export function isWeaknessRestatement(sentence: string, weaknessItems: readonly string[]): boolean {
  const s = sentence.replace(/「[^」\n]*」/g, "");
  return weaknessItems.some((item) => {
    const toks = weaknessTokens(item);
    return toks.length >= 2 && toks.filter((t) => s.includes(t)).length >= 2;
  });
}

const SENTENCE_RE = sentRe();

/**
 * 한 장 본문에서 균형 설명 문장을 keep개만 남기고, 일주 약점을 다시 설명한 문장은 모두 지운다
 * (제목·근거 줄·목록 줄·코드가 만든 굵은 줄은 건드리지 않음).
 */
export function stripBalanceSentences(
  markdown: string,
  keep = 0,
  weaknessItems: readonly string[] = [],
): { markdown: string; removed: string[] } {
  const removed: string[] = [];
  let kept = 0;
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (!line.trim() || /^\s*#{1,6}\s/.test(line) || /^\s*[📜✅]/.test(line) || /^\s*-\s/.test(line) || /^\s*\*\*/.test(line)) {
      out.push(line);
      continue;
    }
    const parts = line.match(SENTENCE_RE) ?? [line];
    const survivors: string[] = [];
    for (const part of parts) {
      if (weaknessItems.length > 0 && isWeaknessRestatement(part, weaknessItems)) {
        removed.push(part.trim());
        continue;
      }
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
  // 건강운: 근거 재료의 "가장 약한 기운" 한두 문장
  if (sectionId === "health") return 2;
  return 0;
}
