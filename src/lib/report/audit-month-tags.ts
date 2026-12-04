/**
 * 월 태그≠본문(문장 단위, 실제 생성 경로용): 본문이 "N월은 좋은 달/조심할 달/다지기 달/쉬어 가는 달"이라고 말한 평가가
 * 열두 달 태그(코드가 정함)와 다르면 잡는다. scripts/audit.ts의 같은 이름 검사에서 문장 부분만 옮긴 것(열두 달 제목 줄은 코드가 쓴다).
 * 걸린 문장은 다른 감사처럼 그 문장만 Haiku가 고쳐 쓴다(sentence-repair.ts).
 */
import type { ChartFacts } from "../saju/compute";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { MONTH_RUN_BEFORE_LABEL_RE } from "./audit-checks";

export type MonthTagViolation = { section: string; line: number; sentence: string; note: string };

const LABELS: [RegExp, Set<string>, string][] = [
  [/조심할\s*달|주의\s*달/g, new Set(["주의"]), "조심할 달"],
  [/쉬어\s*가는\s*달|쉬어가는\s*달|휴식\s*달/g, new Set(["휴식"]), "쉬어 가는 달"],
  [/다지기\s*달/g, new Set(["다지기"]), "다지기 달"],
  [/(?<!기\s*)좋은\s*달|기회\s*달|재물\s*달|귀인\s*달|연애\s*달|기회가\s*(?:열리는|열린|오는|들어오는|들어온)\s*달|기회의\s*달/g, new Set(["기회", "귀인", "재물", "연애"]), "좋은 달"],
];

const sentencesOf = (text: string): string[] => (text.match(/[^.!?。…]+(?:[.!?。…]+|$)/g) ?? []).map((s) => s.trim()).filter(Boolean);

function monthsIn(seg: string): number[] {
  const out = new Set<number>();
  for (const m of seg.matchAll(/(\d{1,2})\s*~\s*(\d{1,2})\s*월/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 1 && b <= 12 && a <= b) for (let x = a; x <= b; x++) out.add(x);
  }
  for (const m of seg.matchAll(/(?<!\d)(\d{1,2})\s*월/g)) {
    const x = Number(m[1]);
    if (x >= 1 && x <= 12) out.add(x);
  }
  return [...out];
}

export function findMonthTagViolations(chart: ChartFacts, secs: Record<string, string>): MonthTagViolation[] {
  const { review, main } = chart.yearRoles;
  const tagBy = new Map(analysisOf(chart).monthTags.map((t) => [t.ym, t.tag as string]));
  const mm2 = (y: number, m: number) => tagBy.get(`${y}-${String(m).padStart(2, "0")}`);
  const out: MonthTagViolation[] = [];
  for (const [section, md] of Object.entries(secs)) {
    let yearCtx: number | null = null;
    md.split("\n").forEach((raw, i) => {
      if (/^\s*#{1,6}\s/.test(raw)) {
        if (/복기/.test(raw) && !/신년/.test(raw)) yearCtx = review;
        else if (/신년/.test(raw) && !/복기/.test(raw)) yearCtx = main;
        return;
      }
      // 코드가 쓴 열두 달 제목 줄·근거·표식 줄은 보지 않는다
      if (!raw.trim() || /^\s*(?:📜|<<<|\*\*\d{4}년\s*\d{1,2}월\s*·)/.test(raw)) return;
      for (const s of sentencesOf(raw.replace(/「[^」\n]*」/g, ""))) {
        for (const [re, set, name] of LABELS) {
          re.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = re.exec(s)) !== null) {
            if (/^\s*(?:인|이던|이라는|이었던)\s*(?:\d{4}\s*년\s*)?\d{1,2}\s*월/.test(s.slice(m.index + m[0].length))) continue;
            const pre = s.slice(Math.max(0, m.index - 36), m.index);
            const run = MONTH_RUN_BEFORE_LABEL_RE.exec(pre);
            if (!run) continue;
            if (/,\s*$/.test(run[1])) continue;
            if (/넘기|넘어|피하|지나|거치|빼고|제외/.test(pre.slice(run.index + run[1].length))) continue;
            const yy = [...s.slice(0, m.index).matchAll(/(\d{4})\s*년/g)].map((x) => Number(x[1])).pop();
            const years = yy ? [yy] : yearCtx ? [yearCtx] : [review, main];
            for (const mo of monthsIn(run[1])) {
              const tags = years.map((y) => mm2(y, mo)).filter((t): t is string => !!t);
              if (tags.length && !tags.some((t) => set.has(t))) {
                out.push({ section, line: i + 1, sentence: s, note: `${mo}월을 "${m[0]}"이라 했지만 코드 판정은 ${years.map((y) => `${y}년 ${mm2(y, mo)}`).join("·")}이다(${name}이 아님). 그 달의 실제 평가와 같은 방향으로만 말한다.` });
              }
            }
          }
        }
      }
    });
  }
  return out;
}
