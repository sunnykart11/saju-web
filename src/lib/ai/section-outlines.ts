/**
 * 장별 고정 구조. 분량은 글자 수 기준.
 * 총 목표 약 32,000자는 report/briefs.ts의 장별 targetChars 합이다.
 * 소제목은 고객에게 보이는 자연어만. 글자 수·작업용 문구는 제목에 넣지 않는다.
 */
import { getBrief, NO_EVIDENCE_JOB_IDS } from "../report/briefs";
import { sectionMarker } from "./section-markers";
import type { ChartFacts } from "../saju/compute";
import { buildTimingPlan } from "../report/timing-plan";
import { hasQuestion, questionTypeOf } from "../report/topic-policy";

export type OutlineItem = {
  /** 고객 화면 소제목 (## / ###). 작업용·글자 수 금지 */
  heading: string;
  minChars: number;
  maxChars: number;
  /** multi-section 잡에서 소속 목차 id */
  sectionId?: string;
};

export type SectionOutline = {
  /** 실제 목표 저장 글자 수 (분량 경고 ±20% 기준) */
  targetChars: number;
  /** 프롬프트에 넣는 목표 글자 (상향) */
  promptChars: number;
  targetCharsMin: number;
  targetCharsMax: number;
  items: readonly OutlineItem[];
  /** 분할이 필요한 목차 id (2개 이상이면 표식 필수) */
  splitSectionIds?: readonly string[];
};

function sumMax(items: readonly OutlineItem[]): number {
  return items.reduce((s, i) => s + i.maxChars, 0);
}

function sumMin(items: readonly OutlineItem[]): number {
  return items.reduce((s, i) => s + i.minChars, 0);
}

/**
 * 소항목 글자 범위 = 비중(weight)에 따라 본문 글자 수(total)를 나눈 값의 0.85~1.1배. "한 줄로 보면"은 고정 범위.
 * 장 고유 소항목은 그대로 두고 총량만 정한다(반복 설명이 줄어든 만큼 분량 목표를 낮췄다).
 */
type ItemSpec = [heading: string, weight: number, sectionId?: string];
function scaled(total: number, spec: readonly ItemSpec[]): OutlineItem[] {
  const weightSum = spec.filter(([h]) => h !== "한 줄로 보면").reduce((s, [, w]) => s + w, 0);
  const round10 = (n: number) => Math.round(n / 10) * 10;
  return spec.map(([heading, weight, sectionId]) => {
    if (heading === "한 줄로 보면") {
      return { heading, minChars: 50, maxChars: 90, ...(sectionId ? { sectionId } : {}) };
    }
    const share = (total * weight) / weightSum;
    return {
      heading,
      minChars: round10(share * 0.85),
      maxChars: round10(share * 1.1),
      ...(sectionId ? { sectionId } : {}),
    };
  });
}

/** 재물·직업·건강 — 전체 흐름은 짧게(명식 개요·연도 흐름·오행 균형은 다른 장 담당) */
function fieldItems(total: number): OutlineItem[] {
  return scaled(total, [
    ["한 줄로 보면", 0],
    ["전체 흐름", 0.13],
    ["기회와 강점", 0.25],
    ["주의할 점", 0.25],
    ["움직이는 시기", 0.25],
    ["네 명식만의 포인트", 0.12],
  ]);
}

/** 재물운 — 버는 방식 · 돈이 되는 해와 달(이유) · 기회의 종류 · 새는 길(순서 고정). 마지막 소제목은 이 명식만의 포인트(행동 조언 없음) */
const MONEY_ITEMS: OutlineItem[] = scaled(2150, [
  ["한 줄로 보면", 0],
  ["돈을 버는 방식", 0.15],
  ["돈이 되는 해와 달", 0.27],
  ["기회가 오는 모습", 0.2],
  ["돈이 새는 길", 0.26],
  ["네 명식만의 포인트", 0.12],
]);

