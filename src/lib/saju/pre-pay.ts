/**
 * 결제 직전 화면 데이터(AI 0회, 전부 코드 판정). /api/preview 응답에 같이 실려 입력 직후 바로 화면에 나온다.
 *  - 후킹 한 줄: 공통 사실표(core-traits)의 성향 대비로 만든다. "반드시·100%" 같은 확정 표현을 쓰지 않는다.
 *  - 오행 분포·열두 달 표(달 이름·별점만, 본문 없음)·장별 카드(노출 1~2개 + 잠금 목록)
 * 노출 문장·잠금 범위는 `config/chapter-guide.ts`가 정한다. 이름·생일·질문 원문은 이 값에 들어가지 않는다.
 */
import { CHAPTER_GUIDE, chapterCardOf, type ChapterCardData, type PrePayFacts } from "../../config/chapter-guide";
import { coreTraitsOf, elementDistribution, type CoreTraits } from "../report/core-traits";
import { hasQuestion, fieldChapterOf } from "../report/topic-policy";
import { fieldPolarityOf, yearDirectionsOf } from "../report/year-tone";
import { fieldLabel, type FieldId } from "./analysis/fields";
import { analysisOf } from "./analysis/chart-analysis";
import type { ChartFacts } from "./compute";
import { SECTION_ORDER } from "./preview";

const EL_WORD: Record<string, string> = { 목: "나무", 화: "불", 토: "흙", 금: "쇠", 수: "물" };
const GAN = "甲乙丙丁戊己庚辛壬癸";
const GAN_KO = "갑을병정무기경신임계";
const ZHI = "子丑寅卯辰巳午未申酉戌亥";
const ZHI_KO = "자축인묘진사오미신유술해";

export type MonthRow = { month: number; label: "좋은 달" | "다지기 달" | "쉬어 가는 달" | "조심할 달" | "지난 달"; star: number | null };

export type PrePay = {
  /** 후킹 한 줄 */
  hook: string;
  /** 오행 분포(나무·불·흙·쇠·물) + 많은/부족한 한 줄 설명 */
  elements: { name: string; n: number }[];
  elementLine: string;
  months: MonthRow[];
  chapters: ChapterCardData[];
};

/** 후킹 문장 한 줄. 사실표 값이 근거이고, 겉/속 대비가 성립하는 조합이 없으면 사실을 이어 붙인 문장으로 쓴다 */
export function hookOf(t: CoreTraits): string {
  const loud = t.expression.level === "강함";
  const quiet = t.expression.level === "약함" || t.expression.level === "없음";
  const strong = t.power.verdict === "신강";
  const duty = t.duty.level;
  const alone = t.allies.count === 0;
  if (loud && !strong) return "겉은 시원시원한데 속은 여리고 섬세한 사람";
  if (quiet && strong) return "겉은 말수가 적은데 속은 밀고 나가는 힘이 센 사람";
  if (strong && alone) return "겉은 당당한데 속으로는 혼자 버티는 순간이 많은 사람";
  if (!strong && (duty === "강함" || duty === "보통")) return "겉은 부드러운데 속은 맡은 일을 끝까지 지는 사람";
  if (strong && duty === "약함") return "겉은 반듯해 보여도 속은 얽매이기 싫어하는 사람";
  if (quiet && t.money.level === "강함") return "겉은 조용한데 속은 계산이 밝은 사람";
  if (quiet && !strong) return "겉으로는 말을 아끼고 속으로는 많이 헤아리는 사람";
  if (loud && strong) return "표현이 자연스럽게 나오고 속은 단단한 사람";
  return strong ? "속에 밀고 나가는 힘이 센 사람" : "속이 섬세해서 사람의 도움이 힘이 되는 사람";
}

/** 오행 개수 그래프 아래 한 줄: 많은 오행·부족한 오행(코드 값) */
export function elementLineOf(chart: ChartFacts): string {
  const d = elementDistribution(chart);
  const max = Math.max(...d.map((x) => x.n));
  const min = Math.min(...d.map((x) => x.n));
  const many = d.filter((x) => x.n === max).map((x) => x.name);
  const few = d.filter((x) => x.n === min).map((x) => x.name);
  const manyPart = `${many.join("·")} 기운이 가장 많아`;
  if (min === 0) return `${manyPart}. ${few.join("·")} 기운은 하나도 없어서 따로 채워 주면 좋아.`;
  if (max === min) return "다섯 기운이 고르게 있는 편이야.";
  return `${manyPart}. ${few.join("·")} 기운은 상대적으로 적은 편이야.`;
}

