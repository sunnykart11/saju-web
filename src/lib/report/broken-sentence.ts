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

/**
 * 번호 체계는 하나다(2026-12-04): "첫 번째·두 번째", "첫째·둘째·셋째", "하나는·또 하나는"을 같은 목록의 번호로 본다.
 * 한 소제목 안에서 번호가 1부터 이어지지 않으면(건너뜀·중복·셋째로 시작) 코드가 차례로 다시 매긴다.
 * 번호 없이 "먼저·가장 먼저·너의 가장 큰 함정은"으로 시작한 첫 항목은 1번으로 센다("먼저 …, 둘째는 …, 셋째는 …"은 정상).
 */
const ORD_A = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟"]; // 첫 번째 · 두 번째 …
const ORD_B = ["첫째", "둘째", "셋째", "넷째", "다섯째", "여섯째", "일곱째", "여덟째"]; // 첫째 · 둘째 …
type Fam = "A" | "B" | "C" | "D"; // D: 번호 없는 순서말("그다음으로·다음으로") — 번호로 세되 고치지는 않는다
type OrdItem = { line: number; start: number; len: number; fam: Fam; n: number | null; plusOne: boolean };

const LEAD_IN = /^(?:(?:너의|네)\s+)?(?:(?:약점|단점|아쉬운\s*점|걸림돌)부터\s*(?:분명히\s*)?(?:말할게|짚을게|볼게|짚어 볼게)|먼저|가장\s*먼저|우선|처음(?:으로|에는)?|무엇보다|가장\s*(?:큰|중요한)|제일\s*(?:먼저|큰))/;
const MARK_RE = new RegExp(
  String.raw`(?<![가-힣])(?:(${ORD_A.join("|")})\s*번째|(${ORD_B.join("|")})(?![가-힣]*[와과랑])|(또\s*)?하나(?=는|은)|(그\s*다음(?:으로)?|다음으로)(?=[\s,]))`,
  "g",
);

/** 줄 안에서 문장 머리(줄 처음·"네 "·문장 끝 뒤)에 오는 번호 표지를 찾는다 */
function markersOf(line: string, lineNo: number): OrdItem[] {
  const out: OrdItem[] = [];
  MARK_RE.lastIndex = 0;
  for (const m of line.matchAll(MARK_RE)) {
    const at = m.index ?? 0;
    const fam0: Fam = m[1] ? "A" : m[2] ? "B" : m[4] ? "D" : "C";
    const before = line.slice(0, at);
    const atLineStart = /^\s*(?:(?:[-*]|\d+[.)])\s+)?(?:(?:네|너의)\s+)?$/.test(before);
    const afterSentence = /[.!?。]\s+(?:(?:네|너의)\s+)?$/.test(before);
    // 문장 첫머리의 짧은 앞말 뒤 번호("돈이 새는 첫 번째 길은"): 줄의 첫 문장 안에서 "표지 + 짧은 명사 + 은/는"이면 목록 번호다(2026-12-04)
    const headMid = fam0 !== "C" && before.length <= 16 && !/[.!?。]/.test(before) && /^\s+[가-힣]{1,5}(?:은|는)(?![가-힣])/.test(line.slice(at + m[0].length));
    if (!atLineStart && !afterSentence && !headMid) continue;
    const rest = line.slice(at + m[0].length);
    const fam: Fam = m[1] ? "A" : m[2] ? "B" : m[4] ? "D" : "C";
    // 문장 머리의 "두 번째로 알맞은 달"처럼 순서 표현이 아닌 말은 건드리지 않는다: 줄 처음이 아니면 "는/은/,/:"가 따라올 때만 번호로 본다
    if (fam === "D") {
      out.push({ line: lineNo, start: at, len: m[0].length, fam, n: null, plusOne: true });
      continue;
    }
    // 번호 표지 뒤: "는/은/,/:" · "첫째로 …" · "네 첫째 강점은 …"(표지 + 짧은 명사 + 은/는)도 목록 번호다(2026-12-04: 이전엔 빠져나갔다)
    const restOk = /^(?:는|은|\s*[,:])/.test(rest) || /^로\s/.test(rest) || /^\s+[가-힣]{1,5}(?:은|는)(?![가-힣])/.test(rest);
    if (!restOk && (!atLineStart || fam !== "A")) continue;
    // "두 번째로 알맞은 달"·"첫 번째 달을 놓쳤다면"은 순위·순서를 말하는 문장이지 목록 번호가 아니다("첫 번째로 새는 길은"은 목록 번호)
    if (fam === "A" && /^\s*(?:달|해|때|기회|순위)/.test(rest)) continue;
    if (fam === "A" && /^로\s+(?:[가-힣]+\s+){0,2}?(?:달|해|때|기회|순위|좋은|알맞)/.test(rest)) continue;
    const n = fam === "A" ? ORD_A.indexOf(m[1]) + 1 : fam === "B" ? ORD_B.indexOf(m[2]) + 1 : m[3] ? null : 1;
    out.push({ line: lineNo, start: at, len: m[0].length, fam, n, plusOne: fam === "C" && Boolean(m[3]) });
  }
  return out;
}

/** 첫마디 본문 맨 앞에 코드가 붙이는 고정 멘트(first-words-bank의 FIXED_LEAD가 이 값을 쓴다). "우선…"으로 시작해도 번호 목록의 도입으로 세지 않는다 */
export const INTRO_FIXED_LEAD = "우선 너의 타고난 기질부터 짚어보자.";

type OrdBlock = { items: OrdItem[]; nums: number[]; lead: boolean; fams: Set<Fam> };

