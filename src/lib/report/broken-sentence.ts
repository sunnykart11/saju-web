/**
 * 깨진 문장·빠진 항목 감지(코드, AI 0회).
 * - 끝맺음 없는 문장: 줄이 마침표 없이 끝나거나("3월·6월을 노려"), 연결 어미로 끝난다("…하려면.")
 * - 어색한 접속 조각: "…게 한 뒤 흔들림이었을 거야"처럼 명사가 어미 자리에 붙은 조각
 * - 번호 목록 건너뜀: "첫 번째 … 세 번째 …"처럼 번호가 빠진 목록(코드가 번호를 이어 붙여 고친다)
 * 감지한 문장은 그 문장만 고쳐 쓰도록 표시한다(sentence-repair.ts).
 */
import { sentRe } from "../ai/sentence-src";

export type BrokenKind = "끝맺음 없는 문장" | "연결 어미로 끝남" | "어색한 접속 조각";
export type BrokenSentence = { line: number; sentence: string; kind: BrokenKind };

/** 본문이 아닌 줄(제목·근거·목록·코드가 만든 굵은 줄·표식)은 보지 않는다 */
const SKIP_LINE = /^\s*(?:#{1,6}\s|📜|-\s|\*\*|<<<|<!--|```|>)/;
const TERMINAL = /[.!?。…」"”)）~]$/;
/** 문장 끝에 오면 안 되는 연결·관형 어미 */
const DANGLING_END = /(?:려면|으려면|하면|보면|라면|이라면|해서|하고|하며|이며|는데|인데|지만|거나|면서|으면서)[.!?]*$/;
/** 어미 자리에 명사가 붙은 어색한 조각 */
const AWKWARD = [/게\s*한\s*뒤\s+[가-힣]+(?:이었|였)/, /도록\s*한\s*뒤\s+[가-힣]+(?:이었|였)/];

const SENT = sentRe();

export function findBrokenSentences(markdown: string): BrokenSentence[] {
  const out: BrokenSentence[] = [];
  markdown.split("\n").forEach((line, i) => {
    const t = line.trim();
    // 코드가 만든 "2027년 5월(…) — 일어나는 일: …"·"2028년: …" "라벨: 내용" 목록 줄은 문장이 아니라서 보지 않는다
    if (!t || SKIP_LINE.test(line) || /^\d{4}년(?:\s*\d{1,2}월)?\s*[(:：]/.test(t) || /^[^.!?:：]{2,70}[:：]\s/.test(t)) return;
    const body = t.replace(/^✅[^:：]*[:：]\s*/, "");
    if (!body) return;
    const parts = (body.match(SENT) ?? [body]).map((p) => p.trim()).filter(Boolean);
    const last = parts[parts.length - 1] ?? body;
    if (!TERMINAL.test(body)) {
      out.push({ line: i + 1, sentence: last, kind: "끝맺음 없는 문장" });
    }
    for (const p of parts) {
      if (!/[.!?]$/.test(p)) continue;
      // 따옴표 대사 뒤 "…" 하고.는 대사를 이끄는 말투라 끊긴 문장으로 보지 않는다
      if (DANGLING_END.test(p) && !/["“”「」]/.test(p)) out.push({ line: i + 1, sentence: p, kind: "연결 어미로 끝남" });
      else if (AWKWARD.some((re) => re.test(p))) out.push({ line: i + 1, sentence: p, kind: "어색한 접속 조각" });
    }
  });
  return out;
}

/* ------------------------------------------------------------------ 번호 목록 */

const ORD = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟"];
const ORD_START = new RegExp(`^(${ORD.join("|")})(\\s*번째)`);

/** 한 소제목 안에서 줄머리 서수("첫 번째·두 번째…")를 모아 빠진 번호가 있으면 [빠진 번호] 목록을 돌려준다 */
function ordinalBlocks(lines: string[]): { idx: number[]; nums: number[] }[] {
  const blocks: { idx: number[]; nums: number[] }[] = [];
  let cur: { idx: number[]; nums: number[] } = { idx: [], nums: [] };
  const flush = () => {
    if (cur.idx.length) blocks.push(cur);
    cur = { idx: [], nums: [] };
  };
  lines.forEach((line, i) => {
    if (/^\s*#{1,6}\s/.test(line)) flush();
    const m = ORD_START.exec(line.trim());
    if (m) {
      cur.idx.push(i);
      cur.nums.push(ORD.indexOf(m[1]) + 1);
    }
  });
  flush();
  return blocks;
}

export type OrdinalGap = { line: number; found: string };

/** 번호가 1부터 이어지지 않는 목록을 찾는다(감사용) */
export function findOrdinalGaps(markdown: string): OrdinalGap[] {
  const lines = markdown.split("\n");
  const out: OrdinalGap[] = [];
  for (const b of ordinalBlocks(lines)) {
    if (b.nums.length < 2) continue;
    const seq = b.nums.every((n, k) => n === k + 1);
    if (!seq) out.push({ line: b.idx[0] + 1, found: b.nums.map((n) => `${ORD[n - 1]} 번째`).join(" → ") });
  }
  return out;
}

/** 번호가 건너뛴 목록은 1부터 차례로 다시 붙인다("첫 번째 → 세 번째 → 네 번째" → "첫 번째 → 두 번째 → 세 번째") */
export function renumberOrdinals(markdown: string): string {
  const lines = markdown.split("\n");
  for (const b of ordinalBlocks(lines)) {
    if (b.nums.length < 2 || b.nums.every((n, k) => n === k + 1)) continue;
    if (b.nums.some((n, k) => k > 0 && n <= b.nums[k - 1])) continue; // 순서가 뒤섞인 목록은 건드리지 않는다
    b.idx.forEach((li, k) => {
      const word = ORD[k];
      if (!word) return;
      lines[li] = lines[li].replace(ORD_START, `${word}$2`);
    });
  }
  return lines.join("\n");
}

/** 문장 끝으로 쓰이는 해체·해요체 끝음절(이 글자로 끝나는 줄만 마침표를 붙인다. 명사로 끝나는 줄은 깨진 문장으로 남겨 문장 수리가 맡는다) */
const FINAL_SYLLABLE = /[야어지다네요봐줘둬해돼려까나게군죠]$/;
const CONNECTIVE_END = /(?:려면|으려면|하면|보면|라면|해서|하고|하며|는데|인데|지만)$/;

/** 줄 끝에 마침표가 빠진 문장("…늘어나는 해야")에 마침표를 붙인다. 제목·근거·목록·굵은 줄·표식은 건드리지 않는다 */
export function ensureTerminalPunctuation(markdown: string): string {
  return markdown
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trimEnd();
      if (!t.trim() || SKIP_LINE.test(t) || TERMINAL.test(t) || !FINAL_SYLLABLE.test(t) || CONNECTIVE_END.test(t)) return line;
      return `${t}.`;
    })
    .join("\n");
}
