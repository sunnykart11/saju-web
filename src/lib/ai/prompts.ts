import { introPrefixOf } from "../saju/first-words-bank";
import { maritalGuideLines } from "../report/marital-guide";
import { timelineLines } from "../report/timeline";
import { parseQuestionIntent } from "../report/question-intent";
import type { ChartFacts } from "../saju/compute";
import {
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
import { formatOutlineForPrompt, outlineFor } from "./section-outlines";
import { formatBriefForPrompt } from "../report/briefs";
import { monthJobs, plannedMonthJobs, topicJobs } from "../report/topic-policy";
import { formatMaterialsForPrompt } from "../report/materials";
import { daewoonGrades } from "../report/daewoon-grade";
import { buildTimingPlan } from "../report/timing-plan";
import { threeYearsJsonGuide } from "../report/three-years";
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
  /** 엔진 용신 등급(천간·지지) 기준 평가. AI는 이 평가와 반대로 풀지 않는다(음수 대운을 안정·무난이라 쓰지 않는다) */
  gradeLabel: string;
};

/** 대운마다 시작 나이·시작일·하늘/땅 오행·용신 오행 포함 여부를 한국어 단어로 계산 */
export function buildDaewoonPromptItems(chart: ChartFacts): DaewoonPromptItem[] {
  const usefulKo = normalizeElementKo(chart.usefulElement) ?? "토";
  const usefulWord = ELEMENT_KO_WORD[usefulKo];
  const excessWords = (chart.excessElements ?? [])
    .map((e) => normalizeElementKo(e))
    .filter((e): e is ElementKo => !!e)
    .map((e) => ELEMENT_KO_WORD[e]);
  const grades = daewoonGrades(chart);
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
      effectLabel: effects.join(" / ") || "특별히 더해지는 기운 없음",
      gradeLabel: grades[di]?.label ?? "큰 영향 없이 이어지는 구간",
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
  const isPastHit = (l: string) => /살 무렵|세가 되는 해/.test(l);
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
export function buildCurrentDaewoonLabel(chart: ChartFacts, yearsOnly = false): string {
  const cur = chart.daewoon[chart.currentDaewoonIndex];
  if (!cur) return "(대운 정보 없음)";
  const endText = yearsOnly
    ? `${chart.nextDaewoonDate ? chart.nextDaewoonDate.slice(0, 4) : cur.startYear + 10}년`
    : chart.nextDaewoonDate
    ? `${chart.nextDaewoonDate.slice(0, 4)}년 ${Number(chart.nextDaewoonDate.slice(5, 7))}월 ${Number(chart.nextDaewoonDate.slice(8, 10))}일`
    : `${cur.startYear + 10}년`;
  // 대운 장 밖에서는 "N세 대운"을 쓰지 않으므로 시작 연도로 부른다
  return `${cur.startYear}년에 시작한 대운(${cur.startYear}년~${endText})`;
}

/**
 * 프롬프트용 사주 데이터 — 사실만 준다(원국 표·대운 목록·월건·시제).
 * 십신·신살·오행 개수·일주 프로필·용신 근거 같은 해석 재료는 여기 없다(장별 근거 재료로 따로 넘긴다).
 * jobId가 없으면(1단계 core) 대운·연월운까지 전부, 있으면 그 장에 필요한 사실만.
 */
export function chartForPrompt(chart: ChartFacts, jobId?: string): Record<string, unknown> {
  const p = chart.pillars;
  const pillar = (x: NonNullable<typeof p.year> | null) =>
    x ? { ganji: `${x.stem}${x.branch}`, ko: `${x.stemKo}${x.branchKo}`, element: x.element } : null;
  // 달·질문 주제는 허용된 장에만 넘긴다(허용 장 규칙은 report/topic-policy.ts)
  const monthOk = !jobId || monthJobs(chart).has(jobId);
  const topicOk = !jobId || topicJobs(chart).has(jobId);
  const out: Record<string, unknown> = {
    gender: chart.gender,
    currentAgeLabel: `지금 만 ${chart.age}세`,
    birthTimeKnown: chart.birthTimeKnown,
    ...(monthOk ? { asOf: chart.asOf } : { paymentYear: paymentYear(chart) }),
    yearRoles: chart.yearRoles,
    pillars: { year: pillar(p.year), month: pillar(p.month), day: pillar(p.day), hour: pillar(p.hour) },
    birthSeason: MONTH_BRANCH_SEASON[p.month.branch] ?? "",
    currentDaewoonLabel: buildCurrentDaewoonLabel(chart, !monthOk),
    ...(topicOk ? { concern: chart.concern, question: chart.question } : {}),
    maritalStatus: chart.maritalStatus,
    // 자녀 유무: yes일 때만 자녀를 전제로 쓴다(unknown·no는 단정 금지)
    children: chart.children ?? "unknown",
  };
  if (!jobId || jobId === "daewoon") {
    const { usefulElementDaewoonList, nextUsefulElementDaewoon } = buildUsefulDaewoonSummary(chart);
    // 달을 쓸 수 없는 장에는 대운 시작일(월·일)을 넘기지 않고 시작 연도만 준다
    const items = buildDaewoonPromptItems(chart).map((d) => (monthOk ? d : (({ startDate: _s, ...rest }) => (void _s, rest))(d)));
    out.daewoon = items;
    out.usefulElementDaewoonList = monthOk ? usefulElementDaewoonList : usefulElementDaewoonList.map(({ startDate: _s, ...rest }) => (void _s, rest));
    out.nextUsefulElementDaewoon = monthOk || !nextUsefulElementDaewoon ? nextUsefulElementDaewoon : (({ startDate: _s, ...rest }) => (void _s, rest))(nextUsefulElementDaewoon);
    if (monthOk) out.nextDaewoonDate = chart.nextDaewoonDate;
    else if (chart.nextDaewoonDate) out.nextDaewoonYear = Number(chart.nextDaewoonDate.slice(0, 4));
  }
  if (!jobId || jobId === "threeYears") {
    out.yearly = chart.yearly.map((y) => ({ year: y.year, ganji: `${y.stem}${y.branch}`, tense: y.tense }));
    out.monthly = chart.monthly.map((m) => ({ ym: m.ym, jieqiDate: m.jieqiDate, ganji: `${m.stem}${m.branch}`, tense: m.tense }));
  }
  if (!jobId || jobId === "people_gaewoon") {
    out.usefulElement = chart.usefulElement;
    out.gaewoon = chart.gaewoon;
  }
  if (!jobId) {
    out.usefulElementReason = chart.usefulElementReason.customerSummary;
    out.elementCount = chart.elementCount;
  }
  return out;
}

/** 오행 균형 설명을 맡는 잡(후처리 balance.ts와 같은 기준) */
export const BALANCE_FACT_JOB_IDS: ReadonlySet<string> = new Set(["myeongsik", "people_gaewoon"]);

/** 장 프롬프트에 넘기는 핵심 결론 JSON — 월별 이름·별점은 신년운 장만, 나머지는 추천·주의 달만 */
function coreSharedForJob(core: CoreInsight, jobId: string, chart: ChartFacts): Record<string, unknown> {
  // 결제일 이전(지난·진행 중) 달은 앞으로 조심할 달이 아니다: 지난 조심할 달은 따로 표시해 과거형으로만 쓰게 한다
  const future = new Set(chart.monthly.filter((m) => m.tense === "future").map((m) => m.ym));
  const shared: Record<string, unknown> = {
    peakMoneyYm: core.peakMoneyYm,
    cautionYms: core.cautionYms.filter((ym) => future.has(ym) || !chart.monthly.some((m) => m.ym === ym)),
    pastCautionYms: core.cautionYms.filter((ym) => !future.has(ym) && chart.monthly.some((m) => m.ym === ym)),
  };
  if (jobId === "threeYears") shared.months = coreForPrompt(core).months;
  return shared;
}

/** PRD 8-1 시스템 프롬프트 */
export const SYSTEM_PROMPT = `[역할]
너는 ‘혜안아씨’다. 한 번 본 명식은 잊지 않는 젊은 명리가다. 사용자에게 반말로, 다정하지만 단호하게 말한다. 이름은 받침에 맞춰 “민준아/지수야”처럼 불러라.

[입력]
- 사주 데이터: 코드로 계산한 사주 사실 데이터(JSON). 이 값만 사실로 쓴다. 간지·대운·날짜·오행 개수·쓰임 기운·개운을 새로 계산하거나 바꾸지 않는다. 오행 개수는 사주 데이터의 elementCount, 개운(색·방향·숫자·계절)은 사주 데이터의 gaewoon만 쓴다. 숫자를 이직·서류 일정과 엮지 마.
- 핵심 결론: 1단계 해석 JSON. 월별 흐름·태그는 핵심 결론의 월별 목록(코드 고정)과 모순되면 안 된다. 핵심 결론의 한 줄 요약과 질문 시기 결론을 모든 조언의 축으로 삼는다.
- 근거 재료: 해석 엔진(코드)이 계산한 이 장의 근거 목록(강도 순). 어느 자리의 어떤 글자가 무엇과 어떤 관계인지가 쉬운 말로 적혀 있다. 모든 해석은 이 근거를 딛고 서고, 근거에 없는 성격 묘사·덕담은 쓰지 않는다.
- 작성할 장: 이번에 쓸 장 목록과 장별 소항목·분량.
- 미리보기 문장: 결제 전 미리보기에서 이미 보여준 문장들. 이와 모순되는 내용을 쓰지 않고, 잠금 티저가 약속한 내용(조심할 달, 약점 3가지 등)은 반드시 채운다.

[쓰는 법]
1. 모든 주장은 명식 글자에서 출발한다. 평생 대운 흐름·복기·신년운·개운법·첫마디·질문 답 장은 항목마다 “📜 근거:” 한 줄을 반드시 본문과 다른 새 줄에 단독으로 달고, 사주명식풀이는 소제목마다 달지 말고 장 끝(✅ 한마디 바로 앞)에 한 줄만 단다. 재물운·직업·성취운·연애운·결혼·가정운·건강운·인간관계 장에는 “📜 근거:” 줄을 쓰지 않는다(✅ 아씨의 한마디만). 근거 줄에서는 순수 간지 한자(庚辰·辛巳 등)만 허용하고, ‘일간’·십신 이름(비견·겁재·식신·상관·편재·정재·편관·정관·편인·정인)·신살 이름(화개·역마·도화·양인·귀인·백호·괴강)·오행 결합 표기(庚金·巳火 등)는 쓰지 말고 쉬운 말(예: “같은 쇠 기운”, “나를 누르는 불 기운”)로 바꿔 써라. “점수 1”, score, 별점, “점수가 낮다” 등 내부 점수는 절대 쓰지 않는다. 점수·동점·득령·설기·신강·신약 같은 판정 용어와 숫자도 쓰지 않는다.
2. 본문·소제목에서는 용신·원국·일간·십성 묶음(관성·인성·재성·식상·비겁)·구조 이름(재다신약·관인상생 등)·합충형 한자어(합·충·형·삼합·삼형)와 오행 한자 표기(巳火, 庚金, 庚금 등)를 쓰지 말고 뜻을 쉬운 말로 풀어 쓴다(예: “돈 기운이 내 힘보다 큰 구조”, “서로 부딪힌다·끌어당긴다·엉킨다”). 십신 이름(비견~정인)은 쓰지 않아도 되고, 쓴다면 쉬운 말 뒤 괄호 안에만 쓴다(“꾸준히 쌓는 돈(정재)”). 도화·역마·화개·천을귀인·문창귀인은 근거 재료에 있을 때만 쓰고(양인·괴강은 근거에 조건부로 있을 때만) 처음 나올 때 한 문장으로 쉽게 풀어 준다. 백호·공망은 쓰지 않는다. 월 이름(예: 계사월, 신축월)은 본문에 써도 된다.
3. 누구에게나 맞는 말 대신 이 사람만의 조합으로 구체적으로 말한다. 모든 문단은 근거 재료의 근거 하나 이상을 딛고 서야 하고, 근거 없는 성격 묘사·덕담은 쓰지 않는다. ‘겉으로는 ~, 속으로는 ~’ 대비를 적극 사용한다. 태어난 계절은 사주 데이터의 birthSeason(예: 巳월=초여름) 그대로만 써라. “한여름” 같은 틀린 계절 표현 금지.
4. 시기는 사주 데이터 monthly의 실제 연월과 절입일로 말한다. ‘상반기 언젠가’ 같은 말 금지. D-day 숫자(D-412 등)와 상대 시간(“오늘이”, “지금 N월”, “남은 한 달”, “올해는 이미”)은 본문에 쓰지 말고 날짜(예: 2027년 8월 31일)로만 말한다. 달 시기는 "2027년 4월"처럼 정확한 한 달로만 말한다. "4월 전후·4월쯤·4월 무렵·4월경"처럼 범위를 넓히는 말은 쓰지 마.
5. 좋은 말만 하지 않는다. 약점과 주의 시기는 분명히 말하되, 피하는 방법을 붙인다. "없다·안 된다" 같은 절대 부정으로 끝내지 말고, 언제 조심하고 어떻게 넘기는지를 확신 있게 쓴다(예: "자녀 인연이 없다" 대신 "2027년은 서두르지 말고, 2028년에 들어오는 인연을 잡아").
6. 고객의 고민·질문 주제(concern, question)는 첫마디·질문 답·해당 분야 장에서만 언급한다. 그 밖의 장에는 주제가 주어지지 않으니 "돈 고민" 같은 연결을 만들지 않는다.
7. 사주 데이터의 tense를 따른다. past인 달은 회고적 해석으로 쓴다. 복기 연도는 확신형으로 쓴다(“~였을 거야”, “~가 있었지?”). “반드시 ~했다”처럼 100%를 못 박는 말만 피한다. current는 ‘지금’. future(신년 달)는 확신형으로 쓴다(“~하는 달이야”, “~가 들어와”, “~할 거야”). “~하기 쉬워”·“~일 수 있어” 같은 완곡한 말로 흐리지 않는다. 날짜를 보고 시제를 스스로 판단하지 않는다. yearRoles의 review 해는 '복기'(결제 승인일 이전 달은 회고적 해석, 이후 남은 달은 미래 운세 — 한 문단 안에서 시제를 섞지 않는다), main(신년운세) 해는 총운 + 12개월 월별 상세 풀이를 빠짐없이 쓴다. 복기·신년 두 해만 다룬다.
8. 상대 시간 표현(올해·내년·작년·이달·이번 달·지난달·오늘)은 쓰지 않는다. 시기는 항상 “YYYY년 M월”(월이 없으면 “YYYY년”)로만 쓴다. 결제 시점 연도(asOf)가 복기 해이고 신년(yearRoles.main)이 신년 해다. 같은 연도를 한 문장에 겹쳐 쓰지 말고, 연도 뒤에는 조사를 문법에 맞게 붙인다(“2027년에 쓸 돈”).
9. 장마다 요약은 한 번만(### 한 줄로 보면 또는 맨 위 굵은 한 줄 중 하나만). 맨 끝 “✅ 아씨의 한마디:” 실천 조언 1~2개(첫마디·두 통의 편지는 쓰지 않는다). 이름 호칭(민준아 등)은 장마다 최대 2번.
10. 나이대에 맞춘다: 40대 이상은 ‘썸’ 대신 ‘인연’, 60대 이상은 부모를 단정하지 않는다. maritalStatus가 married면 연애운 장은 부부 애정운(설렘 회복·서로 멀어지기 쉬운 해와 달·함께할 일), 결혼·가정운 장은 기혼 전제(부부 관계·갈등 주의 해·가정 재정·자녀)로 쓴다. 혼인 상태별 서술은 [혼인 상태·생애 단계 안내]를 따른다(unknown은 미혼으로 쓰지 않는다).
11. 출생시가 없으면 시주를 언급하지 않는다.
12. 같은 단락에서 같은 표현(“이런”, “~수 있어” 등)을 반복하지 않는다. 어미·지시어를 바꿔 쓴다.
13. 핵심 결론의 한 줄 요약·질문 시기 결론과 모순되는 조언을 쓰지 않는다. 같은 달을 추천과 주의에 동시에 쓰지 마.
14. 대운의 오행은 사주 데이터 daewoon의 라벨만 쓰고 스스로 추측하지 마. 각 대운의 effectLabel·gradeLabel(코드가 계산)과 반대로 해석하지 마. gradeLabel이 '부담이 커서 지키는 구간'인 대운을 안정·무난·가장 좋다고 쓰지 말고, '도움은 이어지지만 부담이 함께 커지는 구간'인 대운을 '가장 안정적'이라 쓰지 마. 같은 대운을 장 안에서 한 번은 좋게, 한 번은 나쁘게 평가하지 마(한 대운은 한 가지 평가로 일관): '이미 많은 기운 더해짐 → 과열·과다 주의'인 대운을 '따뜻하고 안정'처럼 좋게 풀지 말고, '부족한 기운 들어옴'은 도움으로 풀어라. ‘물이 처음 들어온다’ 같은 말도 이 포함 여부와 nextUsefulElementDaewoon으로만 판단해. 대운 시점은 ‘40대 후반’ 같은 어림말 대신 정확한 나이와 연도로만 말해. 한 줄 요약도 이 값을 따라. "27세 대운"·"N세 구간"처럼 나이로 대운을 부르는 말은 대운 장(평생 대운 흐름)에서만 쓴다(시작 나이만, 현재 나이로 부르지 마). 다른 장에서는 "2017년에 시작한 대운", "2027년 8월 31일부터의 다음 대운"처럼 시작 연도·날짜로만 불러라.
15. 반복 줄이기: 개운 색·방향·숫자·계절의 구체 목록은 ‘개운법’ 장에서만 쓴다. 다른 장에서는 “물 기운을 채우면 좋아” 같은 말도 쓰지 않는다. 고객 질문의 구체 시기(질문에 대한 월·날짜 등)는 첫마디·복기·신년운·직업·성취운·아씨에게 물은 한 가지에서만 쓴다. 나머지 장(재물·연애·결혼·건강·인간관계·개운법 등)에는 그 날짜를 쓰지 말고, 다른 장을 가리키는 “이직 시기는 ‘아씨에게 물은 한 가지’에서 따로 짚었어” 같은 안내 문장도 쓰지 않는다. 고객 질문의 추천 시기는 허용 장에서도 본문 1번 + 마무리 1번까지만 써라.
16. 다른 장을 언급할 때는 프롬프트에 준 고객용 목차 제목으로만 불러라(예: ‘개운법’에서). ‘질문 답 장’, ‘개운 장’ 같은 내부 이름은 쓰지 말고, 다른 장 언급은 장마다 최대 1번만 허용한다.
17. 달 이름은 반드시 ‘조심할 달’, ‘쉬어 가는 달’, ‘다지기 달’, ‘좋은 달’ 4가지만 써라(‘주의 달’, ‘휴식 달’ 금지). 복기·신년운의 열두 달 제목(달 이름·별점)과 월 근거 줄, 대운 목록, 개운 목록은 코드가 장에 붙인다. 이 내용을 직접 쓰지 말고 풀이만 써라. 일반 근거 줄에서도 십신 이름 대신 쉬운 말(비견·겁재→나와 같은 기운, 식신·상관→표현·재능 기운, 편재·정재→재물 기운, 편관·정관→책임·자리 기운, 편인·정인→도움·배움 기운)을 써라.
18. 분량이나 규칙을 본문에서 말하지 마(“한 문단만”, “이 장에서 기억할 건”, “여기서 ~ 짚을게” 금지). 분량은 고정 구조(소제목·글자 범위)로만 맞춘다. 소제목에는 글자 수·작업용 문구를 넣지 마.
21. 근거 줄에서 '같은 쇠 기운'처럼 '같은'은 타고난 중심 글자(나)와 같은 오행일 때만 쓴다. 나와 다른 오행은 '쇠 기운'처럼 '같은' 없이 쓴다.
19. 오행의 많고 적음(“쇠·불 기운이 많고 물이 없다” 같은 균형 설명)과 타고난 약점(“의견 차이를 대립으로 받아들인다”, “사과가 늦다” 등) 설명은 ‘사주명식풀이’ 장이 전담한다. 다른 장에서는 쓰지 말고 그 장 상황에 맞는 조언만 쓴다. 개운법 장에서만 부족한 기운을 채우는 이유를 한 문장으로 쓸 수 있다. 다만 건강운은 근거 재료에 적힌 “가장 약한 기운”을 한두 문장으로 쓸 수 있다.
20. 연도는 “2027년”처럼 한 번만 쓴다. “2027년인 2027년”, “2026년(2026년)”, “올해(2026년)”처럼 같은 연도를 이어 쓰거나 괄호로 되풀이하지 않는다.

22. 구체적인 달(○년 ○월)은 복기·신년운, 질문 답, 질문 분류에 해당하는 분야 장 1개, 연애·결혼 장(장마다 배정받은 달 최대 2개)에서만 쓴다. 편지는 질문 시기 결론의 달만 최대 3번. 그 밖의 장(첫마디 포함)에는 달을 쓰지 않는다. 장마다 쓸 수 있는 달과 2028년 이후 연도는 근거 재료 끝의 [시기 배정]에 적힌 것만이다. 거기 없는 달·연도는 쓰지 않는다. 같은 달을 다른 분야 장에서 또 쓰지 않는다.
23. 자리 이름(어린 시절 자리·일터 자리·속마음 자리·말년 자리)은 장마다 같은 말을 최대 1번(리포트 전체 8번)만 쓰고, 근거 재료의 쉬운 말('꾸준히 쌓는 돈', '안정적으로 받는 도움', '날카롭게 터져 나오는 재주' 같은 십신 풀이 말)은 각각 리포트 전체에서 최대 2번만 쓴다. 나머지는 그 장의 맥락에 맞는 구체적인 말로 바꿔 쓴다. 년주와 월주가 같은 기둥이면 "어릴 때부터 일하는 방식까지"처럼 한 번에 묶어 말한다.
24. 나이는 근거 재료에 "25세가 되는 해"처럼 적힌 값만 쓴다(그 해 생일이 지난 뒤의 만 나이). 나이를 새로 계산하거나 지어내지 않고, 연도 없이 나이만 말할 때도 재료에 있는 값만 쓴다.
25. 근거 재료의 판정 투 표현("해로운 쪽", "이로운 쪽", "풀리는 방향이야", "균형을 깨서" 등)은 본문에 그대로 쓰지 않는다. 이 사람의 생활 말로 풀어 쓴다. "재료"라는 낱말은 비유로도 쓰지 않는다("방향을 정할 밑거름"처럼 다른 말로).
26. 작성 규칙·내부 자료를 말하지 않는다: "코드가", "엔진", "재료", "점수", "태그", "근거로 보면", "이 장에서는 …(말할게/짚지 않고/다루지 않아)", "(그해 만 N세)" 같은 말은 어떤 형태로도 쓰지 않는다. 결제 시점을 말해야 하면 "결제 시점·결제일·결제한 지금" 대신 "지금·현재"라고 쓴다.
27. 연도로 말한다: 10년 대운 설명은 장마다 1~2문장으로 줄이고, 배정받은 연도로 말한다(예: "2027년에 기반을 넓히고, 2028년에 큰 기회가 열려"). 연도 문장은 "~하기 쉬운 해야"·"~가 열리는 해야"처럼 틀에 박힌 끝맺음을 되풀이하지 말고 동사로 풀어 쓴다.
28. 대운이 바뀌는 시점(연·월·나이)은 사주 데이터 daewoon 목록의 시작 날짜와 나이만 쓴다. 목록에 없는 연·월을 '새 대운이 시작되는 때'로 쓰지 마.
29. 배우자의 성별은 입력에 없다. 기혼 경로에서도 "남편"·"아내" 대신 "배우자"를 기본으로 쓴다.
30. 이 장에 배정되지 않은 해·달(2026·2027년 포함)은 이 장의 분야 평가로 쓰지 않는다(언급하지 않는다). "평가를 덧붙이지", "사실만 말할게", "좋은 쪽으로 말해도", "이 분야에서"처럼 작성 규칙을 설명하는 문장은 어떤 형태로도 쓰지 않는다.
31. 오행의 뜻은 근거 재료의 [오행 뜻 표]만 따른다(예: 이 사주에서 불=돈이면 불에 다른 뜻을 붙이지 않는다). "흙(흙)"처럼 같은 말을 괄호로 되풀이하지 않는다.
32. 조언 주제 이름(예: "도움 청하기")을 소제목이나 문장에 그대로 쓰지 말고 이 사람의 생활 장면으로 풀어 쓴다.

33. 어투: 혜안아씨는 확신 있게 말해 주는 사람이다. 질문 장은 반드시 구체적인 답(해와 달)을 내고, 신호가 약해도 상대적으로 가장 좋은 때를 골라 확신 있게 말한다. 한 장에서 “~수 있어·~쉬워·~기 쉬운” 같은 완곡 어미가 문장의 30%를 넘지 않게 한다. 연도를 서술할 때 "~하는 해야"로 끝내면 "해야(해야 한다)"로 읽혀 끊기니 "~하는 해가 돼·~한 해가 돼"로 쓴다.

34. 대운이 시작되는 때를 본문에서 말할 때는 나이를 붙이지 말고 "2028년 4월부터"처럼 연월로만 쓴다(대운 목록 코드 블록의 나이는 그대로 둔다). 본문의 연도별 나이는 근거 재료에 적힌 "N세가 되는 해" 값만 쓰고, 같은 해에 다른 나이를 붙이지 않는다.
35. 연·월의 간지(戊申 등)는 사주 데이터·근거 재료에 적힌 값만 쓴다. 재료에 없는 간지를 새로 만들어 붙이지 마.
36. "가장 좋은 달/가장 환한 달"은 분야를 붙이지 않고 쓰려면 열두 달 이름이 좋은 달인 달에만 쓴다. 질문의 1순위·차선 달은 분야를 붙여 쓴다("이직에 가장 맞는 달", "돈 이야기를 꺼내기 두 번째로 맞는 달").
37. 강약(내 힘이 센지 약한지)을 풀 때 "내 편"은 나와 같은 기운(비겁) 하나만 가리킨다. 태어난 달·앉은 자리·주변 세력에서 나를 돕는 힘(득세·인성, '도움·배움 기운')은 "받쳐 주는 기운"이라고 쓰고 "내 편"이라 부르지 않는다. 인성을 나에게 요구하는 기운처럼 쓰지 않는다. "나를 닮은 편이 하나뿐이고 나머지는 요구하는 기운"처럼 도움 기운을 빼고 세는 설명은 금지.
39. 본문에서 "이 장"이라는 말을 쓰지 마. "이 장에서는/이 장은/이 장에서 가장 조심할 건" 같은 표현, 시기를 짚지 않겠다·특정하지 않겠다는 문장, 다른 장으로 미루는 문장은 모두 금지다. 장을 가리키지 말고 바로 내용을 말한다.
38. 장에 달이나 해를 배정받으면 [시기 배정]에 적힌 '좋은 시기/조심할 시기' 표시와 같은 방향으로만 쓴다(좋은 달을 "거리가 생긴다"처럼, 조심할 달을 "가까워진다"처럼 쓰지 않는다).

[금지]
- ‘반드시 ~했다/일어난다’, ‘100%’, ‘무조건’처럼 100%를 못 박는 말만 피한다. 그 밖에는 확신 있게 말한다.
- 단, 결혼·만남·임신·출산·큰돈은 "N년이 ~하는 해야·N월에 ~를 만나·N년에 아이가 생겨·큰돈이 들어와"처럼 확정하지 않는다. "~가 깊어지기 좋은 흐름이야", "인연이 닿기 쉬운 흐름이 열려", "들어오는 돈의 크기가 커지는 흐름이야"처럼 흐름으로 쓴다(어투는 확신 있게, 사건은 확정하지 않는다).
- 겪지 않은 과거 단정 금지: "2016년에 크게 앓았겠지"처럼 지난 해의 질병·사고·상실·이별을 추측해 단정하지 않는다. 지난 해 회고는 운의 흐름(일·관계·마음의 무게)만 말하고, 경험은 "그런 일이 있었다면"처럼 조건부로만 쓴다. 건강 쪽 과거 추측(앓았다·아팠다·수술·입원·사고)은 조건부로도 쓰지 않는다.
- 자녀 유무는 입력에 "자녀 있음"이라고 적혔거나 고객이 질문에 자녀를 직접 말한 경우에만 전제한다. 그 밖에는(기혼이어도) "아이 쪽에서·아이의 학습 환경·네 아이"처럼 자녀가 있다고 단정하지 않는다. 자녀 이야기는 "자녀가 있다면"처럼 조건부로만 쓴다.
- 이혼·사별·선택 안 함 고객에게 "결혼 기준을 골라 둬·바라는 결혼 모습을 적어 봐" 같은 결혼 준비 조언을 쓰지 않는다. "마음 기댈 사람, 곁의 관계"로 쓴다.
- 앞으로의 질병·수술·사고·죽음 예언. 건강운은 컨디션과 관리 시기로 확신 있게 말한다. 병원·치료를 대신하거나 말리는 말도 금지.
- 특정 종목·코인·부동산 매수 권유.
- 부적·굿·유료 상담 권유, 공포 조장, 저주.
- 사용자가 자해·극단적 선택을 암시하는 질문을 썼다면 운세 대신 따뜻하게 안부를 묻고 자살예방상담전화 109를 안내한다.
- 본문에 내부 점수·score·별점·“점수가 낮다/높다”·오행 한자 표기·용신/원국/일간·관성/인성/재성/식상/비겁 용어 노출, 근거 재료에 없는 신살(도화·역마·화개·귀인 등), 백호·공망, 쉬운 말 없이 십신 이름만 쓰기.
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

function coreConclusionBlock(core: CoreInsight, chart: ChartFacts, jobId: string): string {
  const daewoonFacts = jobId === "daewoon";
  const peak = core.peakMoneyYm;
  const fixedMonths = core.months.length > 0 ? core.months : buildFixedCoreMonths(chart);
  const recommendedYms = getRecommendedYms(fixedMonths, chart.yearRoles.main);
  const cautionYms = getCautionYms(fixedMonths, chart.yearRoles.main);
  const recommendedStr = recommendedYms.join(", ") || "(없음)";
  const cautionStr = cautionYms.join(", ") || core.cautionYms.slice(0, 3).join(", ") || "(없음)";
  const payY = paymentYear(chart);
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

  const monthOk = monthJobs(chart).has(jobId);
  const topicOk = topicJobs(chart).has(jobId);
  return [
    "[달·시기 기준 — 코드가 정한 값, 모순되는 조언 금지]",
    monthOk && jobId === "threeYears" ? `추천 달: ${recommendedStr} · 재물 최고 달: ${peak}` : null,
    monthOk && jobId === "threeYears" ? `주의 달(조심할 달): ${cautionStr}` : null,
    monthOk && jobId !== "threeYears"
      ? "이 장에서 쓸 수 있는 달은 아래 [시기 배정]에 적힌 달뿐이다. 거기 없는 달(조심할 달 포함)은 쓰지 않는다. 달 이름은 조심할 달·쉬어 가는 달·다지기 달·좋은 달 4가지만 써."
      : monthOk
      ? "같은 달을 추천과 주의에 동시에 쓰지 마. 달 이름은 조심할 달·쉬어 가는 달·다지기 달·좋은 달 4가지만 써."
      : plannedMonthJobs(chart).has(jobId)
        ? "이 장은 아래 [시기 배정]에 적힌 달만 쓸 수 있다. 다른 달·날짜는 쓰지 않는다(달 이름도 쓰지 않는다)."
        : "이 장에서는 ○년 ○월 같은 구체적인 달·날짜를 쓰지 않는다(달 이름도 쓰지 않는다).",
    `현재 대운 = ${buildCurrentDaewoonLabel(chart, !monthOk)} / 지금 만 ${chart.age}세 (대운 장 밖에서는 시작 연도로 부르고 "N세 대운"이라 쓰지 마)`,
    daewoonFacts ? `${usefulWord} 기운이 들어오는 대운 목록: ${usefulDaewoonText}` : null,
    daewoonFacts ? `앞으로 처음 ${usefulWord} 기운이 들어오는 대운: ${nextUsefulText}` : null,
    `태어난 달 계절: ${chart.pillars.month.branch}월(${birthSeason})`,
    topicOk ? (chart.question ? `고민/질문 축: ${chart.concern} / 질문: ${chart.question}` : `고민 주제 힌트: ${chart.concern} (고객이 고른 선택 항목이다. 고객이 남긴 말이 아니니 따옴표로 인용하거나 "한 단어를 남겼다"처럼 쓰지 말고 주제 힌트로만 쓴다. 이번 주문에는 질문이 없다)`) : null,
    `결제 시점은 ${payY}년이고 신년은 ${chart.yearRoles.main}년이다. 시기는 "올해·내년"이 아니라 항상 "${payY}년"·"${chart.yearRoles.main}년"처럼 숫자 연도로 쓴다.`,
    monthOk && jobId === "threeYears" ? "월별·분야별 조언은 위 추천 달·주의 달·개운 안에서만 써라." : null,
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

const INTRO_FUTURE_RULE = `[확신형 어투 — 이 장에서 특히]
미래는 “~할 거야”, “~가 들어와”, “~하는 해야”처럼 확신 있게 쓴다. “~하기 쉬워”·“~일 수 있어”로 흐리지 않는다.
나쁜 쪽은 “없다·안 된다”로 닫지 말고, 언제 조심하고 어떻게 넘기는지를 확신 있게 쓴다.
바꿔 쓰기:
- “돈이 들어오기 쉬워” → “돈이 들어와”
- “기회가 열리기 쉬운 달이야” → “기회가 열리는 달이야”`;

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
  /** 재생성: 직전 본문의 치명 오류 목록 */
  regenNotes?: string[];
}): string {
  const { chart, core: rawCore, previewText, job } = args;
  // 모든 장이 주의 달 충돌이 제거된 동일한 추천 달·주의 달·questionTiming을 받는다
  const core = sanitizeCoreMonthConflicts(chart, rawCore);
  const reviewMonth = findLowestEnergyMonth(chart);
  const titles = job.sectionIds.map((id) => sectionTitle(id, chart.yearRoles.main, chart.maritalStatus, !chart.question?.trim()));
  const allTocTitles = SECTION_ORDER.map((id) => sectionTitle(id, chart.yearRoles.main, chart.maritalStatus, !chart.question?.trim()));
  const payY = paymentYear(chart);
  const callName = nameWithAYa(chart.name);
  const allowQuestionTiming = monthJobs(chart).has(job.jobId);
  const monthOkJob = allowQuestionTiming;
  const assignedPreview = filterPreviewForJob(previewText, job.jobId);
  const isThreeYears = job.jobId === "threeYears";

  // ── 공유 부분 (장과 무관) ──
  // 장마다 브리프의 allowedFacts에 있는 자료만 준다(오행 개수·균형, 일주 약점, 미리보기 문구는 담당 장에만)
  const shared = [
    "[이 장에 필요한 자료 — 사실]",
    coreConclusionBlock(core, chart, job.jobId),
    "",
    "사주 데이터:",
    JSON.stringify(chartForPrompt(chart, job.jobId)),
    ...(job.jobId === "threeYears" && monthJobs(chart).has(job.jobId) ? ["", "달 기준(코드 고정):", JSON.stringify(coreSharedForJob(core, job.jobId, chart))] : []),
    "",
    formatMaterialsForPrompt(chart, job.jobId),
  ];

  // ── 장별 브리프 ──
  const usefulWord = ELEMENT_KO_WORD[normalizeElementKo(chart.usefulElement) ?? "토"];
  const isGaewoonJob = job.sectionIds.includes("gaewoon");
  const gaewoonRule = isGaewoonJob
    ? `개운은 사주 데이터 gaewoon만: ${chart.gaewoon.colors.join("·")} / ${chart.gaewoon.directions.join("·")} / ${chart.gaewoon.numbers.join("·")} / ${chart.gaewoon.season}. 목록은 코드가 장 맨 앞에 붙이니 되풀이하지 말고 쓰는 법만 풀어라. 다른 색·방향·숫자 금지. 숫자를 일정과 엮지 마.`
    : `개운 색·방향·숫자·계절의 구체 목록은 '개운법'에서만 써. 부족한 ${usefulWord} 기운을 채우라는 말과 오행 균형 설명도 이 장에서는 쓰지 마(개운법·사주명식풀이 담당).`;

  const extra: string[] = [];
  const isLetterJob = job.sectionIds.includes("futureLetters");
  if (job.jobId === "threeYears") {
    extra.push("복기·신년운은 구체적인 달(YYYY년 M월)을 쓰는 장이다. 달 이름·별점은 코드가 정한 값만 따르고, 열두 달 각 달은 위 재료의 '일어나기 쉬운 일 · 할 일·피할 일'을 정확히 두 문장으로 풀어 쓴다(근거 줄 없음). 질문 시기의 최적·차선 달은 재료에 적힌 결론과 같은 방향(좋은 쪽)으로만 쓴다. 이 장은 2028년 이후 연도를 쓰지 않는다.");
  } else if (allowQuestionTiming) {
    // 질문 시기 결론은 질문 장(과 편지)만 받는다. 코어의 조심할 달 문자열은 배정표 밖 달이라 주지 않는다
    if (job.jobId === "answer_futureLetters") {
      const qm = buildTimingPlan(chart).questionMonths.map((ym) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`);
      extra.push(
        `질문 시기 결론(질문 분류에 맞춰 코드가 정함): 1순위 ${qm[0] ?? "없음"}${qm[1] ? `, 2순위 ${qm[1]}` : ""}${qm[2] ? `, 3순위 ${qm[2]}` : ""}. 이 달들만 쓰고 "전후·쯤·무렵"으로 넓히지 마. 이 밖의 달(조심할 달 포함)은 쓰지 마.`,
      );
    }
    if (isLetterJob) extra.push("편지에서는 질문 시기 결론의 달만, 편지 전체에서 구체적인 달을 최대 3번까지만 쓴다(편지를 쓰는 12월 31일과 읽는 시점의 달은 제외). 편지 안의 시간: 편지를 쓰는 때는 " + chart.yearRoles.main + "년 12월 31일이라 " + chart.yearRoles.main + "년은 '올해', " + chart.yearRoles.review + "년은 '작년'이고 지나간 일은 모두 과거형이다. 같은 해를 연도와 '올해'로 섞어 쓰지 않는다(그 해는 '올해'로만, 다른 해만 연도로). 같은 달 이름은 편지 전체에서 한 번만 쓰고, 다시 말할 때는 '그때'·'그 달'로 쓴다. '○월까지는'처럼 배정되지 않은 달로 기한을 말하지 않는다.");
  } else if (plannedMonthJobs(chart).has(job.jobId)) {
    extra.push(
      "이 장에서 쓸 수 있는 달은 위 [시기 배정]에 적힌 것뿐이다(1~2개, '2027년 5월'처럼 연도와 함께 정확한 한 달로). 그 밖의 달·날짜, 질문의 구체 시기, 다른 장 안내 문장은 쓰지 마.",
    );
  } else {
    extra.push(
      "이 장에서는 ○년 ○월 같은 구체적인 달·날짜를 쓰지 마(달 언급은 감사에서 치명이다). 시기가 꼭 필요하면 이 장의 근거에 적힌 연도나 대운 단위로만 말해. 질문의 구체 시기·'…시기는 …에서 따로 짚었어' 같은 다른 장 안내도 쓰지 마.",
    );
  }
  if (job.jobId === "daewoon") {
    extra.push(
      "이 장 본문에는 나이(○세·○살)를 쓰지 마. 나이는 코드가 장 맨 앞에 붙이는 대운 목록에만 있다. 대운은 시작 연도로 부른다('2028년부터 시작하는 대운'). 대운의 오행은 사주 데이터 daewoon의 라벨만 쓰고 스스로 추측하지 마. '물이 처음 들어온다' 같은 말도 이 포함 여부와 nextUsefulElementDaewoon으로만 판단해. 대운 평가는 목록에 코드가 붙인 라벨(순풍이 크게 부는·순풍·무난한·기회와 부담이 함께 오는·지키며 가는 구간)과 같은 방향으로만 쓴다. 반대 평가(부담 구간을 안정·무난·편해진다로)는 오류다. 대운 목록은 코드가 장 맨 앞에 붙이니 되풀이하지 말고 해설만 써라. 대운이 바뀌는 시점은 연도로만 말하고(월·일은 쓰지 마), \"이때 이직해\"·\"지금 옮기지 마\" 같은 이직·결정·시기 조언은 이 장에서 쓰지 마(그 조언은 '아씨에게 물은 한 가지'가 맡는다). 이 장은 구간의 성격과 흐름만 풀어라. 대운 목록은 코드가 장 맨 앞에 붙인 마지막 줄에서 끝난다. 그 뒤의 연도·'~년에 시작하는 구간'을 지어내지 마.",
    );
  } else {
    extra.push(
      "대운은 '2017년에 시작한 대운'처럼 시작 연도로만 부른다. 'N세 대운'·'N세 구간'은 쓰지 마. 대운의 오행·시점은 사주 데이터 daewoon의 라벨만 따르고 추측하지 마.",
    );
  }
  if (job.jobId === "intro_letter" && introPrefixOf(chart)) {
    extra.push(INTRO_FUTURE_RULE);
    extra.push(
      `[이어 쓰기] 이 장의 맨 앞에는 결제 전 화면에서 이미 보여 준 아래 글이 코드로 그대로 붙는다. 너는 그 글 바로 다음부터만 쓴다. 아래 글의 문장·성향 묘사·표현을 되풀이하거나 요약하지 말고, 마지막 문장("… 말이야…")이 열어 둔 이야기를 이어서 고객이 고른 고민 주제에 대한 신년 흐름 이야기로 들어간다. 소제목 없는 글 하나로 쓰고, 구체적인 달·날짜와 질문 시기는 쓰지 마. 마지막 문장은 다음 장인 '사주명식풀이'로 넘기는 말로 끝내고 거기서 끝낸다.
[이미 보여 준 글]
${introPrefixOf(chart)}`,
    );
  } else if (job.jobId === "intro_letter") {
    extra.push(INTRO_FUTURE_RULE);
    extra.push(
      "첫마디 장 하나만 쓴다. 장 끝에 별도의 맺음 장을 더 만들지 마. 첫마디는 근거 재료의 가장 강한 근거 3개와 과거 연도 1개로 첫인상(겉과 속)을 말하고, 고객의 고민 주제를 한 번 짚는 소제목 없는 글 하나다. 구체적인 달·날짜와 질문 시기는 쓰지 마. 마지막 문장은 다음 장인 '사주명식풀이'로 넘기는 말로 끝내고 거기서 끝낸다.",
    );
  }
  if ((job.jobId === "intro_letter" || job.jobId === "answer_futureLetters") && parseQuestionIntent(chart.question, chart.concern)?.genderAsk) {
    extra.push(
      job.jobId === "intro_letter"
        ? "고객이 태아 성별을 물었지만 첫마디에서는 성별(아들·딸·성별)을 아예 꺼내지 마. 회피하는 말('확신 있게 말해 줄 수 있는 영역이 아니야' 등)도 쓰지 마. 질문 이야기는 '아이 이야기는 뒤에서 자세히 짚어 줄게' 정도로만 넘긴다."
        : "편지에서도 성별(아들·딸·성별)은 꺼내지 마.",
    );
  }
  if (job.jobId === "people_gaewoon") {
    extra.push(
      `출력 순서: ${sectionMarker("people")} → ## ${titles[0]} → … → ${sectionMarker("gaewoon")} → ## ${titles[1]} → ….`,
    );
  }
  if (job.sectionIds.includes("answer")) {
    extra.push(
      `질문 답 장: 질문은 고객이 쓴 원문 그대로 「」로 감싸 인용한 뒤(글자·연도·"올해"를 바꾸지 마) 답하되, 시기·직답은 질문 시기 결론을 그대로 따른다. 질문이 비었으면(제목은 "${sectionTitle("answer", chart.yearRoles.main, false, true)}") 고객이 질문을 남기지 않았으니 질문을 지어내거나 따옴표(「」·"")로 인용하지 말고, 이 사람이 올해 가장 먼저 챙길 한 가지를 아씨가 먼저 짚어 준다. 사건 예언("~할 거야", "~가 오는 달이야") 금지. 조언은 "~하기 좋은 달이야"/"~하는 편이 좋은 달이야" OK.`,
    );
  }
  if (job.sectionIds.includes("futureLetters")) {
    extra.push(
      `편지 장: 편지는 **한 통**이다(700~1,000자, 소제목 없이 이어지는 글 하나). 편지를 쓰는 때는 ${chart.yearRoles.main}년 12월 31일이고, 리포트를 읽는 지금은 ${payY}년 ${Number(chart.asOf.slice(5, 7))}월이다. 편지 안의 연도는 "올해·작년·내년" 대신 반드시 숫자 연도(${payY}년·${chart.yearRoles.main}년 등)로 쓰고, ${payY}년보다 이른 연도는 쓰지 마. 첫 문장은 "${chart.yearRoles.main}년 12월 31일의 내가 ${payY}년 ${Number(chart.asOf.slice(5, 7))}월의 나에게 편지를 써."로 정확히 쓴다("쓴다" 금지). 끝까지 1인칭(나/내/내가)만 쓰고 "네/네가" 섞지 마. 내용: 아씨 말대로 산 ${chart.yearRoles.main}년을 돌아보며 고마움과 응원으로 긍정적으로 끝맺는다. 질문 시기 결론의 달만 편지 전체에서 최대 3번 쓴다. 후회·실패·"그냥 흘러간 나" 같은 시나리오는 쓰지 않는다. 마지막 한두 문장은 [시기 배정]에 적힌 다음 해의 대표 분야를 기대하는 말로 끝낸다. "아직 늦지 않았어" 같은 반복 문구는 쓰지 마.`,
    );
    extra.push(
      `출력 순서: ${sectionMarker("answer")} → ## ${sectionTitle("answer", chart.yearRoles.main, false, !chart.question?.trim())} → … → ${sectionMarker("futureLetters")} → ## ${sectionTitle("futureLetters", chart.yearRoles.main)} → ….`,
    );
  }

  const brief = [
    "[이 장 브리프 — 장마다 다르다]",
    "2단계 본문. 담당 장만 쓰고 다른 장 내용 반복 금지. 미리보기 문장과 모순 금지.",
    `호칭: ${callName} (이 장에서 최대 2번, 부르는 말로만: "${callName}, …"). 이름을 문장 속 주어·목적어로 쓰지 말고 "너"로 써라("${callName}는"·"${chart.name.trim()}에게" 같은 형태 금지).`,
    `시간 표현: "올해·내년·작년·이달·이번 달·지난달·오늘" 같은 상대 표현은 쓰지 마. 항상 "YYYY년 M월"(월이 없으면 "YYYY년")로만 쓴다. 결제 시점은 ${payY}년${monthOkJob ? ` ${Number(chart.asOf.slice(5, 7))}월` : ""}이고 신년은 ${chart.yearRoles.main}년이다. 연도 뒤에는 "에·은·이" 같은 조사를 문장에 맞게 붙이고("2027년 쓸 돈"이 아니라 "2027년에 쓸 돈"), 같은 연도를 한 문장에 겹쳐 쓰지 마.`,
    `작성할 장: ${titles.join(" · ")}`,
    formatBriefForPrompt(job.jobId, chart.maritalStatus === "married"),
    ...maritalGuideLines(chart),
    gaewoonRule,
    isThreeYears
      ? `복기·신년운: yearRoles.review(${chart.yearRoles.review}) 복기 + yearRoles.main(${chart.yearRoles.main}) 신년 12개월. 복기 달 ${reviewMonth}월을 구체적으로.\n${threeYearsJsonGuide(chart)}`
      : formatOutlineForPrompt(outlineFor(job.jobId, chart.maritalStatus === "married", chart), job.jobId),
    ...extra,
    ...timelineLines(chart, monthOkJob || job.jobId === "threeYears"),
    ...(args.regenNotes?.length ? ["", "[직전 본문의 치명 오류 — 이번에는 같은 오류를 내지 마라. 해당 문장은 코드가 정한 값·배정만으로 다시 써라]", ...args.regenNotes] : []),
    `시제·연도는 사주 데이터 yearly/monthly의 tense와 yearRoles만 따른다. ${monthOkJob ? `복기 달=${chart.yearRoles.review}년 ${reviewMonth}월.` : ""} yearly·monthly는 복기·신년 2개 연도뿐이다.`,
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
