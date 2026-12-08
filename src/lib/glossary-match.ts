/**
 * 본문 글을 용어 사전(config/glossary.ts) 기준으로 나눈다. 화면 표시용이며 글 자체는 바꾸지 않는다.
 * - 긴 용어부터 맞춘다(천을귀인 > 귀인, 역마살 > 역마).
 * - 항목의 exclude 패턴(일상어)이 그 자리에 겹치면 용어로 보지 않는다.
 * - 날짜처럼 숫자 뒤에 붙은 글자(3일간, 5월주)와 "모습일지" 같은 어미는 용어로 보지 않는다.
 */
import { GLOSSARY, type GlossaryEntry } from "@/config/glossary";

export type TermPiece = { text: string; entry?: GlossaryEntry };

const BY_LENGTH = [...GLOSSARY].sort((a, b) => b.term.length - a.term.length);

/** 앞 글자가 숫자면 용어가 아니다(3일간, 5월주) */
const NO_DIGIT_BEFORE = new Set(["일간", "일지", "일주", "월주", "월령", "월운", "월살", "연주", "연살", "시주"]);
/** 앞 글자가 한글이면 용어가 아니다("모습일지를", "무엇일지") */
const NO_HANGUL_BEFORE = new Set(["일지"]);

function badBefore(text: string, i: number, term: string): boolean {
  const prev = i > 0 ? text[i - 1] : "";
  if (NO_DIGIT_BEFORE.has(term) && /[0-9]/.test(prev)) return true;
  if (NO_HANGUL_BEFORE.has(term) && /[가-힣]/.test(prev)) return true;
  return false;
}

/** text의 i 자리에서 시작하는 term이 exclude 패턴 안에 들어 있는가 */
function excluded(text: string, i: number, e: GlossaryEntry): boolean {
  for (const ex of e.exclude ?? []) {
    let k = ex.indexOf(e.term);
    while (k >= 0) {
      const start = i - k;
      if (start >= 0 && text.startsWith(ex, start)) return true;
      k = ex.indexOf(e.term, k + 1);
    }
  }
  return false;
}

function matchAt(text: string, i: number): GlossaryEntry | null {
  for (const e of BY_LENGTH) {
    if (text.startsWith(e.term, i) && !excluded(text, i, e) && !badBefore(text, i, e.term)) return e;
  }
  return null;
}

export function splitTerms(text: string): TermPiece[] {
  const out: TermPiece[] = [];
  let buf = "";
  let i = 0;
  while (i < text.length) {
    const e = matchAt(text, i);
    if (e) {
      if (buf) out.push({ text: buf });
      buf = "";
      out.push({ text: e.term, entry: e });
      i += e.term.length;
    } else {
      buf += text[i];
      i += 1;
    }
  }
  if (buf) out.push({ text: buf });
  return out;
}

/** 글 전체에 나온 사전 용어(중복 없이, 가나다순) */
export function termsIn(texts: string[]): GlossaryEntry[] {
  const seen = new Map<string, GlossaryEntry>();
  for (const t of texts) for (const p of splitTerms(t)) if (p.entry) seen.set(p.entry.term, p.entry);
  return [...seen.values()].sort((a, b) => a.term.localeCompare(b.term, "ko"));
}