/** 소제목마다 번호 표지를 모은다. "또 하나는"은 앞 번호 + 1, 번호 없는 도입("먼저 …")은 1번 */
function ordinalBlocks(lines: string[]): OrdBlock[] {
  const blocks: OrdBlock[] = [];
  let cur: OrdBlock = { items: [], nums: [], lead: false, fams: new Set() };
  let firstBodyLine = true;
  const flush = () => {
    if (cur.items.length) blocks.push(cur);
    cur = { items: [], nums: [], lead: false, fams: new Set() };
    firstBodyLine = true;
  };
  lines.forEach((rawLine, i) => {
    if (/^\s*#{1,6}\s/.test(rawLine)) {
      flush();
      return;
    }
    // 같은 길이의 공백으로 바꿔 글자 위치를 그대로 둔다(번호 고치기가 위치를 쓴다)
    const line = rawLine.replace(INTRO_FIXED_LEAD, " ".repeat(INTRO_FIXED_LEAD.length));
    const t = line.trim();
    if (!t || /^(?:📜|✅|<<<)/.test(t)) return;
    const ms = markersOf(line, i);
    if (!ms.length && !cur.items.length && LEAD_IN.test(t)) cur.lead = true;
    if (!ms.length && !cur.items.length && !LEAD_IN.test(t) && firstBodyLine) firstBodyLine = false;
    for (const [mi, m] of ms.entries()) {
      // "그다음으로 … 두 부류야. 하나는 …"처럼 뒤에 "하나는"이 따라오는 "그다음으로"는 목록 번호가 아니라 이어 주는 말이다
      if (m.fam === "D" && ms.slice(mi + 1).some((x) => x.fam === "C" && !x.plusOne)) continue;
      // 첫째·둘째(또는 첫 번째·두 번째) 목록 뒤에 따로 나온 "하나는 …"은 새 번호가 아니라 말투다(2026-12-04: 8번 첫마디 거짓 양성)
      if (m.fam === "C" && !m.plusOne && (cur.fams.has("A") || cur.fams.has("B"))) continue;
      const prev = cur.nums.length ? cur.nums[cur.nums.length - 1] : cur.lead ? 1 : 0;
      const n = m.n ?? (m.fam === "D" && prev === 0 ? 2 : prev + 1);
      cur.items.push(m);
      cur.nums.push(n);
      cur.fams.add(m.fam);
    }
  });
  flush();
  return blocks;
}

/** 번호가 정상인가: 도입이 있으면 2부터, 없으면 1부터 한 칸씩. 번호가 하나뿐이면 첫 번호(1)여야 하고, 한 체계로 쓰여야 한다 */
function blockOk(b: OrdBlock): boolean {
  const start = b.lead || b.items[0]?.fam === "D" ? (b.items[0]?.fam === "D" ? 2 : 2) : 1;
  if (b.fams.size > 1 && [...b.fams].some((f) => f !== "C")) {
    if (b.fams.has("A") && b.fams.has("B")) return false;
  }
  return b.nums.every((n, k) => n === start + k);
}

export type OrdinalGap = { line: number; found: string };

/** 번호가 1부터 이어지지 않거나 체계가 섞인 목록을 찾는다(감사용) */
export function findOrdinalGaps(markdown: string): OrdinalGap[] {
  const lines = markdown.split("\n");
  const out: OrdinalGap[] = [];
  for (const b of ordinalBlocks(lines)) {
    if (blockOk(b)) continue;
    out.push({ line: b.items[0].line + 1, found: b.nums.map((n, k) => `${ORD_B[n - 1] ?? n}${b.items[k].fam === "C" ? "(하나는)" : ""}`).join(" → ") });
  }
  return out;
}

const markText = (fam: Fam, k: number, orig: string): string => {
  if (fam === "A") return `${ORD_A[k]} 번째`;
  if (fam === "B") return ORD_B[k];
  return k === 0 ? "하나" : /^또/.test(orig) ? orig : "또 하나";
};

/**
 * 번호가 건너뛰거나 겹치거나 섞인 목록은 1부터(번호 없는 도입이 있으면 2부터) 차례로, 첫 번호의 체계 하나로 다시 붙인다.
 * 순서가 거꾸로인 목록은 건드리지 않는다.
 */
export function renumberOrdinals(markdown: string): string {
  const lines = markdown.split("\n");
  const edits: { line: number; start: number; len: number; text: string }[] = [];
  for (const b of ordinalBlocks(lines)) {
    if (blockOk(b)) continue;
    if (b.items.some((x) => x.fam === "D")) continue; // 번호 없는 순서말("그다음으로")이 낀 목록은 고치지 않는다(감사만)
    if (b.nums.some((n, k) => k > 0 && n < b.nums[k - 1])) continue;
    const baseFam: Fam = b.items.find((x) => x.fam !== "C")?.fam ?? "C";
    const offset = b.lead ? 1 : 0;
    b.items.forEach((it, k) => {
      const idx = k + offset;
      if (idx >= ORD_A.length) return;
      const fam: Fam = it.fam === "C" && baseFam === "C" ? "C" : baseFam === "C" ? it.fam : baseFam;
      // 한 문장 안 조사 호응: "하나는" 계열은 그대로 두고 번호 계열만 바꾼다
      const orig = lines[it.line].slice(it.start, it.start + it.len);
      const text = fam === "C" ? markText("C", idx, orig) : markText(fam, idx, orig);
      if (text !== orig) edits.push({ line: it.line, start: it.start, len: it.len, text });
    });
  }
  edits.sort((a, b) => (a.line - b.line) || (b.start - a.start));
  for (const e of edits) lines[e.line] = lines[e.line].slice(0, e.start) + e.text + lines[e.line].slice(e.start + e.len);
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
