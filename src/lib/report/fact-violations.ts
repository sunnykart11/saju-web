/**
 * 장 사이 상반을 막는 문장 단위 사실 대조(코드, AI 0회).
 * 장끼리 비교하지 않고, 각 문장을 코드가 정한 사실과 비교한다:
 *   1) 연도×분야: 그 해 그 분야가 "열리는/조심할" 분야인지는 year-tone(fieldPolarityOf)이 정답이다.
 *   2) 겉(하늘) 글자의 오행: 어느 오행이 겉에 있는지·없는지는 명식이 정답이다.
 * 위반한 문장은 그 문장만 사실 문장을 함께 줘서 다시 쓴다(sentence-repair.ts).
 */
import type { ChartFacts } from "../saju/compute";
import { fieldLabel, type FieldId } from "../saju/analysis/fields";
import { findAdviceDirectionConflicts, findLifeStageViolations } from "./life-stage-violations";
import { findSummaryMonthMismatch } from "./summary-month-link";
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


/** 십신 묶음 상생: 내 편→재주→돈→책임→도움→내 편 (앞이 뒤를 낳고 받쳐 준다) */
export const GEN_GOD: Record<string, string> = { 내편: "재주", 재주: "돈", 돈: "책임", 책임: "도움", 도움: "내편" };
const GOD_WORDS = String.raw`내\s*편|같은\s*기운|재주|표현|돈|재물|책임|도움|배움`;
export const godKey = (w: string): string => (/내|같은/.test(w) ? "내편" : /재주|표현/.test(w) ? "재주" : /돈|재물/.test(w) ? "돈" : /책임/.test(w) ? "책임" : "도움");
const PAREN = String.raw`(?:\([^)]*\))?`;
/** [정규식, 받쳐 주는 쪽 그룹, 받쳐지는 쪽 그룹] — "A 기운을 B 기운이 받쳐", "B 기운이 A 기운을 받쳐" */
export const GOD_SUPPORT_PATTERNS: [RegExp, number, number][] = [
  [new RegExp(String.raw`(${GOD_WORDS})\s*기운${PAREN}[을를]\s*(${GOD_WORDS})\s*기운${PAREN}[이가]\s*받쳐`), 2, 1],
  [new RegExp(String.raw`(${GOD_WORDS})\s*기운${PAREN}[이가]\s*(${GOD_WORDS})\s*기운${PAREN}[을를]\s*받쳐`), 1, 2],
];

const REPORT_YEAR_RE = /(20\d{2})\s*년/g;

