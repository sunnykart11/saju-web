/**
 * 장 사이 상반을 막는 문장 단위 사실 대조(코드, AI 0회).
 * 장끼리 비교하지 않고, 각 문장을 코드가 정한 사실과 비교한다:
 *   1) 연도×분야: 그 해 그 분야가 "열리는/조심할" 분야인지는 year-tone(fieldPolarityOf)이 정답이다.
 *   2) 겉(하늘) 글자의 오행: 어느 오행이 겉에 있는지·없는지는 명식이 정답이다.
 * 위반한 문장은 그 문장만 사실 문장을 함께 줘서 다시 쓴다(sentence-repair.ts).
 */
import type { ChartFacts } from "../saju/compute";
import { fieldLabel, type FieldId } from "../saju/analysis/fields";
import { countFactsOf } from "./core-traits";
import { fieldPolarityOf, yearSummaryLine } from "./year-tone";

export type FactViolation = { section: string; line: number; sentence: string; code: string; fact: string };

const SKIP_LINE = /^\s*(?:#|📜|-\s|\*\*|<<<|<!--)/;
const sentences = (line: string): string[] => line.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
const stripQuote = (s: string) => s.replace(/[「"“][^」"”]*[」"”]/g, "");

/** 분야 낱말(한 문장에 한 분야만 말할 때만 본다) */
const FIELD_WORDS: Record<FieldId, RegExp> = {
  money: /돈|재물|수입|지출|재정/,
  work: /일터|직장|커리어|이직|승진|직업|일이|일은|일의|일에서/,
  bond: /연애|인연|사랑/,
  marriage: /결혼|혼인/,
  child: /자녀|아이/,
  health: /건강|컨디션|체력/,
  people: /사람\s*관계|인간관계|주변\s*사람|동료/,
};
const POS = /열려|열리|트이|트여|풀려|풀리|좋아지|좋아져|늘어|커져|커지|기회|유리|수월|순조|탄탄|반가운|들어와|들어오/;
const NEG = /조심|부담|흔들|막히|막혀|지치|어려워|어렵|무거워|다투|걱정|새\s*나|소모|꼬이|엇갈|어긋|줄어|위태|힘들/;
const CAUTION_FRAME = /조심(?:하|해|할|하며|하고)?|넘기|넘겨|다지/; // "조심하며 다지는 해"처럼 조심을 다루는 말은 부정이 아니라 대응이다

const REPORT_YEAR_RE = /(20\d{2})\s*년/g;

export function findFactViolations(chart: ChartFacts, secs: Record<string, string>): FactViolation[] {
  const out: FactViolation[] = [];
  const married = chart.maritalStatus === "married";
  const facts = countFactsOf(chart);
  const maxYear = chart.yearRoles.main + 4;

  for (const [section, md] of Object.entries(secs)) {
    // 대운 장은 구간 단위 설명, 질문 장(answer)은 신호가 약해도 가장 좋은 때를 고르는 정책, 첫마디·편지는 요약이라 연도×분야를 따로 보지 않는다
    if (section === "daewoon" || section === "answer" || section === "intro" || section === "futureLetters") continue;
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || SKIP_LINE.test(line)) return;
      for (const sent of sentences(stripQuote(line))) {
        // 1) 연도×분야
        const years = [...sent.matchAll(REPORT_YEAR_RE)].map((m) => Number(m[1]));
        const uniq = [...new Set(years)];
        if (uniq.length === 1 && uniq[0] <= maxYear && uniq[0] >= chart.yearRoles.review) {
          const fields = (Object.keys(FIELD_WORDS) as FieldId[]).filter((f) => FIELD_WORDS[f].test(sent));
          if (fields.length === 1 && !(fields[0] === "child" && !married)) {
            const f = fields[0];
            const pol = fieldPolarityOf(chart, f, uniq[0]);
            const pos = POS.test(sent);
            const neg = NEG.test(sent) && !CAUTION_FRAME.test(sent);
            const label = fieldLabel(f, married);
            if (pol === "good" && neg && !pos) {
              out.push({ section, line: i + 1, sentence: sent, code: "연도 분야 평가 상반", fact: `${uniq[0]}년 ${label}은(는) 열리는 분야다(코드 판정: ${yearSummaryLine(chart, uniq[0])}). 조심·부담으로 말하지 않는다.` });
            } else if (pol === "caution" && pos && !neg) {
              out.push({ section, line: i + 1, sentence: sent, code: "연도 분야 평가 상반", fact: `${uniq[0]}년 ${label}은(는) 조심할 분야다(코드 판정: ${yearSummaryLine(chart, uniq[0])}). 좋다·열린다고 말하지 않는다.` });
            }
          }
        }
        // 2) 겉(하늘) 글자의 오행
        if (/겉으로\s*드러난|겉에\s*드러난|하늘\s*글자|겉\s*글자|겉에는|겉으로는/.test(sent)) {
          // 땅 글자·속을 말하기 시작하는 뒤쪽은 겉 이야기가 아니다("하늘 글자로 보면 …, 땅 쪽에 흙과 쇠가 몰려 있어")
          const cut = sent.search(/땅\s*(?:쪽|속|글자)|지지|속에|속에는|속에도|뿌리/);
          const outerPart = cut > 0 ? sent.slice(0, cut) : sent;
          const els = ["나무", "불", "흙", "쇠", "물"].filter((e) => new RegExp(`(?<![가-힣])${e}(?![가-힣]{2})`).test(outerPart));
          if (els.length) {
            const hasWord = /없/.test(sent);
            const bad = els.filter((e) => (hasWord ? (facts.stemByEl[e] ?? 0) > 0 && new RegExp(`${e}[^.!?]{0,12}(?:하나도\\s*)?없`).test(sent) : (facts.stemByEl[e] ?? 0) === 0 && /고르게|두텁|가득|많|받쳐|있어/.test(sent)));
            if (bad.length) {
              const have = Object.entries(facts.stemByEl).filter(([, n]) => n > 0).map(([e, n]) => `${e} ${n}개`).join("·");
              out.push({ section, line: i + 1, sentence: sent, code: "겉 글자 오행 어김", fact: `하늘에 드러난 글자(겉)는 ${facts.stemCount}개: ${have}. 이 밖의 오행은 겉에 없고 땅 글자 속에만 있을 수 있다.` });
            }
          }
        }
      }
    });
  }
  return out;
}
