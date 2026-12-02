/**
 * 본문 정합 감사: 연도-나이 쌍, 연·월 간지, 달의 좋고 나쁨, '가장 좋은 달' 표현, 명식 근거 줄. 순수 함수(AI 호출 없음).
 */
import type { ChartFacts } from "../saju/compute";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { monthGanzhi, yearGanzhi } from "../saju/analysis/tables";
import type { ChapterId } from "../saju/analysis";
import type { TimingPlan } from "./timing-plan";

type Add = (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) => void;

const GZ = "[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]";
const AGE_PAIR_RE = /(?<!\d)(20\d{2})\s*년\s*(?:[(（]\s*|,\s*|\s+)(\d{1,2})\s*(?:살|세)/g;
const MONTH_GZ_RES = [
  new RegExp(String.raw`(20\d{2})\s*년\s*(\d{1,2})\s*월\s*[(（]\s*(${GZ})\s*[)）]`, "g"),
  new RegExp(String.raw`(20\d{2})\s*년\s*(\d{1,2})\s*월[은는이가의]?\s*(${GZ})월`, "g"),
];
const YEAR_GZ_RES = [new RegExp(String.raw`(20\d{2})\s*년\s*[(（]\s*(${GZ})\s*[)）]`, "g"), new RegExp(String.raw`(20\d{2})\s*년\s*(${GZ})년`, "g")];
const MONTH_RE = /(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월/g;

/** 달 평가 어휘: 강한 말만 본다 */
const NEG_STRONG = /멀어지|거리가\s*생|엇갈|어긋|부딪|서운|지치|막히|꼬이|흔들리|다투/;
const POS_STRONG = /가까워|열려|풀려|선명해|기회가|맞아|들어와|편안해|좋아져/;
const BEST_RE = /가장\s*(?:좋은|환한|밝은|빛나는|기회가\s*큰)\s*(?:달|때|시기)/;

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);

export function checkConsistency(chart: ChartFacts, secs: Record<string, string>, add: Add, plan: TimingPlan, partial: boolean): void {
  const a = analysisOf(chart);
  const asOfYear = Number(chart.asOf.slice(0, 4));
  const expectedOffset = asOfYear - chart.age;
  const main = chart.yearRoles.main;

  // ---- 연도-나이 쌍(나이 차 = 연도 차). 대운 문장·목록 줄은 제외
  const pairs: { ch: string; no: number; text: string; year: number; age: number }[] = [];
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|-\s)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        if (sent.includes("대운")) continue;
        for (const m of sent.matchAll(AGE_PAIR_RE)) pairs.push({ ch, no: i + 1, text: sent, year: Number(m[1]), age: Number(m[2]) });
      }
    });
  }
  const offsets = new Set(pairs.map((p) => p.year - p.age));
  if (offsets.size > 1) {
    for (const p of pairs.filter((x) => x.year - x.age !== expectedOffset)) {
      add("F", "연도·나이 쌍 불일치", p.ch, p.no, p.text, `${p.year}년 ${p.age}살 — 다른 연도-나이 쌍과 나이 차가 다름(기준 ${p.year}년 ${p.year - expectedOffset}살)`);
    }
  }

  // ---- 연·월 간지: 코드 값과 다르면 치명(📜 근거 줄 포함)
  const monthGz = new Map(chart.monthly.map((m) => [m.ym, `${m.stem}${m.branch}`]));
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      for (const re of MONTH_GZ_RES) {
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) {
          const ym = `${m[1]}-${m[2].padStart(2, "0")}`;
          const real = monthGz.get(ym) ?? (() => { const g = monthGanzhi(Number(m[1]), Number(m[2])); return `${g.stem}${g.branch}`; })();
          if (real !== m[3]) add("F", "간지 불일치", ch, i + 1, line, `${m[1]}년 ${Number(m[2])}월의 간지는 ${real}인데 ${m[3]}라고 씀`);
        }
      }
      for (const re of YEAR_GZ_RES) {
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) {
          const g = yearGanzhi(Number(m[1]));
          if (`${g.stem}${g.branch}` !== m[2]) add("F", "간지 불일치", ch, i + 1, line, `${m[1]}년의 간지는 ${g.stem}${g.branch}인데 ${m[2]}라고 씀`);
        }
      }
    });
  }

  // ---- 달의 좋고 나쁨: 장 본문의 달 평가가 열두 달 태그와 반대면 치명
  const tagOf = new Map(a.monthTags.map((t) => [t.ym, t.tag]));
  const POS_TAGS = new Set(["기회", "재물", "귀인", "연애", "다지기"]);
  for (const [ch, md] of Object.entries(secs)) {
    if (["threeYears", "futureLetters", "daewoon", "intro"].includes(ch)) continue;
    const allowed = new Set(ch === "answer" ? plan.questionMonths : plan.chapters[ch as ChapterId]?.months ?? []);
    if (!allowed.size) continue;
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|📜|✅)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        const ms = [...sent.matchAll(MONTH_RE)].map((m) => `${m[1] ?? main}-${m[2].padStart(2, "0")}`).filter((ym) => allowed.has(ym));
        if (ms.length !== 1) continue; // 한 문장에 달이 하나일 때만 평가한다
        const tag = tagOf.get(ms[0]);
        if (!tag) continue;
        const neg = NEG_STRONG.test(sent);
        const pos = POS_STRONG.test(sent);
        if (POS_TAGS.has(tag) && neg && !pos) add("F", "달 평가 불일치", ch, i + 1, sent, `${ms[0]}은 열두 달에서 좋은 쪽 달(${tag})인데 나쁜 쪽으로 씀`);
        if (tag === "주의" && pos && !neg) add("F", "달 평가 불일치", ch, i + 1, sent, `${ms[0]}은 열두 달에서 조심할 달인데 좋은 쪽으로 씀`);
      }
    });
  }

  // ---- 합거 이유와 달 이름: 열두 달 재료에서 이유 문장이 "필요한 기운이 묶여 힘을 못 써"인데 좋은 달(기회·재물·귀인·연애)이면 치명
  if (!partial) {
    const goodTags = new Set(["기회", "재물", "귀인", "연애"]);
    for (const w of a.wolun) {
      const ym = w.id.slice(6);
      const tag = tagOf.get(ym);
      if (!tag || !goodTags.has(tag)) continue;
      const hit = w.reasons.find((r) => r.includes("묶여 힘을 제대로 못 써"));
      if (hit) add("F", "합거 달 평가 충돌", "all", 0, hit, `${ym}은 열두 달에서 좋은 달(${tag})인데 재료의 이유는 필요한 기운이 합으로 묶였다고 함`);
    }
  }

  // ---- '가장 좋은/환한 달'은 질문 시기 1순위 달이나 별점이 가장 높은 달에만
  const mainTags = a.monthTags.filter((t) => t.ym.startsWith(`${main}-`));
  const maxStar = Math.max(...mainTags.map((t) => t.star));
  const bestOk = new Set<string>([...mainTags.filter((t) => t.star === maxStar).map((t) => t.ym), ...(plan.questionMonths[0] ? [plan.questionMonths[0]] : [])]);
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|\*\*)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        if (!BEST_RE.test(sent)) continue;
        const ms = [...sent.matchAll(MONTH_RE)].map((m) => `${m[1] ?? main}-${m[2].padStart(2, "0")}`);
        const bad = ms.filter((ym) => !bestOk.has(ym));
        if (ms.length && bad.length) add("F", "가장 좋은 달 오용", ch, i + 1, sent, `${bad.join(", ")}은 질문 시기 1순위도, 별점 최고 달도 아님(허용: ${[...bestOk].join(", ")})`);
      }
    });
  }

  // ---- 명식 장의 📜 근거 줄은 장 끝에 1번만
  if (!partial && secs.myeongsik) {
    const n = secs.myeongsik.split("\n").filter((l) => /^\s*📜/.test(l)).length;
    if (n > 1) add("F", "명식 근거 줄 중복", "myeongsik", 0, `${n}줄`, "사주명식풀이의 📜 근거 줄은 장 끝에 1번만");
  }
}
