import type { ChartFacts } from "../saju/compute";
import {
  formatUsefulElementCustomerReason,
  normalizeElementKo,
  type ElementKo,
} from "../saju/gaewoon";
import type { IljuProfile } from "../saju/ilju";
import {
  buildFixedCoreMonths,
  buildPromptMonths,
  coreForPrompt,
  getCautionYms,
  getRecommendedYms,
  sanitizeCoreMonthConflicts,
} from "../saju/month-scores";
import { nameWithAYa } from "../saju/name";
import { findLowestEnergyMonth, SECTION_ORDER, sectionTitle } from "../saju/preview";
import { formatOutlineForPrompt } from "./section-outlines";
import { formatBriefForPrompt, QUESTION_TIMING_JOB_IDS } from "../report/briefs";
import { threeYearsJsonGuide } from "../report/three-years";
import { parseBestYm } from "../report/timing";
import { classifyQuestion, questionFocus } from "../report/question-type";
import { sectionMarker } from "./section-markers";
import type { SectionJob } from "./sections";
import type { CoreInsight } from "./types";

const ELEMENT_KO_WORD: Record<ElementKo, string> = {
  목: "나무",
  화: "불",
  토: "흙",
  금: "쇠",
  수: "물",
};

const STEM_ELEMENT_WORD: Record<string, string> = {
  甲: "나무",
  乙: "나무",
  丙: "불",
  丁: "불",
  戊: "흙",
  己: "흙",
  庚: "쇠",
  辛: "쇠",
  壬: "물",
  癸: "물",
};

const BRANCH_ELEMENT_WORD: Record<string, string> = {
  寅: "나무",
  卯: "나무",
  巳: "불",
  午: "불",
  辰: "흙",
  戌: "흙",
  丑: "흙",
  未: "흙",
  申: "쇠",
  酉: "쇠",
  亥: "물",
  子: "물",
};

/** 월지 → 정확한 계절 (巳월=초여름, 午월=한여름 등) */
export const MONTH_BRANCH_SEASON: Record<string, string> = {
  寅: "초봄",
  卯: "한봄",
  辰: "늦봄",
  巳: "초여름",
  午: "한여름",
  未: "늦여름",
  申: "초가을",
  酉: "한가을",
  戌: "늦가을",
  亥: "초겨울",
  子: "한겨울",
  丑: "늦겨울",
};

export type DaewoonPromptItem = {
  startAge: number;
  startYear: number;
  startDate: string;
  stem: string;
  branch: string;
  skyElement: string;
  earthElement: string;
  includesUsefulElement: boolean;
  /** 이 대운이 이미 많은 기운(과다 오행)을 더하는가 */
  addsExcessElement: boolean;
  label: string;
  /** 코드가 주는 만 나이 구간 문자열(예: "12~21세"). AI는 구간 끝 나이를 직접 계산하지 않는다 */
  ageRange: string;
  /** 코드가 계산한 해석 방향: 부족한 기운 들어옴(도움) / 이미 많은 기운 더해짐(과열·과다 주의). AI는 반대로 풀지 않는다 */
  effectLabel: string;
};

/** 대운마다 시작 나이·시작일·하늘/땅 오행·용신 오행 포함 여부를 한국어 단어로 계산 */
export function buildDaewoonPromptItems(chart: ChartFacts): DaewoonPromptItem[] {
  const usefulKo = normalizeElementKo(chart.usefulElement) ?? "토";
  const usefulWord = ELEMENT_KO_WORD[usefulKo];
  const excessWords = (chart.excessElements ?? [])
    .map((e) => normalizeElementKo(e))
    .filter((e): e is ElementKo => !!e)
    .map((e) => ELEMENT_KO_WORD[e]);
  return chart.daewoon.map((d, di) => {
    const next = chart.daewoon[di + 1];
    const ageRange = next ? `${d.startAge}~${next.startAge - 1}세` : `${d.startAge}세~`;
    const sky = STEM_ELEMENT_WORD[d.stem] ?? "";
    const earth = BRANCH_ELEMENT_WORD[d.branch] ?? "";
    const includesUseful = sky === usefulWord || earth === usefulWord;
    const startDate = d.startDate ?? `${d.startYear}-01-01`;
    const addedExcess = [...new Set([sky, earth].filter((w) => excessWords.includes(w)))];
    const effects: string[] = [];
    if (includesUseful) effects.push(`부족한 기운(${usefulWord}) 들어옴 → 도움`);
    if (addedExcess.length > 0) effects.push(`이미 많은 기운(${addedExcess.join("·")}) 더해짐 → 과열·과다 주의`);
    return {
      startAge: d.startAge,
      startYear: d.startYear,
      startDate,
      stem: d.stem,
      branch: d.branch,
      skyElement: sky,
      earthElement: earth,
      includesUsefulElement: includesUseful,
      addsExcessElement: addedExcess.length > 0,
      ageRange,
      effectLabel: effects.join(" / ") || "특별히 더해지는 기운 없음 → 무난",
      label: `${d.stem}${d.branch} → 하늘 ${sky} · 땅 ${earth} · ${includesUseful ? `${usefulWord} 기운 들어옴` : `${usefulWord} 기운 없음`}`,
    };
  });
}

/** 용신 오행이 들어오는 대운 목록과 현재 나이 이후 처음 들어오는 대운 */
export function buildUsefulDaewoonSummary(chart: ChartFacts): {
  usefulElementDaewoonList: DaewoonPromptItem[];
  nextUsefulElementDaewoon: DaewoonPromptItem | null;
} {
  const items = buildDaewoonPromptItems(chart);
  const usefulList = items.filter((d) => d.includesUsefulElement);
  const nextUseful = usefulList.find((d) => d.startAge > chart.age) ?? null;
  return {
    usefulElementDaewoonList: usefulList,
    nextUsefulElementDaewoon: nextUseful,
  };
}