/** 첫마디는 소제목 없이 이어지는 글 하나(heading 빈 문자열). 1,800자 안팎 */
const INTRO_ITEMS: OutlineItem[] = [{ heading: "", minChars: 1550, maxChars: 1950 }];

const MYEONGSIK_ITEMS: OutlineItem[] = scaled(4400, [
  ["한 줄로 보면", 0],
  ["너의 중심 글자", 0.21],
  ["기운의 균형", 0.18],
  ["겉과 속", 0.18],
  ["강점", 0.15],
  ["약점과 주의", 0.17],
  ["앞으로의 과제", 0.11],
]);

/** 대운 목록은 코드가 장 맨 앞에 붙인다. AI는 해설만 */
const DAEWOON_ITEMS: OutlineItem[] = scaled(2800, [
  ["한 줄로 보면", 0],
  ["평생 흐름 지도", 0.2],
  ["지금 지나는 구간", 0.3],
  ["지나온 전환점", 0.18],
  ["앞으로의 흐름", 0.22],
  ["네 명식만의 포인트", 0.1],
]);

/**
 * 복기·신년운은 JSON으로 받는다(three-years.ts). 아래는 글자 범위 문서·분량 경고용.
 * 코드가 붙이는 열두 달 제목·근거·두 해 목록 약 1,300자를 포함한 합계다.
 */
const THREE_YEARS_ITEMS: OutlineItem[] = [
  { heading: "한 줄로 보면", minChars: 60, maxChars: 100 },
  { heading: "복기 한 해", minChars: 350, maxChars: 500 },
  { heading: "복기에서 특히 무거운 달", minChars: 400, maxChars: 550 },
  { heading: "신년 한 해", minChars: 350, maxChars: 500 },
  { heading: "신년 열두 달", minChars: 2400, maxChars: 2900 },
  { heading: "두 해 한눈에", minChars: 300, maxChars: 450 },
];

/** 연애운 — 끌리는 사람 · 만나는 방식 · 연애할 때의 패턴 · 인연이 들어오는 시기 */
const LOVE_ITEMS: OutlineItem[] = scaled(2400, [
  ["한 줄로 보면", 0],
  ["끌리는 사람", 0.22],
  ["만나는 방식", 0.22],
  ["연애할 때의 패턴", 0.25],
  ["인연이 들어오는 시기", 0.2],
  ["네 명식만의 포인트", 0.11],
]);

/** 부부 애정운(기혼) — 설렘 회복 · 서로 멀어지는 해·달 · 함께할 일 */
const LOVE_MARRIED_ITEMS: OutlineItem[] = scaled(2400, [
  ["한 줄로 보면", 0],
  ["부부 사이의 설렘", 0.22],
  ["설렘을 되찾는 방법", 0.24],
  ["서로 멀어지는 해와 달", 0.22],
  ["함께할 일", 0.21],
  ["네 명식만의 포인트", 0.11],
]);

/** 결혼·가정운(미혼·선택 안 함) — 배우자 상 · 만나는 해 · 결혼으로 이어지는 해 · 결혼 후 생활 · 자녀 · 가족과 살림 */
const MARRIAGE_ITEMS: OutlineItem[] = scaled(2700, [
  ["한 줄로 보면", 0],
  ["배우자의 모습", 0.16],
  ["결혼 상대를 만나는 해", 0.14],
  ["결혼으로 이어지는 해", 0.14],
  ["결혼 후 생활", 0.14],
  ["자녀", 0.16],
  ["가족 관계와 집·살림", 0.16],
  ["네 명식만의 포인트", 0.1],
]);

/** 부부·가정운(기혼) — 부부 관계 · 갈등 주의 해 · 가정 재정 · 자녀 */
const MARRIAGE_MARRIED_ITEMS: OutlineItem[] = scaled(2700, [
  ["한 줄로 보면", 0],
  ["부부 관계의 모습", 0.19],
  ["갈등 주의 해", 0.16],
  ["가정 재정과 살림", 0.17],
  ["자녀", 0.18],
  ["가족 관계", 0.19],
  ["네 명식만의 포인트", 0.11],
]);

