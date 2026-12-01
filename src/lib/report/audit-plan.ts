/**
 * 시기 배정표·열두 달 블록·편지·결혼 여부 분기 감사. 순수 함수(AI 호출 없음).
 * audit-depth의 checkDepth가 부른다. 모든 치명은 "코드가 정한 배정표를 AI가 지켰는가"를 본다.
 */
import { ENGINE_LEAK, MONTH_BLOCK_BAN } from "../ai/forbidden-phrases";
import type { ChapterId } from "../saju/analysis";
import { fieldLabel } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";
import { sectionTitle } from "../saju/preview";
import { buildTimingPlan, FUTURE_CHAPTER_CAP, FUTURE_MIN_MENTIONS } from "./timing-plan";
import { plannedMonthChapters } from "./topic-policy";

type Add = (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) => void;

const MONTH_RE = /(?:(\d{4})년\s*)?(\d{1,2})월/g;
const FUTURE_RE = /(?<!\d)(20\d{2})\s*년/g;

function proseLines(md: string): { no: number; text: string }[] {
  return md
    .split("\n")
    .map((t, i) => ({ no: i + 1, text: t }))
    .filter((l) => l.text.trim() && !/^\s*#/.test(l.text) && !/^\s*📜/.test(l.text) && !/^\s*-\s/.test(l.text) && !/^\s*\*\*(?:대운|개운) 한눈에\*\*/.test(l.text));
}

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);

/** 질문 시기 최적·차선 달에서 쓰면 안 되는 "막힌·느린" 방향의 말 */
const SLOW_WORDS = ["속도가 안", "속도가 느", "더디", "막히", "막힐", "꼬이", "어긋나", "지치기", "처지기", "흐름이 약", "힘이 빠", "기대만큼 안", "미뤄야", "쉬어 가야"];

/** 그 장 본문이 말한 (연도 있는/없는) 달 */
function monthsIn(md: string, skip: (m: string) => boolean): { ym: string | null; month: number; text: string; no: number }[] {
  const out: { ym: string | null; month: number; text: string; no: number }[] = [];
  for (const l of proseLines(md)) {
    const t = l.text.replace(/\d{4}년\s*12월\s*31일/g, "");
    for (const m of t.matchAll(MONTH_RE)) {
      const month = Number(m[2]);
      if (month < 1 || month > 12 || skip(m[0])) continue;
      out.push({ ym: m[1] ? `${m[1]}-${String(month).padStart(2, "0")}` : null, month, text: l.text, no: l.no });
    }
  }
  return out;
}