function monthRows(chart: ChartFacts): MonthRow[] {
  const tags = analysisOf(chart).monthTags;
  const label = { 기회: "좋은 달", 재물: "좋은 달", 귀인: "좋은 달", 연애: "좋은 달", 다지기: "다지기 달", 휴식: "쉬어 가는 달", 주의: "조심할 달" } as const;
  return Array.from({ length: 12 }, (_, i) => {
    const ym = `${chart.yearRoles.main}-${String(i + 1).padStart(2, "0")}`;
    const t = tags.find((x) => x.ym === ym);
    const tense = chart.monthly.find((m) => m.ym === ym)?.tense;
    if (!t) return { month: i + 1, label: "다지기 달" as const, star: null };
    if (tense === "past") return { month: i + 1, label: "지난 달" as const, star: null };
    return { month: i + 1, label: label[t.tag], star: t.star };
  });
}

export function prePayFactsOf(chart: ChartFacts): PrePayFacts {
  const t = coreTraitsOf(chart);
  const married = chart.maritalStatus === "married";
  const main = chart.yearRoles.main;
  const dir = yearDirectionsOf(chart, main);
    const polar = (f: FieldId) => fieldPolarityOf(chart, f, main) ?? undefined;
  const cur = chart.currentDaewoonIndex >= 0 ? chart.daewoon[chart.currentDaewoonIndex] : null;
  const first = chart.daewoon[0];
  const dayWord = EL_WORD[chart.dayMaster.element] ?? chart.dayMaster.element;
  const qChapter = hasQuestion(chart) ? fieldChapterOf(chart) : null;
  const qField: Record<string, string> = { money: "돈", career: "일", love: married ? "부부 애정" : "인연", marriage: married ? "가정" : "결혼", health: "건강", people: "사람" };
  const ganji = (s: string, b: string) => `${GAN_KO[GAN.indexOf(s)] ?? ""}${ZHI_KO[ZHI.indexOf(b)] ?? ""}`;
  const startOf = (d: { startDate?: string; startYear: number }) => Number((d.startDate ?? `${d.startYear}`).slice(0, 4));
  return {
    mainYear: main,
    reviewYear: chart.yearRoles.review,
    ilju: chart.ilju,
    dayElement: dayWord,
    powerSentence: t.power.sentence,
    concern: chart.concern,
    hasQuestion: hasQuestion(chart),
    questionField: qChapter ? (qField[qChapter] ?? null) : null,
    married,
    // 미혼은 결혼·자녀를 오르는 분야 이름에 쓰지 않는다(확정 예측 금지) — 인연으로 묶는다
    yearUp: [...new Set((dir?.up ?? []).filter((f) => married || f !== "child").map((f) => (!married && f === "marriage" ? "인연" : fieldLabel(f, married))))],
    moneySentence: t.money.sentence,
    daewoon: cur ? { label: `${ganji(cur.stem, cur.branch)} 대운`, startYear: startOf(cur) } : first ? { label: null, startYear: startOf(first) } : null,
    polarity: { money: polar("money"), career: polar("work"), love: polar("bond"), marriage: polar("marriage"), health: polar("health"), people: polar("people") },
    usefulElement: EL_WORD[chart.usefulElement] ?? chart.usefulElement,
  };
}

export function buildPrePay(chart: ChartFacts): PrePay {
  const facts = prePayFactsOf(chart);
  return {
    hook: hookOf(coreTraitsOf(chart)),
    elements: elementDistribution(chart),
    elementLine: elementLineOf(chart),
    months: monthRows(chart),
    chapters: SECTION_ORDER.map((id) => chapterCardOf(id, facts)).filter((c): c is ChapterCardData => !!c && id_ok(c.id)),
  };
}

function id_ok(id: string): boolean {
  return id in CHAPTER_GUIDE;
}