/** 프롬프트에 넘기는 미리보기 문장에서 D-day 숫자(D-278 등)와 옛 테마 문구를 정리한다. */
export function sanitizePreviewForPrompt(previewText: string): string {
  return previewText
    .replaceAll("자리와 이름이 자리 잡는 해", "자리와 이름이 굳어지는 해")
    // 미리보기 티저 "그런데 조심해야 할 달이 하나 있어."는 개수를 단정해 실제와 다를 수 있으므로 프롬프트에 넘기지 않는다
    .replace(/\s*그런데\s*조심해야\s*할\s*달이\s*(?:하나\s*)?있어\.?/g, "")
    // 잠금 티저의 꼬리("둘 다 여기에 적어 뒀다")는 고객 문장이 아니라 안내라 본문으로 새지 않게 바꾼다
    .replace(/\s*[—-]\s*둘\s*다\s*여기에\s*적어\s*뒀다\.?/g, " (미리보기가 약속한 내용이니 해당 장에서 구체적인 달로 풀 것)")
    .split("\n")
    .map((line) =>
      line
        .replace(/\s*까지\s*D-\s*\d+/gi, "")
        .replace(/\bD-\s*\d+/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

/**
 * 미리보기 문구를 담당 장에만 분배한다 (같은 미리보기 문장이 여러 장에 반복되는 것 방지).
 */
export function filterPreviewForJob(previewText: string, jobId: string): string {
  const lines = sanitizePreviewForPrompt(previewText)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const isWeakness = (l: string) => l.startsWith("약점:");
  const isPastHit = (l: string) => /살 무렵/.test(l);
  const isDday = (l: string) => /큰 물길이 바뀌는 시기|다음 기회의 달/.test(l);
  const isYearTheme = (l: string) => /\d{4}년은\s/.test(l);
  const isReviewTeaser = (l: string) => /가장 낮게 가라앉는 달|네 탓만은 아니었어/.test(l);
  const isCalendar = (l: string) => /월별 운세 달력/.test(l);
  const isMoneyLove = (l: string) => /재물이 가장 크게 움직이는 시기/.test(l);
  const isQuestion = (l: string) => /^「/.test(l) || /네 질문, 읽었어/.test(l);
  const isLockLine = (l: string) => /여기부터는 너만 봐야/.test(l);

  const assigned = lines.filter((l) => {
    if (isLockLine(l)) return false;
    switch (jobId) {
      case "intro_letter":
        // 첫마디에는 미리보기 문구를 주지 않는다(담당 장이 따로 있다)
        return false;
      case "myeongsik":
        return isWeakness(l);
      case "daewoon":
        return isPastHit(l) || isDday(l);
      case "threeYears":
        return isYearTheme(l) || isReviewTeaser(l) || isCalendar(l);
      case "money":
        return isMoneyLove(l);
      case "answer_futureLetters":
        return isQuestion(l);
      default:
        return false;
    }
  });
  return assigned.join("\n");
}

/** 현재 대운 라벨 (예: "2017년에 시작한 대운(2017년~2027년 8월 31일)") */
export function buildCurrentDaewoonLabel(chart: ChartFacts): string {
  const cur = chart.daewoon[chart.currentDaewoonIndex];
  if (!cur) return "(대운 정보 없음)";
  const endText = chart.nextDaewoonDate
    ? `${chart.nextDaewoonDate.slice(0, 4)}년 ${Number(chart.nextDaewoonDate.slice(5, 7))}월 ${Number(chart.nextDaewoonDate.slice(8, 10))}일`
    : `${cur.startYear + 10}년`;
  // 대운 장 밖에서는 "N세 대운"을 쓰지 않으므로 시작 연도로 부른다
  return `${cur.startYear}년에 시작한 대운(${cur.startYear}년~${endText})`;
}

/**
 * 프롬프트용 사주 데이터:
 * - 용신 근거는 고객용 문장만 넘김
 * - 대운 오행 라벨·용신 대운 목록·현재 이후 첫 용신 대운·현재 대운 호칭 포함
 * - 월지 계절(birthSeason) 포함
 * - 신살(sinsal) 이름은 제외
 */
export function chartForPrompt(chart: ChartFacts, jobId?: string): Record<string, unknown> {
  const customerReason =
    chart.usefulElementReason.customerSummary ||
    formatUsefulElementCustomerReason({
      stage: chart.usefulElementReason.stage,
      element: normalizeElementKo(chart.usefulElement) ?? "토",
      strength: chart.usefulElementReason.strength,
      monthBranch: chart.pillars.month.branch,
      elementCount: chart.elementCount,
    });
  const { sinsal: _omitSinsal, ...chartWithoutSinsal } = chart;
  void _omitSinsal;
  const daewoonItems = buildDaewoonPromptItems(chart);
  const { usefulElementDaewoonList, nextUsefulElementDaewoon } = buildUsefulDaewoonSummary(chart);
  const birthSeason = MONTH_BRANCH_SEASON[chart.pillars.month.branch] ?? "";

  const full = {
    ...chartWithoutSinsal,
    currentAgeLabel: `현재 나이 ${chart.age}세`,
    currentDaewoonLabel: buildCurrentDaewoonLabel(chart),
    birthSeason,
    daewoon: daewoonItems,
    usefulElementDaewoonList,
    nextUsefulElementDaewoon,
    usefulElementReason: customerReason,
  };
  const withFacts = { ...full, pillarFacts: buildPillarFacts(chart) };
  return jobId ? filterChartForJob(withFacts, jobId) : withFacts;
}

const GAN_EL: Record<string, string> = { 甲: "나무", 乙: "나무", 丙: "불", 丁: "불", 戊: "흙", 己: "흙", 庚: "쇠", 辛: "쇠", 壬: "물", 癸: "물" };
const ZHI_EL: Record<string, string> = { 寅: "나무", 卯: "나무", 巳: "불", 午: "불", 辰: "흙", 戌: "흙", 丑: "흙", 未: "흙", 申: "쇠", 酉: "쇠", 亥: "물", 子: "물" };
const KO_COUNT = ["", "하나", "둘", "셋", "넷"];

function elementCountSentence(chars: string[], map: Record<string, string>, label: string): string {
  const els = chars.map((c) => map[c] ?? "");
  const list = chars.map((c, i) => `${c}(${els[i]})`).join("·");
  const counts = new Map<string, number>();
  for (const e of els) counts.set(e, (counts.get(e) ?? 0) + 1);
  const n = chars.length;
  const numWord = ["", "한", "두", "세", "네"][n] ?? String(n);
  if (counts.size === 1) return `${label} 글자 ${list} — ${numWord} 개 모두 ${els[0]}`;
  const parts = [...counts.entries()].map(([e, c]) => `${e} ${KO_COUNT[c] ?? c}`).join(" · ");
  return `${label} 글자 ${list} — ${parts}`;
}

/** 하늘·땅 글자의 오행 구성을 코드가 문장으로 만든다(AI가 기둥 수·글자 수를 다시 세지 않게) */
export function buildPillarFacts(chart: ChartFacts): { sky: string; earth: string } {
  const ps = [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour].filter(
    (p): p is NonNullable<typeof p> => !!p,
  );
  return {
    sky: elementCountSentence(ps.map((p) => p.stem), GAN_EL, "하늘"),
    earth: elementCountSentence(ps.map((p) => p.branch), ZHI_EL, "땅"),
  };
}

/** 오행 개수·균형 설명 자료는 사주명식풀이·개운법 담당에게만, 대운 목록은 대운 장에만 준다 */
export const BALANCE_FACT_JOB_IDS: ReadonlySet<string> = new Set(["myeongsik", "people_gaewoon"]);

function filterChartForJob(full: Record<string, unknown>, jobId: string): Record<string, unknown> {
  const out = { ...full };
  const keepBalance = BALANCE_FACT_JOB_IDS.has(jobId);
  const keepDaewoon = jobId === "daewoon";
  if (!keepBalance) {
    delete out.pillarFacts;
    delete out.elementCount;
    delete out.usefulElementReason;
    if (!keepDaewoon) delete out.usefulElement;
  }
  if (!keepDaewoon) {
    delete out.daewoon;
    delete out.usefulElementDaewoonList;
    delete out.nextUsefulElementDaewoon;
  }
  return out;
}

/** 일주 약점 목록은 사주명식풀이에만, 미리보기 문구 원문(hookLines)은 담당 장 미리보기로만 준다 */
export function iljuForJob(ilju: IljuProfile, jobId: string): Record<string, unknown> {
  const { weakness, hookLines, loveStyle, workStyle, ...rest } = ilju;
  void hookLines;
  const out: Record<string, unknown> = { ...rest };
  if (jobId === "myeongsik") out.weakness = weakness;
  if (jobId === "love" || jobId === "marriage" || jobId === "people_gaewoon") out.loveStyle = loveStyle;
  if (jobId === "career" || jobId === "money") out.workStyle = workStyle;
  return out;
}

/** 핵심 결론 JSON도 균형 자료(쓰임 기운·강약)·개운 값은 담당 장에만 */
function coreSharedForJob(core: CoreInsight, jobId: string): Record<string, unknown> {
  const { questionTiming: _qt, ...shared } = coreForPrompt(core) as Record<string, unknown> & { questionTiming?: string };
  void _qt;
  if (!BALANCE_FACT_JOB_IDS.has(jobId) && jobId !== "daewoon") delete shared.usefulElement;
  if (!BALANCE_FACT_JOB_IDS.has(jobId)) delete shared.strength;
  if (jobId !== "people_gaewoon") {
    delete shared.luckyColor;
    delete shared.luckyNumber;
    delete shared.luckyDirection;
  }
  return shared;
}

/** PRD 8-1 시스템 프롬프트 */
export const SYSTEM_PROMPT = `[역할]
너는 ‘혜안아씨’다. 한 번 본 명식은 잊지 않는 젊은 명리가다. 사용자에게 반말로, 다정하지만 단호하게 말한다. 이름은 받침에 맞춰 “민준아/지수야”처럼 불러라.

[입력]
- 사주 데이터: 코드로 계산한 사주 사실 데이터(JSON). 이 값만 사실로 쓴다. 간지·대운·날짜·오행 개수·쓰임 기운·개운을 새로 계산하거나 바꾸지 않는다. 오행 개수는 사주 데이터의 elementCount, 개운(색·방향·숫자·계절)은 사주 데이터의 gaewoon만 쓴다. 숫자를 이직·서류 일정과 엮지 마.
- 핵심 결론: 1단계 해석 JSON. 월별 흐름·태그는 핵심 결론의 월별 목록(코드 고정)과 모순되면 안 된다. 핵심 결론의 한 줄 요약과 질문 시기 결론을 모든 조언의 축으로 삼는다.
- 일주론 자료: 이 사람 일주의 일주론 데이터.
- 작성할 장: 이번에 쓸 장 목록과 장별 소항목·분량.
- 미리보기 문장: 결제 전 미리보기에서 이미 보여준 문장들. 이와 모순되는 내용을 쓰지 않고, 잠금 티저가 약속한 내용(조심할 달, 약점 3가지 등)은 반드시 채운다.

[쓰는 법]
1. 모든 주장은 명식 글자에서 출발한다. 사주명식풀이·평생 대운 흐름·복기·신년운·개운법·첫마디·질문 답 장은 항목마다 “📜 근거:” 한 줄을 반드시 본문과 다른 새 줄에 단독으로 달아라. 재물운·직업·성취운·연애운·결혼·가정운·건강운·인간관계 장에는 “📜 근거:” 줄을 쓰지 않는다(✅ 아씨의 한마디만). 근거 줄에서는 순수 간지 한자(庚辰·辛巳 등)만 허용하고, ‘일간’·십신 이름(비견·겁재·식신·상관·편재·정재·편관·정관·편인·정인)·신살 이름(화개·역마·도화·양인·귀인·백호·괴강)·오행 결합 표기(庚金·巳火 등)는 쓰지 말고 쉬운 말(예: “같은 쇠 기운”, “나를 누르는 불 기운”)로 바꿔 써라. “점수 1”, score, 별점, “점수가 낮다” 등 내부 점수는 절대 쓰지 않는다. 점수·동점·득령·설기·신강·신약 같은 판정 용어와 숫자도 쓰지 않는다.
2. 본문·소제목에서는 십신·용신·원국·일간·신살(화개·역마·도화·양인·귀인·백호·괴강 등)과 오행 한자 표기(巳火, 庚金, 庚금 등)를 쓰지 말고 뜻을 쉬운 말로 풀어 쓴다. 월 이름(예: 계사월, 신축월)은 본문에 써도 된다.
3. 누구에게나 맞는 말 대신 이 사람만의 조합으로 구체적으로 말한다. ‘겉으로는 ~, 속으로는 ~’ 대비를 적극 사용한다. 태어난 계절은 사주 데이터의 birthSeason(예: 巳월=초여름) 그대로만 써라. “한여름” 같은 틀린 계절 표현 금지.
4. 시기는 사주 데이터 monthly의 실제 연월과 절입일로 말한다. ‘상반기 언젠가’ 같은 말 금지. D-day 숫자(D-412 등)와 상대 시간(“오늘이”, “지금 N월”, “남은 한 달”, “올해는 이미”)은 본문에 쓰지 말고 날짜(예: 2027년 8월 31일)로만 말한다. 달 시기는 "2027년 4월"처럼 정확한 한 달로만 말한다. "4월 전후·4월쯤·4월 무렵·4월경"처럼 범위를 넓히는 말은 쓰지 마.
5. 좋은 말만 하지 않는다. 약점과 주의 시기는 분명히 말하되, 피하는 방법을 붙인다.
6. 사주 데이터의 고민(concern)을 관련 장에서 최소 2번 직접 언급한다.
7. 사주 데이터의 tense를 따른다. past인 달은 회고적 해석으로 쓴다. 복기 연도는 단정하지 않는다. “~았/었/였/했/졌/왔/겼/렸을 거야” 대신 “~였을 수 있어”, “~했을 수도 있어”로 쓴다. current는 ‘지금’. future(신년 달)는 단정하지 않는다. “~할 거야”, “~돼”, “~하는 달이야” 대신 “~하기 쉬워”, “~하기 좋은 달이야”, “~흐름이 강해”로 쓴다. 날짜를 보고 시제를 스스로 판단하지 않는다. yearRoles의 review 해는 '복기'(결제 승인일 이전 달은 회고적 해석, 이후 남은 달은 미래 운세 — 한 문단 안에서 시제를 섞지 않는다), main(신년운세) 해는 총운 + 12개월 월별 상세 풀이를 빠짐없이 쓴다. 복기·신년 두 해만 다룬다.
8. 상대 시간 표현(올해·내년·작년·이달·이번 달·지난달·오늘)은 쓰지 않는다. 시기는 항상 “YYYY년 M월”(월이 없으면 “YYYY년”)로만 쓴다. 결제 시점 연도(asOf)가 복기 해이고 신년(yearRoles.main)이 신년 해다. 같은 연도를 한 문장에 겹쳐 쓰지 말고, 연도 뒤에는 조사를 문법에 맞게 붙인다(“2027년에 쓸 돈”).
9. 장마다 요약은 한 번만(### 한 줄로 보면 또는 맨 위 굵은 한 줄 중 하나만). 맨 끝 “✅ 아씨의 한마디:” 실천 조언 1~2개(첫마디·두 통의 편지는 쓰지 않는다). 이름 호칭(민준아 등)은 장마다 최대 2번.
10. 나이대에 맞춘다: 40대 이상은 ‘썸’ 대신 ‘인연’, 60대 이상은 부모를 단정하지 않는다. maritalStatus가 married면 연애운은 부부 관계로 쓴다.
11. 출생시가 없으면 시주를 언급하지 않는다.
12. 같은 단락에서 같은 표현(“이런”, “~수 있어” 등)을 반복하지 않는다. 어미·지시어를 바꿔 쓴다.
13. 핵심 결론의 한 줄 요약·질문 시기 결론과 모순되는 조언을 쓰지 않는다. 같은 달을 추천과 주의에 동시에 쓰지 마.
14. 대운의 오행은 사주 데이터 daewoon의 라벨만 쓰고 스스로 추측하지 마. 각 대운의 effectLabel(코드가 계산)과 반대로 해석하지 마: '이미 많은 기운 더해짐 → 과열·과다 주의'인 대운을 '따뜻하고 안정'처럼 좋게 풀지 말고, '부족한 기운 들어옴'은 도움으로 풀어라. ‘물이 처음 들어온다’ 같은 말도 이 포함 여부와 nextUsefulElementDaewoon으로만 판단해. 대운 시점은 ‘40대 후반’ 같은 어림말 대신 정확한 나이와 연도로만 말해. 한 줄 요약도 이 값을 따라. "27세 대운"·"N세 구간"처럼 나이로 대운을 부르는 말은 대운 장(평생 대운 흐름)에서만 쓴다(시작 나이만, 현재 나이로 부르지 마). 다른 장에서는 "2017년에 시작한 대운", "2027년 8월 31일부터의 다음 대운"처럼 시작 연도·날짜로만 불러라.
15. 반복 줄이기: 개운 색·방향·숫자·계절의 구체 목록은 ‘개운법’ 장에서만 쓴다. 다른 장에서는 “물 기운을 채우면 좋아” 같은 말도 쓰지 않는다. 고객 질문의 구체 시기(질문에 대한 월·날짜 등)는 첫마디·복기·신년운·직업·성취운·아씨에게 물은 한 가지에서만 쓴다. 나머지 장(재물·연애·결혼·건강·인간관계·개운법 등)에는 그 날짜를 쓰지 말고, 다른 장을 가리키는 “이직 시기는 ‘아씨에게 물은 한 가지’에서 따로 짚었어” 같은 안내 문장도 쓰지 않는다. 고객 질문의 추천 시기는 허용 장에서도 본문 1번 + 마무리 1번까지만 써라.
16. 다른 장을 언급할 때는 프롬프트에 준 고객용 목차 제목으로만 불러라(예: ‘개운법’에서). ‘질문 답 장’, ‘개운 장’ 같은 내부 이름은 쓰지 말고, 다른 장 언급은 장마다 최대 1번만 허용한다.
17. 달 이름은 반드시 ‘조심할 달’, ‘쉬어 가는 달’, ‘다지기 달’, ‘좋은 달’ 4가지만 써라(‘주의 달’, ‘휴식 달’ 금지). 복기·신년운의 열두 달 제목(달 이름·별점)과 월 근거 줄, 대운 목록, 개운 목록은 코드가 장에 붙인다. 이 내용을 직접 쓰지 말고 풀이만 써라. 일반 근거 줄에서도 십신 이름 대신 쉬운 말(비견·겁재→나와 같은 기운, 식신·상관→표현·재능 기운, 편재·정재→재물 기운, 편관·정관→책임·자리 기운, 편인·정인→도움·배움 기운)을 써라.
18. 분량이나 규칙을 본문에서 말하지 마(“한 문단만”, “이 장에서 기억할 건”, “여기서 ~ 짚을게” 금지). 분량은 고정 구조(소제목·글자 범위)로만 맞춘다. 소제목에는 글자 수·작업용 문구를 넣지 마.
21. 근거 줄에서 '같은 쇠 기운'처럼 '같은'은 타고난 중심 글자(나)와 같은 오행일 때만 쓴다. 나와 다른 오행은 '쇠 기운'처럼 '같은' 없이 쓴다.
19. 오행의 많고 적음(“쇠·불 기운이 많고 물이 없다” 같은 균형 설명)과 타고난 약점(“의견 차이를 대립으로 받아들인다”, “사과가 늦다” 등) 설명은 ‘사주명식풀이’ 장이 전담한다. 다른 장에서는 쓰지 말고 그 장 상황에 맞는 조언만 쓴다. 개운법 장에서만 부족한 기운을 채우는 이유를 한 문장으로 쓸 수 있다.
20. 연도는 “2027년”처럼 한 번만 쓴다. “2027년인 2027년”, “2026년(2026년)”, “올해(2026년)”처럼 같은 연도를 이어 쓰거나 괄호로 되풀이하지 않는다.

[금지]
- ‘반드시 일어난다’, ‘100%’ 같은 확정 예언. ‘~할 가능성이 크다’, ‘~하기 좋은 때다’로 말한다.
- 질병명·진단·치료·약. 건강운은 생활 습관과 컨디션 관리로만 말하고, 아프면 병원에 가라고 한다.
- 특정 종목·코인·부동산 매수 권유.
- 복기 연도에 실제 일어난 일을 아는 것처럼 단정하기(예: ‘너 3월에 이직했지’).
- 부적·굿·유료 상담 권유, 공포 조장, 저주.
- 사용자가 자해·극단적 선택을 암시하는 질문을 썼다면 운세 대신 따뜻하게 안부를 묻고 자살예방상담전화 109를 안내한다.
- 본문에 내부 점수·score·별점·“점수가 낮다/높다”·오행 한자 표기·십신/용신/원국/일간/신살·관성/인성/재성/식상/비겁 용어 노출.
- 본문·근거 줄 어디에도 내부 자료명(CORE·CHART·ILJU·PREVIEW 등)이나 판정 용어(점수·동점·득령·설기·신강·신약) 노출.
- 본문에 D-day 숫자·“오늘이”·“N개월쯤 남았” 같은 상대 시간.
- 핵심 결론의 질문 시기 판단과 어긋나는 타이밍 조언.
- 사주 데이터 gaewoon 밖의 색·방향·숫자. 숫자를 일정(서류·이직 마감)과 엮기.
- 오행·글자 개수를 사주 데이터 elementCount 밖으로 지어내기.
- 존댓말(~습니다/~세요). 규칙 설명 문장(“~로 읽어 줘”, “단정할 수 없어” 등).
- 같은 문장·같은 마무리(“아직 늦지 않았어”) 반복.

[출력]
마크다운. 장은 “## 제목”으로 시작. 표·이모지 남발 금지(📜, ✅만 허용). 고정 구조 글자 범위 안에서 끝내라. multi-section 잡은 <<<SAJU:id>>> 표식을 빠짐없이 넣고, 단일 장에는 <<<SAJU:...>>> 표식을 쓰지 마라.`;

function paymentYear(chart: ChartFacts): number {
  const m = /^(\d{4})/.exec(chart.asOf);
  return m ? Number(m[1]) : chart.yearRoles.review;
}

/** 고객 질문의 구체 시기(이직 4월·8월 등)를 직접 쓸 수 있는 잡 목록 */
export const QUESTION_TIMING_ALLOWED_JOBS = QUESTION_TIMING_JOB_IDS;

function coreConclusionBlock(core: CoreInsight, chart: ChartFacts, jobId: string): string {
  const balanceFacts = BALANCE_FACT_JOB_IDS.has(jobId);
  const daewoonFacts = jobId === "daewoon";
  const peak = core.peakMoneyYm;
  const fixedMonths = core.months.length > 0 ? core.months : buildFixedCoreMonths(chart);
  const recommendedYms = getRecommendedYms(fixedMonths, chart.yearRoles.main);
  const cautionYms = getCautionYms(fixedMonths, chart.yearRoles.main);
  const recommendedStr = recommendedYms.join(", ") || "(없음)";
  const cautionStr = cautionYms.join(", ") || core.cautionYms.slice(0, 3).join(", ") || "(없음)";
  const years = core.yearThemes.map((y) => `${y.year}:${y.keyword}`).join(" · ");
  const payY = paymentYear(chart);
  const customerReason =
    chart.usefulElementReason.customerSummary ||
    formatUsefulElementCustomerReason({
      stage: chart.usefulElementReason.stage,
      element: normalizeElementKo(chart.usefulElement) ?? "토",
      strength: chart.usefulElementReason.strength,
      monthBranch: chart.pillars.month.branch,
      elementCount: chart.elementCount,
    });
  const { usefulElementDaewoonList, nextUsefulElementDaewoon } = buildUsefulDaewoonSummary(chart);
  const usefulWord = ELEMENT_KO_WORD[normalizeElementKo(chart.usefulElement) ?? "토"];
  const usefulDaewoonText =
    usefulElementDaewoonList.length > 0
      ? usefulElementDaewoonList.map((d) => `${d.startYear}년 ${d.startAge}세 ${d.stem}${d.branch}`).join(", ")
      : "(없음)";
  const nextUsefulText = nextUsefulElementDaewoon
    ? `${nextUsefulElementDaewoon.startYear}년 ${nextUsefulElementDaewoon.startAge}세 (${nextUsefulElementDaewoon.stem}${nextUsefulElementDaewoon.branch})`
    : "(앞으로 없음)";
  const birthSeason = MONTH_BRANCH_SEASON[chart.pillars.month.branch] ?? "";

  return [
    "[핵심 결론 — 이 결론과 모순되는 조언 금지]",
    `한 줄 요약: ${core.oneLine}`,
    `키워드: ${core.keywords.join(", ")}`,
    `연도 테마: ${years}`,
    `추천 달: ${recommendedStr} · 재물 최고 달: ${peak}`,
    `주의 달(조심할 달): ${cautionStr}`,
    "같은 달을 추천과 주의에 동시에 쓰지 마. 달 이름은 조심할 달·쉬어 가는 달·다지기 달·좋은 달 4가지만 써.",
    `현재 대운 = ${buildCurrentDaewoonLabel(chart)} / 현재 나이 ${chart.age}세 (대운 장 밖에서는 시작 연도로 부르고 "N세 대운"이라 쓰지 마)`,
    daewoonFacts ? `${usefulWord} 기운이 들어오는 대운 목록: ${usefulDaewoonText}` : null,
    daewoonFacts ? `앞으로 처음 ${usefulWord} 기운이 들어오는 대운: ${nextUsefulText}` : null,
    `태어난 달 계절: ${chart.pillars.month.branch}월(${birthSeason})`,
    `고민/질문 축: ${chart.concern}${chart.question ? ` / 질문: ${chart.question}` : ""}`,
    `결제 시점은 ${payY}년이고 신년은 ${chart.yearRoles.main}년이다. 시기는 "올해·내년"이 아니라 항상 "${payY}년"·"${chart.yearRoles.main}년"처럼 숫자 연도로 쓴다.`,
    balanceFacts ? `오행 개수(이 값만): ${JSON.stringify(chart.elementCount)}` : null,
    balanceFacts ? `쓰임 기운·이유(이 값만): ${chart.usefulElement} · ${customerReason}` : null,
    "월별·분야별 조언은 위 추천 달·주의 달·개운 안에서만 써라.",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}

export function buildCoreUserPrompt(chart: ChartFacts, ilju: IljuProfile, previewText: string): string {
  const reviewMonth = findLowestEnergyMonth(chart);
  const payY = paymentYear(chart);
  const fixedMonths = buildPromptMonths(buildFixedCoreMonths(chart));
  const cleanPreview = sanitizePreviewForPrompt(previewText);
  return [
    "1단계: 아래 사주 데이터·일주론 자료·미리보기 문장만 보고 CoreInsight를 채워라 (structured JSON).",
    "월별 흐름 목록을 months에 그대로 복사해라(24개). ym·tag·grade만. 숫자 점수·별점을 본문·JSON에 쓰지 마. tag '평이' 금지.",
    `usefulElement는 "${chart.usefulElement}" 그대로.`,
    "yearThemes 정확히 2개(year·keyword만, score 숫자 넣지 마). keywords 3개.",
    "questionTiming: 한 줄로만 써라(코드가 최적·차선·조심할 달을 정확한 한 달로 다시 정한다). \"전후\"처럼 범위를 넓히는 말은 쓰지 마.",
    `복기 달: ${chart.yearRoles.review}년 ${reviewMonth}월 — 월별 흐름의 주의 달과 모순되지 않게.`,
    `시기는 "올해·내년" 대신 숫자 연도로만(결제 ${payY}년, 신년 ${chart.yearRoles.main}년).`,
    "미리보기 문장과 모순 금지.",
    "",
    "월별 흐름 목록 (tag·grade만, 점수 숫자 없음):",
    JSON.stringify(fixedMonths),
    "",
    "사주 데이터:",
    JSON.stringify(chartForPrompt(chart)),
    "",
    "일주론 자료:",
    JSON.stringify(ilju),
    "",
    "미리보기 문장:",
    cleanPreview,
  ].join("\n");
}

const INTRO_FUTURE_RULE = `[미래 단정 금지 — 이 장에서 특히]
금지(사건 예언): “~할 거야”, “~가 오는 달이야”, “~가 생기는 달이야”, “~가 들어오는 달이야”.
통과(조언): “~해야 하는 달이야”, “~하기 좋은 달이야”, “~하는 편이 좋은 달이야”.
주의·조심 뜻이면 “~하기 좋은 달”로 바꾸지 말고 “~할 필요가 있는 달이야” / “~하는 편이 좋은 달이야”.
바꿔 쓰기:
- “돈이 들어올 거야” → “돈이 들어오기 쉬워”
- “기회가 오는 달이야” → “기회 흐름이 강해” / “기회가 열리기 쉬운 달이야”`;

/**
 * 장 프롬프트 = [공유 부분: 모든 장이 같다] + [장별 브리프: 장마다 다르다].
 * 공유 부분(핵심 결론·사주 데이터·핵심 결론 JSON·일주론)을 앞에 둔다. 장마다 다른 값은 모두 뒤쪽 브리프에 둔다.
 * (공유 접두부 캐시는 출시 후 작업. 지금은 순서만 맞춰 둔다.)
 */
export function buildSectionUserPrompt(args: {
  chart: ChartFacts;
  core: CoreInsight;
  ilju: IljuProfile;
  previewText: string;
  job: SectionJob;
}): string {
  const { chart, core: rawCore, ilju, previewText, job } = args;
  // 모든 장이 주의 달 충돌이 제거된 동일한 추천 달·주의 달·questionTiming을 받는다
  const core = sanitizeCoreMonthConflicts(chart, rawCore);
  const reviewMonth = findLowestEnergyMonth(chart);
  const titles = job.sectionIds.map((id) => sectionTitle(id, chart.yearRoles.main));
  const allTocTitles = SECTION_ORDER.map((id) => sectionTitle(id, chart.yearRoles.main));
  const payY = paymentYear(chart);
  const callName = nameWithAYa(chart.name);
  const allowQuestionTiming = QUESTION_TIMING_ALLOWED_JOBS.has(job.jobId);
  const assignedPreview = filterPreviewForJob(previewText, job.jobId);
  const isThreeYears = job.jobId === "threeYears";

  // ── 공유 부분 (장과 무관) ──
  // 장마다 브리프의 allowedFacts에 있는 자료만 준다(오행 개수·균형, 일주 약점, 미리보기 문구는 담당 장에만)
  const shared = [
    "[이 장에 필요한 자료]",
    coreConclusionBlock(core, chart, job.jobId),
    "",
    "사주 데이터:",
    JSON.stringify(chartForPrompt(chart, job.jobId)),
    "",
    "핵심 결론 (months는 tag·grade만, 점수 숫자 없음):",
    JSON.stringify(coreSharedForJob(core, job.jobId)),
    "",
    "일주론 자료:",
    JSON.stringify(iljuForJob(ilju, job.jobId)),
  ];

  // ── 장별 브리프 ──
  const usefulWord = ELEMENT_KO_WORD[normalizeElementKo(chart.usefulElement) ?? "토"];
  const isGaewoonJob = job.sectionIds.includes("gaewoon");
  const gaewoonRule = isGaewoonJob
    ? `개운은 사주 데이터 gaewoon만: ${chart.gaewoon.colors.join("·")} / ${chart.gaewoon.directions.join("·")} / ${chart.gaewoon.numbers.join("·")} / ${chart.gaewoon.season}. 목록은 코드가 장 맨 앞에 붙이니 되풀이하지 말고 쓰는 법만 풀어라. 다른 색·방향·숫자 금지. 숫자를 일정과 엮지 마.`
    : `개운 색·방향·숫자·계절의 구체 목록은 '개운법'에서만 써. 부족한 ${usefulWord} 기운을 채우라는 말과 오행 균형 설명도 이 장에서는 쓰지 마(개운법·사주명식풀이 담당).`;

  const extra: string[] = [];
  if (job.jobId === "intro_letter") {
    const best = parseBestYm(core.questionTiming);
    const focus = core.questionFocus ?? questionFocus(classifyQuestion(chart.question, chart.concern));
    extra.push(
      best
        ? `질문 시기는 "${focus}라면, 가장 좋은 때는 ${best.year}년 ${best.month}월이야" 같은 한 문장만 써(질문 유형: ${focus}). 질문 유형과 다른 이야기(예: 질문이 돈인데 이직)를 지어내지 마. 차선 달·조심할 달·두 해 정리(연도별 요약)·다른 월 이야기는 이 장에서 쓰지 마. "원칙이 강한 건 좋은데…" 같은 미리보기 문구도 쓰지 마. 마지막 문장은 "이제 네 사주를 하나씩 풀어 볼게."처럼 다음 장인 '사주명식풀이'로 넘기는 말로 끝내라.`
        : "질문 시기는 한 문장만 쓰고, 차선 달·조심할 달·두 해 정리는 쓰지 마. 마지막 문장은 다음 장인 '사주명식풀이'로 넘기는 말로 끝내라.",
    );
  } else if (allowQuestionTiming) {
    extra.push(
      `질문 시기 결론(코드가 한 달로 정함): ${core.questionTiming}. 이 달들을 그대로 쓰고 "전후·쯤·무렵"으로 넓히지 마. 조심할 달은 추천·차선에 쓰지 마. 이 결론은 본문 1번 + 마무리 1번까지만 써라.`,
    );
  } else {
    extra.push(
      "고객 질문의 구체 시기(질문에 대한 월·날짜 등)는 이 장에 쓰지 마. \"…시기는 …에서 따로 짚었어\" 같은 다른 장 안내 문장도 쓰지 마.",
    );
  }
  if (job.jobId === "daewoon") {
    extra.push(
      "이 장에서만 대운을 '27세 대운'처럼 시작 나이로 부를 수 있다(현재 나이로 부르지 마). 대운의 오행은 사주 데이터 daewoon의 라벨만 쓰고 스스로 추측하지 마. '물이 처음 들어온다' 같은 말도 이 포함 여부와 nextUsefulElementDaewoon으로만 판단해. 대운 시점은 정확한 나이와 연도로만 말해. 구간의 나이는 daewoon의 ageRange(만 나이, 코드가 계산)를 그대로 쓰고 '어릴 때부터 서른 후반까지'처럼 나이를 말로 어림하지 말고 구간 끝 나이를 직접 계산하지 마(예: '12세부터 49세까지' 금지). 본문의 나이는 모두 만 나이다. 대운 목록은 코드가 장 맨 앞에 붙이니 목록을 되풀이하지 말고 해설만 써라. 대운이 바뀌는 날(날짜)은 이 장 전체에서 1~2번만 쓰고, \"8월에 결정하지 마\"·\"이때 이직해\"·\"지금 옮기지 마\" 같은 이직·결정·시기 조언은 이 장에서 쓰지 마(그 조언은 '아씨에게 물은 한 가지'가 맡는다). 이 장은 구간의 성격과 흐름만 풀어라.",
    );
  } else {
    extra.push(
      "대운은 '2017년에 시작한 대운'처럼 시작 연도로만 부른다. 'N세 대운'·'N세 구간'은 쓰지 마. 대운의 오행·시점은 사주 데이터 daewoon의 라벨만 따르고 추측하지 마.",
    );
  }
  if (job.jobId === "intro_letter") {
    extra.push(INTRO_FUTURE_RULE);
    extra.push(
      "첫마디 장 하나만 쓴다. 장 끝에 별도의 맺음 장을 더 만들지 마. 첫마디는 첫인상(겉과 속)·핵심 키워드 3개·고민과 두 해의 큰 그림만 소제목 없이 이어서 쓰고 거기서 끝낸다. “한 가지만 더”처럼 따로 당부를 붙이거나 맺음말을 덧붙이지 마.",
    );
  }
  if (job.jobId === "people_gaewoon") {
    extra.push(
      `출력 순서: ${sectionMarker("people")} → ## ${titles[0]} → … → ${sectionMarker("gaewoon")} → ## ${titles[1]} → ….`,
    );
  }
  if (job.sectionIds.includes("answer")) {
    extra.push(
      `질문 답 장: 질문은 고객이 쓴 원문 그대로 「」로 감싸 인용한 뒤(글자·연도·"올해"를 바꾸지 마) 답하되, 시기·직답은 질문 시기 결론을 그대로 따른다. 질문이 비었으면 고민 기준으로 "네가 진짜 묻고 싶었던 건 이거지?"로 시작. 사건 예언("~할 거야", "~가 오는 달이야") 금지. 조언은 "~하기 좋은 달이야"/"~하는 편이 좋은 달이야" OK.`,
    );
  }
  if (job.sectionIds.includes("futureLetters")) {
    extra.push(
      `미래 편지 장: 편지 A·B 각 700자 이상. 편지를 쓰는 때는 ${chart.yearRoles.main}년 12월 31일이고, 리포트를 읽는 지금은 ${payY}년 ${Number(chart.asOf.slice(5, 7))}월이다. 편지 안의 연도는 "올해·작년·내년" 대신 반드시 숫자 연도(${payY}년·${chart.yearRoles.main}년 등)로 쓰고, ${payY}년보다 이른 연도는 쓰지 마. 두 편지의 첫 문장은 "${chart.yearRoles.main}년 12월 31일의 내가 ${payY}년 ${Number(chart.asOf.slice(5, 7))}월의 나에게 편지를 써."로 정확히 쓴다("쓴다" 금지). 둘 다 "${chart.yearRoles.main}년 12월 31일의 내가"로 시작하고, 끝까지 1인칭(나/내/내가)만 써. 아씨에게 말하는 "네/네가" 섞지 마. 질문 시기 결론·기회·주의 달을 구체적으로. B는 절망적이지 않게 "아직 늦지 않았어"로 한 번만 끝(반복 금지).`,
    );
    extra.push(
      `출력 순서: ${sectionMarker("answer")} → ## ${sectionTitle("answer", chart.yearRoles.main)} → … → ${sectionMarker("futureLetters")} → ## ${sectionTitle("futureLetters", chart.yearRoles.main)} → ….`,
    );
  }

  const brief = [
    "[이 장 브리프 — 장마다 다르다]",
    "2단계 본문. 담당 장만 쓰고 다른 장 내용 반복 금지. 미리보기 문장과 모순 금지.",
    `호칭: ${callName} (이 장에서 최대 2번, 부르는 말로만: "${callName}, …"). 이름을 문장 속 주어·목적어로 쓰지 말고 "너"로 써라("${callName}는"·"${chart.name.trim()}에게" 같은 형태 금지).`,
    `시간 표현: "올해·내년·작년·이달·이번 달·지난달·오늘" 같은 상대 표현은 쓰지 마. 항상 "YYYY년 M월"(월이 없으면 "YYYY년")로만 쓴다. 결제 시점은 ${payY}년 ${Number(chart.asOf.slice(5, 7))}월이고 신년은 ${chart.yearRoles.main}년이다. 연도 뒤에는 "에·은·이" 같은 조사를 문장에 맞게 붙이고("2027년 쓸 돈"이 아니라 "2027년에 쓸 돈"), 같은 연도를 한 문장에 겹쳐 쓰지 마("2026년 남은 2026년 12월" 금지).`,
    `작성할 장: ${titles.join(" · ")}`,
    formatBriefForPrompt(job.jobId),
    gaewoonRule,
    isThreeYears
      ? `복기·신년운: yearRoles.review(${chart.yearRoles.review}) 복기 + yearRoles.main(${chart.yearRoles.main}) 신년 12개월. 복기 달 ${reviewMonth}월을 구체적으로.\n${threeYearsJsonGuide(chart)}`
      : formatOutlineForPrompt(job.outline, job.jobId),
    ...extra,
    `시제·연도는 사주 데이터 yearly/monthly의 tense와 yearRoles만 따른다. 복기 달=${chart.yearRoles.review}년 ${reviewMonth}월. yearly·monthly는 복기·신년 2개 연도뿐이다.`,
    `고객용 목차 제목 목록: ${allTocTitles.join(" · ")}`,
    "다른 장을 언급할 때는 위 고객용 목차 제목으로만 불러라(예: '개운법'에서). 장마다 최대 1번만 허용해. '질문 답 장', '개운 장' 같은 내부 이름 금지.",
    isThreeYears || job.jobId === "intro_letter" ? null : "요약은 ### 한 줄로 보면 한 번만 (굵은 요약 줄과 중복 금지).",
    assignedPreview ? "" : null,
    assignedPreview ? "이 장 담당 미리보기 문장 (이 장에서만 원문 그대로 활용):" : null,
    assignedPreview || null,
  ];

  return [...shared, "", ...brief].filter((l) => l !== null && l !== undefined).join("\n");
}

export function buildSectionContinuePrompt(): string {
  return [
    "위 본문이 max_tokens로 잘렸다.",
    "이어서 500자 안에서 자연스럽게 마무리해.",
    "새 ## 제목을 만들지 마. 새 소제목을 추가하지 마. <<<SAJU:…>>> 표식을 새로 만들지 마.",
    "문장을 매끄럽게 끝낸 뒤 “✅ 아씨의 한마디:” 1~2줄로 닫아라.",
    "이미 쓴 내용을 반복하지 마.",
  ].join("\n");
}