const PEOPLE_GAEWOON_ITEMS: OutlineItem[] = [
  { sectionId: "people", heading: "한 줄로 보면", minChars: 50, maxChars: 80 },
  { sectionId: "people", heading: "사람과 인연의 흐름", minChars: 950, maxChars: 1200 },
  { sectionId: "people", heading: "시기와 할 일", minChars: 400, maxChars: 550 },
  { sectionId: "gaewoon", heading: "한 줄로 보면", minChars: 50, maxChars: 80 },
  { sectionId: "gaewoon", heading: "색·방향·습관", minChars: 650, maxChars: 850 },
  { sectionId: "gaewoon", heading: "일상에서 지키는 법", minChars: 300, maxChars: 400 },
];

const ANSWER_LETTERS_ITEMS: OutlineItem[] = [
  { sectionId: "answer", heading: "질문에 대한 답", minChars: 1500, maxChars: 1900 },
  /** 편지는 한 통(소제목 없이 이어지는 글 하나) */
  { sectionId: "futureLetters", heading: "", minChars: 800, maxChars: 1100 },
];

function outlineFrom(
  jobId: string,
  items: readonly OutlineItem[],
  splitSectionIds?: readonly string[],
  /** 근거·한마디 줄(소제목 밖) 여유분. 근거 줄이 없는 장은 한마디만 */
  evidencePad = 250,
): SectionOutline {
  const brief = getBrief(jobId);
  return {
    targetChars: brief.targetChars,
    promptChars: brief.promptChars,
    targetCharsMin: sumMin(items) + evidencePad,
    targetCharsMax: sumMax(items) + evidencePad + 80,
    items,
    splitSectionIds,
  };
}

export const SECTION_OUTLINES: Record<string, SectionOutline> = {
  intro_letter: outlineFrom("intro_letter", INTRO_ITEMS),
  myeongsik: outlineFrom("myeongsik", MYEONGSIK_ITEMS),
  daewoon: outlineFrom("daewoon", DAEWOON_ITEMS),
  threeYears: outlineFrom("threeYears", THREE_YEARS_ITEMS),
  money: outlineFrom("money", MONEY_ITEMS, undefined, 100),
  career: outlineFrom("career", fieldItems(2350), undefined, 100),
  love: outlineFrom("love", LOVE_ITEMS, undefined, 100),
  marriage: outlineFrom("marriage", MARRIAGE_ITEMS, undefined, 100),
  health: outlineFrom("health", fieldItems(1950), undefined, 100),
  people_gaewoon: outlineFrom("people_gaewoon", PEOPLE_GAEWOON_ITEMS, ["people", "gaewoon"], 150),
  answer_futureLetters: outlineFrom("answer_futureLetters", ANSWER_LETTERS_ITEMS, [
    "answer",
    "futureLetters",
  ]),
};

/** 결혼 여부에 따라 연애·결혼 장의 소제목이 달라진다(기혼: 부부 애정운·부부·가정운) */
export function outlineFor(jobId: string, married: boolean, chart?: ChartFacts): SectionOutline {
  let base: SectionOutline;
  if (married && jobId === "love") base = outlineFrom("love", LOVE_MARRIED_ITEMS, undefined, 100);
  else if (married && jobId === "marriage") base = outlineFrom("marriage", MARRIAGE_MARRIED_ITEMS, undefined, 100);
  else base = SECTION_OUTLINES[jobId];
  return chart ? adaptOutline(base, jobId, chart) : base;
}

/** 질문 분야 장의 시기 소제목은 그 장 본래 주제로 바꾼다(질문 시기는 질문 장이 맡는다). 조심 시기가 없으면 '멀어지는 해' 소제목도 바꾼다 */
const QUESTION_FIELD_HEADING: Record<string, Record<string, string>> = {
  money: { "돈이 되는 해와 달": "돈이 모이는 구조와 관리" },
  career: { "움직이는 시기": "나에게 맞는 일터와 역할" },
  health: { "움직이는 시기": "몸을 돌보는 생활 리듬" },
  people_gaewoon: { "시기와 할 일": "사람 사이의 거리와 균형" },
  love: { "인연이 들어오는 시기": "나와 맞는 인연의 모습", "서로 멀어지는 해와 달": "가까워지는 때" },
  marriage: { "결혼 상대를 만나는 해": "함께 살 사람과 맞는 생활 방식", "결혼으로 이어지는 해": "함께 살 때 맞춰 갈 것" },
};

