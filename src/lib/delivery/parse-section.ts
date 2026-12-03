/**
 * 장 마크다운 → 화면용 블록. 화면(React)과 메일 첨부(HTML)가 같은 블록을 쓴다.
 * 본문을 고치지 않는다(표시용 분류만). 알 수 없는 줄은 그대로 문단이 된다.
 */
import { stripSectionMarkers } from "../ai/section-split";

export type MonthTone = "good" | "build" | "rest" | "caution" | "other";

export type DaewoonRow = {
  age: string;
  date: string;
  ganji: string;
  element: string;
  label: string;
  now: boolean;
};

export type YearRow = { year: string; parts: string[]; stars: string };

export type Block =
  | { type: "h3"; text: string }
  | { type: "p"; text: string }
  | { type: "label"; text: string; note?: string }
  | { type: "quote"; text: string }
  | { type: "evidence"; text: string }
  | { type: "oneliner"; text: string }
  | { type: "daewoon"; rows: DaewoonRow[]; footnote?: string }
  | { type: "yearRows"; rows: YearRow[] }
  | { type: "bullets"; items: string[] }
  | { type: "months"; items: MonthItem[] }
  | { type: "answerPick"; when: string; note: string; what: string; todo: string };

export type MonthItem = {
  title: string; // "2027년 1월"
  tag: string; // "쉬어 가는 달"
  stars: number;
  tone: MonthTone;
  body: string;
};

export type ParsedSection = {
  /** 본문 안의 `## ` 제목(여러 개면 편지가 여러 통) */
  parts: { heading: string | null; blocks: Block[] }[];
};

const MONTH_HEAD_RE = /^\*\*(\d{4}년 \d{1,2}월) · (.+?) · (★+☆*)\*\*$/;
const DAEWOON_RE = /^- (\d+세)부터 · (\d{4}년 \d{1,2}월 \d{1,2}일) · (\S+) · (.+?) · (.+?)(\s*◀ 지금)?$/;
const YEAR_ROW_RE = /^- (\d{4}년) · (.+) · (★+☆*)$/;
const ANSWER_PICK_RE = /^(\d{4}년 \d{1,2}월)\((.+?)\) — 일어나는 일: (.+?) \/ 할 일·피할 일: (.+)$/;

export function monthTone(tag: string): MonthTone {
  if (tag.includes("조심") || tag.includes("주의")) return "caution";
  if (tag.includes("좋은") || tag.includes("기회")) return "good";
  if (tag.includes("쉬어") || tag.includes("휴식")) return "rest";
  if (tag.includes("다지기")) return "build";
  return "other";
}