export function checkPlan(chart: ChartFacts, secs: Record<string, string>, add: Add, partial: boolean): void {
  const plan = buildTimingPlan(chart);
  const main = chart.yearRoles.main;
  const married = plan.married;
  const planned = plannedMonthChapters(chart);

  // ---- 1) 배정 밖 달 / 분야 간 같은 달
  const mentionedBy = new Map<string, Set<number>>();
  for (const ch of ["love", "marriage", "answer", "money", "career", "health", "people"] as ChapterId[]) {
    const md = secs[ch];
    if (!md?.trim() || !planned.has(ch)) continue;
    const allowed = new Set(plan.chapters[ch].months.map((ym) => Number(ym.slice(5, 7))));
    const seen = new Set<number>();
    for (const m of monthsIn(md, () => false)) {
      seen.add(m.month);
      const ok = allowed.has(m.month) && (m.ym == null || plan.chapters[ch].months.includes(m.ym));
      if (!ok) add("F", "배정 밖 달", ch, m.no, m.text, `${m.ym ?? `${m.month}월`}은 이 장에 배정된 달(${plan.chapters[ch].months.join(", ") || "없음"})이 아님`);
    }
    mentionedBy.set(ch, seen);
  }
  const love = mentionedBy.get("love") ?? new Set<number>();
  const marriage = mentionedBy.get("marriage") ?? new Set<number>();
  const question = new Set<number>(plan.questionMonths.map((ym) => Number(ym.slice(5, 7))));
  for (const [a, b, an, bn] of [
    [love, marriage, "love", "marriage"],
    [love, question, "love", "질문 시기"],
    [marriage, question, "marriage", "질문 시기"],
  ] as const) {
    if (an === "love" && bn === "질문 시기" && plan.questionChapter === "love") continue;
    if (an === "marriage" && bn === "질문 시기" && plan.questionChapter === "marriage") continue;
    for (const mo of a) if (b.has(mo)) add("F", "분야 간 같은 달 중복", an, 0, `${mo}월`, `${an}와 ${bn}이 같은 ${mo}월을 말함`);
  }

  // ---- 2) 미래 연도
  const futureYears = [main + 1, main + 2, main + 3];
  const mentionByYear = new Map<number, Set<string>>(futureYears.map((y) => [y, new Set<string>()]));
  const letterYearsMentioned = new Set<number>();
  for (const [ch, md] of Object.entries(secs)) {
    if (!md.trim() || ch === "daewoon") continue;
    const allowedYears = new Set(plan.chapters[ch as ChapterId]?.futureYears ?? []);
    for (const l of proseLines(md)) {
      for (const sent of sentencesOf(l.text)) {
        if (/대운/.test(sent)) continue;
        for (const m of sent.matchAll(FUTURE_RE)) {
          const y = Number(m[1]);
          if (!futureYears.includes(y)) continue;
          if (ch !== "futureLetters") mentionByYear.get(y)!.add(ch);
          else letterYearsMentioned.add(y);
          if (!allowedYears.has(y)) add("F", "배정 밖 미래 연도", ch, l.no, sent, `${y}년은 이 장에 배정되지 않음(배정: ${[...allowedYears].join(", ") || "없음"})`);
        }
      }
    }
  }
  if (!partial) {
    let total = 0;
    for (const y of futureYears) {
      const n = mentionByYear.get(y)!.size;
      total += n + (letterYearsMentioned.has(y) ? 1 : 0);
      if (n > FUTURE_CHAPTER_CAP) add("F", "같은 미래 연도 4개 장 이상", "all", 0, `${y}년`, `${[...mentionByYear.get(y)!].join(", ")} (최대 ${FUTURE_CHAPTER_CAP}개 장)`);
      if (n === 0 && !letterYearsMentioned.has(y) && (plan.futureCount[y] ?? 0) > 0) add("F", "미래 연도 누락", "all", 0, `${y}년`, "2028년 이후 세 해가 모두 한 번 이상 나와야 함");
    }
    if (total < Math.min(FUTURE_MIN_MENTIONS, plan.futureMentions)) add("F", "미래 연도 언급 부족", "all", 0, `${total}회`, `2028~2030 언급은 ${FUTURE_MIN_MENTIONS}회 이상(장×해)`);
  }

  // ---- 3) 복기·신년운: 열두 달 블록과 나머지 단락
  const tys = secs.threeYears;
  if (tys?.trim()) {
    const lines = tys.split("\n");
    const qBest = plan.questionMonths[0];
    lines.forEach((raw, i) => {
      const h = /^\*\*(\d{4})년\s*(\d{1,2})월\s*·/.exec(raw);
      if (!h) return;
      const ym = `${h[1]}-${String(Number(h[2])).padStart(2, "0")}`;
      const block: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const r = lines[j];
        if (/^\*\*/.test(r) || /^\s*#{1,6}\s/.test(r) || /^\s*✅/.test(r)) break;
        if (/^\s*📜/.test(r)) add("F", "열두 달 근거 줄", "threeYears", j + 1, r, "열두 달 블록에는 📜 근거 줄이 없다");
        else if (r.trim()) block.push(r);
      }
      const text = block.join(" ");
      for (const { label, re } of MONTH_BLOCK_BAN) {
        re.lastIndex = 0;
        const m = re.exec(text);
        if (m) add("F", "열두 달 금지어", "threeYears", i + 1, text, `${Number(h[2])}월 풀이에 ${label} "${m[0]}"`);
      }
      const chapterOfMonth = (["love", "marriage"] as const).find((c) => plan.chapters[c].months.includes(ym) && plan.questionChapter !== c);
      if (chapterOfMonth) {
        const bad = [...SLOW_WORDS, "엇갈리", "멀어지", "흔들리", "부딪", "줄어들", "늦어지", "묶여"].find((w) => text.includes(w));
        if (bad) add("F", "연애·결혼 달 방향 충돌", "threeYears", i + 1, text, `${ym}은 ${chapterOfMonth === "love" ? "연애운" : "결혼·가정운"}이 짚는 좋은 달인데 "${bad}"`);
      }
      if (plan.questionMonths.includes(ym)) {
        const slow = SLOW_WORDS.find((w) => text.includes(w));
        if (slow) add("F", "질문 시기 달 방향 충돌", "threeYears", i + 1, text, `${ym}은 질문 시기 ${ym === qBest ? "최적" : "차선"} 달인데 "${slow}"`);
      }
    });
    // 나머지 단락(복기 한 해·무거운 달·신년 한 해·두 해 한눈에)도 같은 쉬운 말 규칙
    let inBlock = false;
    lines.forEach((raw, i) => {
      if (/^\s*#{1,6}\s/.test(raw)) inBlock = /열두 달/.test(raw);
      if (inBlock || !raw.trim() || /^\s*#/.test(raw) || /^\*\*/.test(raw)) return;
      const isEvidence = /^\s*📜/.test(raw);
      if (isEvidence) {
        for (const re of ENGINE_LEAK) {
          re.lastIndex = 0;
          const m = re.exec(raw);
          if (m) add("F", "엔진 표현 노출", "threeYears", i + 1, raw, `근거 줄에 "${m[0]}"`);
        }
        return;
      }
      for (const { label, re } of MONTH_BLOCK_BAN) {
        if (label === "어린 시절·말년·자녀" || label === "비유 표현") continue;
        re.lastIndex = 0;
        const m = re.exec(raw);
        if (m) add("F", "복기·신년 어려운 말", "threeYears", i + 1, raw, `${label} "${m[0]}" — 생활 언어로`);
      }
    });
  }

  // ---- 4) 편지는 한 통
  const letter = secs.futureLetters;
  if (letter?.trim()) {
    const subs = letter.split("\n").filter((l) => /^\s*###\s/.test(l));
    if (subs.length) add("F", "편지 구조", "futureLetters", 0, subs[0], "편지는 소제목 없이 한 통");
    const openers = letter.match(/\d{4}년\s*12월\s*31일의\s*내가/g) ?? [];
    if (openers.length > 1) add("F", "편지는 한 통", "futureLetters", 0, `여는 문장 ${openers.length}개`, "두 통으로 나뉨");
    for (const re of [/흘러간\s*나/, /아씨\s*말대로\s*산\s*나/, /후회/, /놓쳤/, /그냥\s*흘러/]) {
      const m = re.exec(letter);
      if (m) add("F", "편지 시나리오", "futureLetters", 0, m[0], "후회·실패 시나리오·두 통 구분 표현");
    }
    const tail = sentencesOf(letter.split("\n").filter((l) => l.trim() && !/^\s*#/.test(l)).join(" ")).slice(-2).join(" ");
    const fields = plan.letter.fields.map((f) => fieldLabel(f, married));
    if (!tail.includes(`${plan.letter.year}년`) && !fields.some((f) => tail.includes(f))) {
      add("N", "편지 마무리 기대", "futureLetters", 0, tail, `마지막 두 문장은 ${plan.letter.year}년 대표 분야(${fields.join("·")})를 기대하는 말이어야 함`);
    }
  }

  // ---- 5) 결혼 여부 분기: 제목, 자녀 소제목
  const loveT = sectionTitle("love", main, married);
  const marT = sectionTitle("marriage", main, married);
  if (secs.love?.trim() && !new RegExp(`^##\\s+${loveT}`, "m").test(secs.love)) add("F", "결혼 여부 제목 분기", "love", 0, loveT, `${married ? "기혼" : "미혼·선택 안 함"}의 연애 장 제목은 "${loveT}"`);
  if (secs.marriage?.trim()) {
    if (!new RegExp(`^##\\s+${marT}`, "m").test(secs.marriage)) add("F", "결혼 여부 제목 분기", "marriage", 0, marT, `${married ? "기혼" : "미혼·선택 안 함"}의 결혼 장 제목은 "${marT}"`);
    if (!/^###\s+.*자녀/m.test(secs.marriage)) add("F", "자녀 소제목 없음", "marriage", 0, marT, "결혼·가정 장에 '자녀' 소제목이 있어야 함");
  }
}