export function adaptOutline(base: SectionOutline, jobId: string, chart: ChartFacts): SectionOutline {
  const plan = buildTimingPlan(chart);
  const isQuestionJob = hasQuestion(chart) && (plan.questionChapter === jobId || (jobId === "people_gaewoon" && plan.questionChapter === "people"));
  const map: Record<string, string> = {};
  if (isQuestionJob) Object.assign(map, QUESTION_FIELD_HEADING[jobId] ?? {});
  // 조심 시기를 배정받지 않은 기혼 장은 '서로 멀어지는/갈등 주의' 소제목을 두지 않는다
  if (chart.maritalStatus === "married") {
    const loveCaution = Object.values(plan.chapters.love.futureNotes ?? {}).includes("caution");
    if (jobId === "love" && !loveCaution) map["서로 멀어지는 해와 달"] = "가까워지는 때";
    if (jobId === "marriage" && plan.marriage.cautionYears.length === 0) map["갈등 주의 해"] = "부부 사이를 단단하게 하는 방법";
  }
  // 이혼·사별·선택 안 함: 첫 결혼·만남 전제 소제목을 새 동반자·조건부 말로(미상은 어느 상태도 가정하지 않는다)
  const st = chart.maritalStatus;
  if (st === "divorced" || st === "widowed" || st === "unknown") {
    if (jobId === "marriage") {
      map["배우자의 모습"] = "함께할 사람의 모습";
      map["결혼 상대를 만나는 해"] = st === "unknown" ? "관계가 깊어지는 해" : "새 동반자와 가까워질 수 있는 해";
      map["결혼으로 이어지는 해"] = "함께하는 생활을 생각해 볼 해";
      map["결혼 후 생활"] = "함께하는 생활의 방식";
    }
    if (jobId === "love" && st === "divorced") map["만나는 방식"] = "새 인연을 만나는 방식";
    if (jobId === "love" && st === "widowed") {
      map["만나는 방식"] = "마음을 나누는 방식";
      map["인연이 들어오는 시기"] = "마음 기댈 곳이 생기는 시기";
    }
  }
  // 50세 이상 미혼의 결혼 장은 자녀 소제목을 "아이와의 인연"으로(자녀를 낳는 이야기로 읽히지 않게)
  if (chart.maritalStatus !== "married" && chart.age >= 50 && jobId === "marriage") map["자녀"] = "아이와의 인연";
  // 질문이 없으면 질문 장 소제목도 "질문에 대한 답"이 아니라 "올해 짚어 줄 한 가지"
  if (!hasQuestion(chart) && jobId === "answer_futureLetters") map["질문에 대한 답"] = "올해 짚어 줄 한 가지";
  const childQ = hasQuestion(chart) && questionTypeOf(chart) === "child" && plan.questionChapter === "marriage" && jobId === "marriage";
  const items = base.items.map((it) => {
    let next = map[it.heading] ? { ...it, heading: map[it.heading] } : it;
    // 질문 분야 장의 질문 주제 항목은 2~3문장으로 줄인다
    if (childQ && it.heading === "자녀") next = { ...next, minChars: 120, maxChars: 280 };
    return next;
  });
  return { ...base, items, targetCharsMin: sumMin(items) + (base.targetCharsMin - sumMin(base.items)), targetCharsMax: sumMax(items) + (base.targetCharsMax - sumMax(base.items)) };
}