function countStars(s: string): number {
  return (s.match(/★/g) ?? []).length;
}

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const t = line.trim();
    if (!t) {
      i++;
      continue;
    }

    if (t.startsWith("### ")) {
      blocks.push({ type: "h3", text: t.slice(4).trim() });
      i++;
      continue;
    }

    // 열두 달: 연속한 월 블록을 하나로 묶는다
    if (MONTH_HEAD_RE.test(t)) {
      const items: MonthItem[] = [];
      while (i < lines.length) {
        const head = MONTH_HEAD_RE.exec(lines[i].trim());
        if (!head) {
          if (!lines[i].trim()) {
            i++;
            continue;
          }
          break;
        }
        i++;
        const body: string[] = [];
        while (i < lines.length && lines[i].trim() && !MONTH_HEAD_RE.test(lines[i].trim())) {
          body.push(lines[i].trim());
          i++;
        }
        items.push({
          title: head[1],
          tag: head[2],
          stars: countStars(head[3]),
          tone: monthTone(head[2]),
          body: body.join(" "),
        });
      }
      blocks.push({ type: "months", items });
      continue;
    }

    // 대운 목록(첫 줄이 형식에 맞을 때만. 아니면 일반 목록으로 둔다)
    if (DAEWOON_RE.test(t)) {
      const rows: DaewoonRow[] = [];
      let footnote: string | undefined;
      while (i < lines.length && lines[i].trim().startsWith("- ")) {
        const m = DAEWOON_RE.exec(lines[i].trim());
        if (m) {
          rows.push({ age: m[1], date: m[2], ganji: m[3], element: m[4], label: m[5], now: Boolean(m[6]) });
        } else {
          footnote = lines[i].trim().slice(2);
        }
        i++;
      }
      blocks.push({ type: "daewoon", rows, footnote });
      continue;
    }

    // 연도 한눈에 목록
    if (YEAR_ROW_RE.test(t)) {
      const rows: YearRow[] = [];
      while (i < lines.length) {
        const m = YEAR_ROW_RE.exec(lines[i].trim());
        if (!m) break;
        rows.push({ year: m[1], parts: m[2].split(" · "), stars: m[3] });
        i++;
      }
      blocks.push({ type: "yearRows", rows });
      continue;
    }

    if (t.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("- ")) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: "bullets", items });
      continue;
    }

    // **라벨** (괄호 설명)
    const label = /^\*\*([^*]+)\*\*(?:\s*\((.+)\))?$/.exec(t);
    if (label) {
      blocks.push({ type: "label", text: label[1].trim(), note: label[2]?.trim() });
      i++;
      continue;
    }

    if (t.startsWith("📜")) {
      blocks.push({ type: "evidence", text: t.replace(/^📜\s*근거:\s*/, "").replace(/^📜\s*/, "") });
      i++;
      continue;
    }
    if (t.startsWith("✅")) {
      blocks.push({ type: "oneliner", text: t.replace(/^✅\s*아씨의 한마디:\s*/, "").replace(/^✅\s*/, "") });
      i++;
      continue;
    }

    const quote = /^「(.+)」$/.exec(t);
    if (quote) {
      blocks.push({ type: "quote", text: quote[1] });
      i++;
      continue;
    }

    const pick = ANSWER_PICK_RE.exec(t);
    if (pick) {
      blocks.push({ type: "answerPick", when: pick[1], note: pick[2], what: pick[3], todo: pick[4] });
      i++;
      continue;
    }

    // 나머지는 한 줄이 한 문단(빈 줄로 나뉘지 않은 연속 줄은 합친다)
    const para: string[] = [t];
    i++;
    while (i < lines.length) {
      const n = lines[i].trim();
      if (!n || n.startsWith("### ") || n.startsWith("📜") || n.startsWith("✅") || n.startsWith("- ") || MONTH_HEAD_RE.test(n) || /^\*\*[^*]+\*\*/.test(n) || /^「.+」$/.test(n)) break;
      para.push(n);
      i++;
    }
    blocks.push({ type: "p", text: para.join(" ") });
  }
  return blocks;
}

/** 장 마크다운을 블록으로 나눈다. `##` 제목이 여러 개면 부분(편지 한 통씩)으로 나눈다. */
export function parseSection(markdown: string): ParsedSection {
  const clean = stripSectionMarkers(markdown).replace(/\r\n/g, "\n");
  const lines = clean.split("\n");
  const parts: ParsedSection["parts"] = [];
  let cur: { heading: string | null; lines: string[] } = { heading: null, lines: [] };
  for (const l of lines) {
    if (l.startsWith("## ")) {
      if (cur.heading !== null || cur.lines.some((x) => x.trim())) parts.push({ heading: cur.heading, blocks: parseBlocks(cur.lines) });
      cur = { heading: l.slice(3).trim(), lines: [] };
    } else {
      cur.lines.push(l);
    }
  }
  if (cur.heading !== null || cur.lines.some((x) => x.trim())) parts.push({ heading: cur.heading, blocks: parseBlocks(cur.lines) });
  return { parts };
}

/** `**굵게**` 만 강조로 나눈다(HTML을 만들지 않는다 — 화면에서 텍스트로 안전하게 그린다). */
export function splitBold(text: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false });
  return out;
}
