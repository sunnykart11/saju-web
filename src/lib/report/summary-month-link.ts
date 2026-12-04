/**
 * 연간 요약과 월 풀이 연결(2026-12-04, 사람 판정 6번 11월 사례): 연간 요약이 "11월은 돈의 크기가 커지는 달"처럼 어떤 달을 분야로 강조하면,
 * 열두 달 블록의 그 달 본문이 그 분야를 실제로 다뤄야 한다. 코드가 달의 영역(MonthLife.domain)과 본문 낱말로 검사한다.
 * 열두 달 본문은 코드가 만든 사실이라, 어긋나면 요약 문장을 고쳐 쓴다(sentence-repair 대상).
 */
import type { ChartFacts } from "../saju/compute";
import type { FactViolation } from "./fact-violations";
import { monthLifeList } from "./life-language";

const SKIP_LINE = /^\s*(?:#|📜|-\s|\*\*|<<<|<!--)/;
const sentences = (line: string): string[] => line.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);

/** 영역 → 요약 문장 속 분야 낱말, 그 분야를 다룬 월 본문 낱말 */
const CUES: Record<string, { say: RegExp; body: RegExp; name: string }> = {
  money: { say: /돈|재물|수입|지출|재정|금전/, body: /돈|재물|수입|지출|재정|금전|벌이|살림/, name: "돈" },
  work: { say: /일터|직장|커리어|이직|승진|업무|맡은 일|일이|일은|일의|일에서/, body: /일터|직장|커리어|이직|승진|업무|맡은 일|일이|일은|일의|일에서|일을|성과|계획/, name: "일" },
  body: { say: /건강|컨디션|체력|몸/, body: /건강|컨디션|체력|몸|수면|운동|습관/, name: "건강" },
  people: { say: /사람\s*관계|인간관계|주변\s*사람|귀인|동료|도움\s*줄\s*사람/, body: /사람|관계|도움|귀인|모임|연락|동료/, name: "사람 관계" },
  close: { say: /부부|연애|인연|사랑|가까운\s*(?:사람|사이)|마음을\s*나눌/, body: /부부|배우자|연애|인연|사랑|가까|마음|관계|대화/, name: "가까운 관계" },
};
const DOMAIN_OF_KEY: Record<string, string> = { money: "money", work: "work", body: "body", people: "people", close: "close", family: "close", plan: "work", multi: "work" };

export function findSummaryMonthMismatch(chart: ChartFacts, secs: Record<string, string>): FactViolation[] {
  const out: FactViolation[] = [];
  const md = secs.threeYears;
  if (!md) return out;
  const months = monthLifeList(chart);
  const byMonth = new Map<number, (typeof months)[number]>();
  for (const m of months) if (Number(m.ym.slice(0, 4)) === chart.yearRoles.main && !m.past) byMonth.set(Number(m.ym.slice(5, 7)), m);
  // 열두 달 블록 이전(요약 문단)만 본다: "### 열두 달" 제목 앞
  const lines = md.split("\n");
  const cut = lines.findIndex((l) => /^#{2,4}\s*.*열두\s*달|^\*\*\d{4}년\s*\d{1,2}월\s*·/.test(l));
  (cut < 0 ? lines : lines.slice(0, cut)).forEach((line, i) => {
    if (!line.trim() || SKIP_LINE.test(line)) return;
    for (const sent of sentences(line)) {
      // 월 표현마다 다음 월 표현 앞까지를 그 달의 설명으로 본다: "10월과 11월은 좋은 달이고, 특히 11월은 돈의 크기가 …"
      const marks = [...sent.matchAll(/(?<!\d)(\d{1,2})\s*월/g)];
      marks.forEach((mk, k) => {
        const mo = Number(mk[1]);
        const life = byMonth.get(mo);
        if (!life) return;
        const clause = sent.slice((mk.index ?? 0) + mk[0].length, marks[k + 1]?.index ?? sent.length);
        const said = Object.entries(CUES).filter(([, c]) => c.say.test(clause));
        if (said.length !== 1) return;
        const [dom, cue] = said[0];
        if (DOMAIN_OF_KEY[life.domain] === dom || life.domain === dom) return;
        if (cue.body.test(life.text)) return;
        if (out.some((x) => x.sentence === sent)) return;
        out.push({
          section: "threeYears",
          line: i + 1,
          sentence: sent,
          code: "연간 요약 월 분야 불일치",
          fact: `${chart.yearRoles.main}년 ${mo}월 풀이(코드)는 "${life.text}"이다. 이 달을 ${cue.name} 이야기로 강조하지 않고, 위 풀이가 말하는 분야·방향과 같게 쓴다.`,
        });
      });
    }
  });
  return out;
}

/** Haiku 고쳐 쓰기 뒤에도 남은 요약 문장은 코드 대체: 달 이름만 말하고 분야는 말하지 않는다(지우지 않는다) */
export function fixSummaryMonthLinks(chart: ChartFacts, markdown: string, jobId?: string): string {
  if (jobId && jobId !== "threeYears") return markdown;
  const vs = findSummaryMonthMismatch(chart, { threeYears: markdown });
  if (!vs.length) return markdown;
  const months = monthLifeList(chart);
  let md = markdown;
  for (const v of vs) {
    const mo = Number(/년 (\d{1,2})월 풀이\(코드\)/.exec(v.fact)?.[1]);
    const life = months.find((m) => Number(m.ym.slice(0, 4)) === chart.yearRoles.main && Number(m.ym.slice(5, 7)) === mo);
    if (!life) continue;
    md = md.replace(v.sentence, `${chart.yearRoles.main}년 ${mo}월은 ${life.label}이야.`);
  }
  return md;
}