export function findFactViolations(chart: ChartFacts, secs: Record<string, string>): FactViolation[] {
  const out: FactViolation[] = [];
  const married = chart.maritalStatus === "married";
  const facts = countFactsOf(chart);
  const maxYear = chart.yearRoles.main + 4;

  for (const [section, md] of Object.entries(secs)) {
    // 예외는 하나뿐: 질문 장(answer)은 신호가 약해도 가장 좋은 때를 고르는 정책이라 연도×분야를 따로 보지 않는다(겉 글자·개수 대조는 본다)
    const skipYearField = section === "answer";
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || SKIP_LINE.test(line)) return;
      for (const sent of sentences(stripQuote(line))) {
        // 1) 연도×분야
        const years = [...sent.matchAll(REPORT_YEAR_RE)].map((m) => Number(m[1]));
        const uniq = [...new Set(years)];
        // 문장에 구체적인 달(N월)이 있으면 해의 판정과 달의 판정이 다른 것이라 상반이 아니다("조심할 해 안의 좋은 달")
        const hasMonth = /(?<![0-9])\d{1,2}\s*월/.test(sent);
        if (!skipYearField && !hasMonth && uniq.length === 1 && uniq[0] <= maxYear && uniq[0] >= chart.yearRoles.review) {
          // 쉼표로 이어진 절마다 따로 본다("일 쪽은 열리고, 돈 쪽은 조심하는 해"처럼 분야별로 방향이 다른 문장)
          for (const clause of sent.split(/[,，]\s*|(?<=(?:지만|는데|으나|면서|이며|하며|하고|열리고|고|며|만))\s+/)) {
            const fields = (Object.keys(FIELD_WORDS) as FieldId[]).filter((f) => FIELD_WORDS[f].test(clause));
            if (fields.length !== 1 || (fields[0] === "child" && !married)) continue;
            const f = fields[0];
            const pol = fieldPolarityOf(chart, f, uniq[0]);
            const pos = POS.test(clause);
            const neg = NEG.test(clause) && !CAUTION_FRAME.test(clause);
            const label = fieldLabel(f, married);
            if (pol === "good" && neg && !pos) {
              out.push({ section, line: i + 1, sentence: sent, code: "연도 분야 평가 상반", fact: `${uniq[0]}년 ${label}은(는) 열리는 분야다(코드 판정: ${yearSummaryLine(chart, uniq[0])}). 조심·부담으로 말하지 않는다.` });
              break;
            } else if (pol === "caution" && pos && !neg) {
              out.push({ section, line: i + 1, sentence: sent, code: "연도 분야 평가 상반", fact: `${uniq[0]}년 ${label}은(는) 조심할 분야다(코드 판정: ${yearSummaryLine(chart, uniq[0])}). 좋다·열린다고 말하지 않는다.` });
              break;
            }
          }
        }
        // 4) 십신 묶음 상생 방향: 내 편→재주→돈→책임→도움→내 편(앞이 뒤를 낳는다). "책임 기운을 도움 기운이 받쳐"는 방향이 거꾸로다
        for (const [re, supIdx, tgtIdx] of GOD_SUPPORT_PATTERNS) {
          const m = re.exec(sent);
          if (!m) continue;
          const supporter = m[supIdx];
          const supported = m[tgtIdx];
          if (GEN_GOD[godKey(supporter)] !== godKey(supported)) {
            out.push({ section, line: i + 1, sentence: sent, code: "오행 관계 오류", fact: `상생 방향은 ${Object.entries(GEN_GOD).map(([x, y]) => `${x}→${y}`).join(", ")}(앞이 뒤를 낳고 받쳐 준다)이다. "${supported} 기운을 ${supporter} 기운이 받쳐 준다"는 방향이 거꾸로다.` });
            break;
          }
        }
        // 3) 내 편(비겁)·받쳐 주는 기운(인성)의 있다/없다/개수: 사실표가 정답이다
        {
          const allyTotal = facts.allies.outer + facts.allies.inner;
          const supTotal = facts.support.outer + facts.support.inner;
          const outerOnly = /겉|하늘\s*글자|드러난/.test(sent);
          const innerOnly = /속에|땅\s*(?:속|글자)/.test(sent);
          const ALLY = /(?:나와\s*같은\s*(?:기운|힘|편)|너를\s*닮은\s*기운|나를\s*닮은\s*기운|네\s*편|내\s*편)/;
          const MANY = /(?:많|여럿|가득|넘치|넘쳐|두텁|넉넉|풍성|든든)/;
          const NONE = /(?:하나도|한\s*톨도|전혀|아예|거의)\s*없|없어|없다|없는/;
          if (allyTotal === 0 && !NONE.test(sent) && new RegExp(ALLY.source + "[^.!?,]{0,14}" + MANY.source).test(sent)) {
            out.push({ section, line: i + 1, sentence: sent, code: "개수 사실 불일치", fact: `나와 같은 기운(내 편)은 겉 0개·속 0개로 하나도 없다. 많다·여럿이라고 말하지 않는다. "혼자 버티는 순간이 많아"처럼 없다는 쪽으로 쓴다.` });
          }
          const SUP = /(?:받쳐\s*주는\s*기운|도움\s*기운|도움·배움\s*기운|배움\s*기운)/;
          if (SUP.test(sent)) {
            if (supTotal > 0 && !outerOnly && !innerOnly && /(?:하나도|한\s*톨도|전혀|아예)\s*(?:\S+\s*)?없/.test(sent)) {
              out.push({ section, line: i + 1, sentence: sent, code: "개수 사실 불일치", fact: `받쳐 주는 기운은 겉 ${facts.support.outer}개·속 ${facts.support.inner}개로 있다. "하나도 없다"고 말하지 않는다.` });
            } else if (supTotal === 0 && MANY.test(sent) && !NONE.test(sent)) {
              out.push({ section, line: i + 1, sentence: sent, code: "개수 사실 불일치", fact: "받쳐 주는 기운은 겉·속 모두 없다. 많다·든든하다고 말하지 않는다." });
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
  out.push(...findLifeStageViolations(chart, secs));
  out.push(...findSummaryMonthMismatch(chart, secs));
  out.push(...findAdviceDirectionConflicts(chart, secs));
  return out;
}

/** 방향이 거꾸로인 "A 기운을 B 기운이 받쳐" 문장은 받쳐 주는 쪽과 받쳐지는 쪽을 맞바꿔 방향을 바로잡는다(고쳐 쓰기가 못 고친 경우의 코드 대체) */
export function swapReversedSupport(markdown: string): string {
  const [p1, p2] = GOD_SUPPORT_PATTERNS;
  let md = markdown.replace(new RegExp(p1[0].source, "g"), (m, a: string, b: string) => (GEN_GOD[godKey(b)] === godKey(a) ? m : m.replace(a, "").replace(b, a).replace("", b)));
  md = md.replace(new RegExp(p2[0].source, "g"), (m, b: string, a: string) => (GEN_GOD[godKey(b)] === godKey(a) ? m : m.replace(b, "").replace(a, b).replace("", a)));
  return md;
}