function evidenceRuleLine(jobId?: string): string {
  if (jobId && NO_EVIDENCE_JOB_IDS.has(jobId)) {
    return "각 장 끝은 제목이 아니라 본문 줄로 `✅ 아씨의 한마디:` 만 달아라. 이 장에는 `📜 근거:` 줄을 쓰지 마라.";
  }
  if (jobId === "intro_letter") {
    return "첫마디에는 소제목(###)·`📜 근거:`·`✅ 아씨의 한마디:` 줄을 모두 쓰지 마라. 제목 아래 이어지는 글 하나로 끝낸다.";
  }
  if (jobId === "answer_futureLetters") {
    return "질문에 대한 답 끝에는 `📜 근거:` 와 `✅ 아씨의 한마디:` 를 단다. 편지에는 `📜 근거:`·`✅ 아씨의 한마디:` 줄을 쓰지 마라(편지 본문만).";
  }
  if (jobId === "people_gaewoon") {
    return "각 장 끝은 제목이 아니라 본문 줄로 달아라. 인간관계는 `✅ 아씨의 한마디:` 만(`📜 근거:` 금지), 개운법은 `📜 근거:` 와 `✅ 아씨의 한마디:` 를 단다.";
  }
  return "각 장 끝은 제목이 아니라 본문 줄로 `📜 근거:` 와 `✅ 아씨의 한마디:` 를 달아라.";
}

export function formatOutlineForPrompt(outline: SectionOutline, jobId?: string): string {
  const splitIds = outline.splitSectionIds;
  const lines: string[] = [
    `[고정 구조 — 이 순서·글자 범위를 지켜라. 총 목표 약 ${outline.promptChars}자 (${outline.targetCharsMin}~${outline.targetCharsMax}자)]`,
  ];

  if (splitIds && splitIds.length >= 2) {
    lines.push(
      `장 구분 표식을 아래처럼 정확히 출력해 (고객에게는 지워짐). 표식 없이 한 덩어리로 쓰지 마.`,
    );
    for (const id of splitIds) {
      lines.push(`  ${sectionMarker(id)}`);
    }
    lines.push(
      "각 표식 직후에 해당 장 ## 제목 한 줄을 쓰고, 그 아래 소제목(###)만 자연어로 써라.",
    );
  }

  lines.push(
    "소제목에는 글자 수·'본문'·'직답·근거·시기·할 일'·'(약 N자)' 같은 작업 문구를 넣지 마.",
    evidenceRuleLine(jobId),
  );

  let i = 1;
  if (splitIds && splitIds.length >= 2) {
    for (const sid of splitIds) {
      lines.push(`${sectionMarker(sid)} 구간:`);
      for (const it of outline.items.filter((x) => x.sectionId === sid)) {
        lines.push(it.heading ? `  ${i}. ### ${it.heading} — ${it.minChars}~${it.maxChars}자` : `  ${i}. 소제목 없이 이어지는 글 하나 — ${it.minChars}~${it.maxChars}자`);
        i += 1;
      }
    }
  } else {
    for (const it of outline.items) {
      lines.push(
        it.heading
          ? `${i}. ### ${it.heading} — ${it.minChars}~${it.maxChars}자`
          : `${i}. 소제목 없이 이어지는 글 하나 — ${it.minChars}~${it.maxChars}자`,
      );
      i += 1;
    }
  }

  if (outline.items.every((it) => !it.heading)) {
    lines.push("이 장은 소제목(###)을 하나도 쓰지 말고 ## 제목 아래 이어지는 글 하나로 쓴다. 총량을 넘기지 마.");
    return lines.join("\n");
  }
  lines.push(
    "소제목을 빼거나 순서를 바꾸지 마. 각 소제목은 범위 안에서 끝내고 다음으로 넘어가. 총량을 넘기지 마.",
  );
  return lines.join("\n");
}

/** 저장 글자 수 기준 실제 목표 ±20% */
export type LengthBudgetStatus = "ok" | "over" | "under";

export function lengthBudgetStatus(charCount: number, targetChars: number): LengthBudgetStatus {
  if (charCount > targetChars * 1.2) return "over";
  if (charCount < targetChars * 0.8) return "under";
  return "ok";
}
