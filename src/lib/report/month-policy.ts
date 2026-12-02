/**
 * 허용되지 않은 장의 달 언급을 지운다(교정). 배정표가 허용한 달은 그대로 둔다.
 * 순수 함수(AI 호출 없음). 대운 장·신년운 장은 건드리지 않는다. "6월 13일"처럼 날짜(일)가 붙은 표기는 그대로 둔다.
 */
import type { ChapterId } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { sentRe } from "../ai/sentence-src";
import { JOB_CHAPTERS } from "./materials";
import { buildTimingPlan } from "./timing-plan";

const SEQ_RE = /(?<!\d)(20\d{2})\s*년\s*(\d{1,2})\s*월((?:\s*(?:·|,|과|와|및|이나|나)\s*(?:20\d{2}\s*년\s*)?\d{1,2}\s*월)*)(?!\s*\d{1,2}\s*일)/g;
const REST_MONTH_RE = /(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월/g;

/** 문장 안에 허용되지 않은 달이 있는가 */
function hasDisallowedMonth(sentence: string, allowed: Set<string>): boolean {
  for (const m of sentence.matchAll(SEQ_RE)) {
    const items: string[] = [`${m[1]}-${m[2].padStart(2, "0")}`];
    for (const r of (m[3] ?? "").matchAll(REST_MONTH_RE)) items.push(`${r[1] ?? m[1]}-${r[2].padStart(2, "0")}`);
    if (items.some((ym) => !allowed.has(ym))) return true;
  }
  return false;
}

/** 지운 문장을 가리키는 "이 두 달에는…" 같은 뒤따르는 문장 */
const DANGLING_RE = /^(?:이|그)\s*(?:두|세)?\s*달(?:들)?(?:에|은|는|이|도)/;

/** 근거·한마디 줄: 허용되지 않은 달은 연 단위로 */
function demote(line: string, allowed: Set<string>): string {
  return line.replace(SEQ_RE, (whole: string, y: string, m: string, rest: string) => {
    const items: { ym: string; text: string }[] = [{ ym: `${y}-${m.padStart(2, "0")}`, text: `${y}년 ${Number(m)}월` }];
    for (const r of rest.matchAll(REST_MONTH_RE)) {
      const yy = r[1] ?? y;
      items.push({ ym: `${yy}-${r[2].padStart(2, "0")}`, text: r[1] ? `${r[1]}년 ${Number(r[2])}월` : `${Number(r[2])}월` });
    }
    const keep = items.filter((i) => allowed.has(i.ym));
    if (keep.length === items.length) return whole;
    if (!keep.length) return `${y}년`;
    return keep.map((k, i) => (i === 0 && !k.text.includes("년") ? `${y}년 ${k.text}` : k.text)).join("·");
  });
}

/**
 * 허용되지 않은 달이 든 문장은 연 단위로 바꾸지 않고 문장째 지운다
 * (연도로 바꾸면 "조심할 달은 2027년이야. 이 두 달에는…"처럼 문장이 깨진다).
 * 지운 문장을 가리키는 "이 두 달에는…" 같은 뒤따르는 문장도 함께 지운다. 📜 근거·✅ 한마디 줄은 연 단위로만 바꾼다.
 */
export function stripDisallowedMonths(markdown: string, chart: ChartFacts, jobId: string): string {
  const chapters: ChapterId[] = JOB_CHAPTERS[jobId] ?? [];
  if (!chapters.length || chapters.includes("threeYears") || chapters.includes("daewoon")) return markdown;
  const plan = buildTimingPlan(chart);
  const allowed = new Set(chapters.flatMap((c) => plan.chapters[c].months));
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (/^\s*#/.test(line) || /12월\s*31일/.test(line) || !line.trim()) {
      out.push(line);
      continue;
    }
    if (/^\s*(?:📜|✅)/.test(line)) {
      out.push(demote(line, allowed));
      continue;
    }
    if (!hasDisallowedMonth(line, allowed)) {
      out.push(line);
      continue;
    }
    const parts = line.match(sentRe()) ?? [line];
    const kept: string[] = [];
    let dropNext = false;
    for (const part of parts) {
      if (hasDisallowedMonth(part, allowed)) {
        dropNext = true;
        continue;
      }
      if (dropNext && DANGLING_RE.test(part.trim())) continue;
      dropNext = false;
      kept.push(part);
    }
    const rebuilt = kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt) out.push(rebuilt);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
