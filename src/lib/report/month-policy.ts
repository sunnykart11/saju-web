/**
 * 허용되지 않은 장의 달 언급을 연 단위로 바꾼다(교정). 배정표가 허용한 달은 그대로 둔다.
 * 순수 함수(AI 호출 없음). 대운 장·신년운 장은 건드리지 않는다. "6월 13일"처럼 날짜(일)가 붙은 표기는 그대로 둔다.
 */
import type { ChapterId } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { JOB_CHAPTERS } from "./materials";
import { buildTimingPlan } from "./timing-plan";

const SEQ_RE = /(?<!\d)(20\d{2})\s*년\s*(\d{1,2})\s*월((?:\s*(?:·|,|과|와|및|이나|나)\s*(?:20\d{2}\s*년\s*)?\d{1,2}\s*월)*)(?!\s*\d{1,2}\s*일)/g;

export function stripDisallowedMonths(markdown: string, chart: ChartFacts, jobId: string): string {
  const chapters: ChapterId[] = JOB_CHAPTERS[jobId] ?? [];
  if (!chapters.length || chapters.includes("threeYears") || chapters.includes("daewoon")) return markdown;
  const plan = buildTimingPlan(chart);
  const allowed = new Set(chapters.flatMap((c) => plan.chapters[c].months));
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*#/.test(line) || /12월\s*31일/.test(line)) return line;
      return line.replace(SEQ_RE, (whole: string, y: string, m: string, rest: string) => {
        const items: { ym: string; text: string }[] = [{ ym: `${y}-${m.padStart(2, "0")}`, text: `${y}년 ${Number(m)}월` }];
        for (const r of rest.matchAll(/(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월/g)) {
          const yy = r[1] ?? y;
          items.push({ ym: `${yy}-${r[2].padStart(2, "0")}`, text: r[1] ? `${r[1]}년 ${Number(r[2])}월` : `${Number(r[2])}월` });
        }
        const keep = items.filter((i) => allowed.has(i.ym));
        if (keep.length === items.length) return whole;
        if (!keep.length) return `${y}년`;
        return keep.map((k, i) => (i === 0 && !k.text.includes("년") ? `${y}년 ${k.text}` : k.text)).join("·");
      });
    })
    .join("\n");
}
