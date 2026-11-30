/**
 * 장별 근거 재료 — 해석 엔진(analysis)이 계산한 근거 중 그 장에 배정된 것만, 강도 순으로 프롬프트에 넘긴다.
 * 프롬프트는 이 문장의 '뜻'만 쓰게 하고(그대로 베끼면 감사 경고), 강도 3 근거가 본문에 반영되지 않으면 감사 치명이다.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId, Evidence } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { GROUP_SHORT, TEN_GOD_EASY, groupOfGod, type TenGod } from "../saju/analysis/tables";
import { classifyQuestion, type QuestionType } from "./question-type";

/** 장(jobId) → 목차 id. 한 잡이 두 장을 쓰면 둘 다 */
export const JOB_CHAPTERS: Record<string, ChapterId[]> = {
  intro_letter: ["intro"],
  myeongsik: ["myeongsik"],
  daewoon: ["daewoon"],
  threeYears: ["threeYears"],
  money: ["money"],
  career: ["career"],
  love: ["love"],
  marriage: ["marriage"],
  health: ["health"],
  people_gaewoon: ["people", "gaewoon"],
  answer_futureLetters: ["answer", "futureLetters"],
};

/** 장마다 넘기는 근거 수 상한(입력 토큰·1회 비용을 약 1,000원 이하로 맞추기 위한 값) */
export const MATERIAL_CAPS: Record<ChapterId, number> = {
  intro: 4,
  myeongsik: 7,
  daewoon: 8,
  threeYears: 3,
  money: 5,
  career: 6,
  love: 4,
  marriage: 5,
  health: 5,
  people: 5,
  gaewoon: 3,
  answer: 4,
  futureLetters: 2,
};

const ANSWER_CHAPTER: Record<QuestionType, ChapterId | null> = {
  career: "career",
  money: "money",
  love: "love",
  marriage: "marriage",
  health: "health",
  family: "marriage",
  direction: null,
};

export type ChapterMaterial = { chapter: ChapterId; items: Evidence[] };

/** 대운·세운처럼 긴 문장은 앞 n문장만 넘긴다 */
export function firstSentences(text: string, n: number): string {
  return text.split(/(?<=[.!?])\s+/).slice(0, n).join(" ");
}

function byStrength(list: Evidence[]): Evidence[] {
  return list.map((e, i) => ({ e, i })).sort((a, b) => b.e.strength - a.e.strength || a.i - b.i).map((x) => x.e);
}

function rawMaterialsForChapter(chart: ChartFacts, chapter: ChapterId): ChapterMaterial {
  const a = analysisOf(chart);
  const cap = MATERIAL_CAPS[chapter];
  let keys: string[];
  if (chapter === "answer") {
    const mapped = ANSWER_CHAPTER[classifyQuestion(chart.question, chart.concern)];
    const base = mapped ? a.chapterPlan[mapped] : a.chapterPlan.intro;
    keys = base.filter((k) => !k.startsWith("wolun:") && !k.startsWith("seun:"));
  } else if (chapter === "threeYears") {
    // 두 해 세운만. 열두 달은 별도 줄(monthLinesForPrompt)로 준다
    keys = a.chapterPlan.threeYears.filter((k) => k.startsWith("seun:"));
  } else {
    keys = a.chapterPlan[chapter];
  }
  let items = byStrength(keys.map((k) => a.evidenceIndex[k]));
  // 대운 장은 지금 대운부터(현재 대운 → 앞 → 지난 순) 말고 전체 흐름 순서를 지킨다
  if (chapter === "daewoon") {
    const daeun = items.filter((e) => e.key.startsWith("daeun:")).sort((x, y) => Number(x.key.slice(6)) - Number(y.key.slice(6)));
    const rest = items.filter((e) => !e.key.startsWith("daeun:"));
    items = [...rest, ...daeun];
    return { chapter, items: items.slice(0, cap + 4) };
  }
  return { chapter, items: items.slice(0, cap) };
}



/* ---------------------------------------------------------------- 반복 예산 */

/** 자리 이름: 장마다 같은 말 최대 1번, 리포트 전체 최대 8번 — 재료에 남기는 장과 개수 */
export const PLACE_ALLOWANCE: Partial<Record<ChapterId, number>> = { myeongsik: 4, marriage: 1, love: 1, people: 1, career: 1 };
/** 십신 풀이 말은 각각 리포트 전체에서 최대 2번 */
export const GOD_PHRASE_LIMIT = 2;

export const PLACE_PHRASES = ["어린 시절 자리", "일터 자리", "속마음 자리", "말년 자리"] as const;
const PLACE_ALIAS: Record<string, string> = {
  "어린 시절 자리": "어릴 때 환경",
  "일터 자리": "일하는 곳",
  "속마음 자리": "속마음",
  "말년 자리": "나이 든 뒤",
};
/** 합쳐 쓰는 긴 이름도 같은 자리로 센다 */
const PLACE_RE = /어린 시절·집안 자리|사회·일터·부모 자리|속마음·배우자 자리|자녀·말년·결과 자리|어린 시절 자리|일터 자리|속마음 자리|말년 자리/g;
const PLACE_CANON: Record<string, string> = {
  "어린 시절·집안 자리": "어린 시절 자리",
  "사회·일터·부모 자리": "일터 자리",
  "속마음·배우자 자리": "속마음 자리",
  "자녀·말년·결과 자리": "말년 자리",
};

/** 십신 풀이 말(예: 꾸준히 쌓는 돈) → 같은 묶음의 짧은 말(돈 기운) */
const GOD_ENTRIES = (Object.keys(TEN_GOD_EASY) as TenGod[]).map((g) => ({ phrase: TEN_GOD_EASY[g], alias: GROUP_SHORT[groupOfGod(g)] }));
const GOD_RE = new RegExp(GOD_ENTRIES.map((e) => e.phrase).sort((a, b) => b.length - a.length).join("|"), "g");
const GOD_ALIAS = new Map(GOD_ENTRIES.map((e) => [e.phrase, e.alias]));

const REPORT_ORDER: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

type Allocated = { text: Map<string, string>; months: Map<string, string> };
const allocCache = new Map<string, Allocated>();

function chartKey(chart: ChartFacts): string {
  return `${chart.gender}|${chart.asOf}|${chart.age}|${chart.pillars.year.stem}${chart.pillars.year.branch}${chart.pillars.month.stem}${chart.pillars.month.branch}${chart.pillars.day.stem}${chart.pillars.day.branch}${chart.pillars.hour?.stem ?? ""}${chart.pillars.hour?.branch ?? ""}|${chart.question ?? ""}|${chart.concern}`;
}

/** 근거 문장에 그해 만 나이를 붙인다(과거 연도) — 나이는 코드 값만 쓰게 한다 */
function withAge(chart: ChartFacts, e: Evidence): string {
  if (e.kind !== "pastYear") return e.plain;
  const y = Number(e.key.slice(5));
  const age = analysisOf(chart).pastScan.find((x) => x.year === y)?.age;
  return age == null ? e.plain : e.plain.replace("무렵", `무렵(그해 만 ${age}세)`);
}

/**
 * 장 순서대로 한 번에 자리 이름·십신 풀이 말의 사용 예산을 나눠, 장마다 재료 문장을 정한다.
 * 예산을 넘는 말은 같은 묶음의 짧은 말로 바꿔서 넘긴다(프롬프트는 그 말을 이 장의 맥락으로 다시 풀게 한다).
 */
function allocate(chart: ChartFacts): Allocated {
  const key = chartKey(chart);
  const hit = allocCache.get(key);
  if (hit) return hit;
  const godLeft = new Map<string, number>(GOD_ENTRIES.map((e) => [e.phrase, GOD_PHRASE_LIMIT]));
  const text = new Map<string, string>();
  const months = new Map<string, string>();
  const a = analysisOf(chart);
  for (const ch of REPORT_ORDER) {
    const placeLeft = PLACE_ALLOWANCE[ch] ?? 0;
    let placeUsed = 0;
    const usedPlaces = new Set<string>();
    const render = (raw: string): string => {
      const placed = raw.replace(PLACE_RE, (m) => {
        const canon = PLACE_CANON[m] ?? m;
        if (placeUsed < placeLeft && !usedPlaces.has(canon)) {
          usedPlaces.add(canon);
          placeUsed += 1;
          return m;
        }
        return PLACE_ALIAS[canon];
      });
      return placed.replace(GOD_RE, (m) => {
        const left = godLeft.get(m) ?? 0;
        if (left > 0) {
          godLeft.set(m, left - 1);
          return m;
        }
        return GOD_ALIAS.get(m) ?? m;
      });
    };
    for (const e of rawMaterialsForChapter(chart, ch).items) text.set(`${ch}|${e.key}`, render(withAge(chart, e)));
    if (ch === "threeYears") {
      for (const w of a.wolun.filter((x) => x.id.slice(6).startsWith(`${chart.yearRoles.main}-`))) {
        months.set(w.id.slice(6), render(w.reasons[0] ? firstSentences(w.reasons[0], 2) : ""));
      }
    }
  }
  if (allocCache.size >= 4) allocCache.delete(allocCache.keys().next().value as string);
  const out = { text, months };
  allocCache.set(key, out);
  return out;
}

export function materialsForChapter(chart: ChartFacts, chapter: ChapterId): ChapterMaterial {
  const al = allocate(chart);
  const raw = rawMaterialsForChapter(chart, chapter);
  return { chapter, items: raw.items.map((e) => ({ ...e, plain: al.text.get(`${chapter}|${e.key}`) ?? e.plain })) };
}

export function materialsForJob(chart: ChartFacts, jobId: string): ChapterMaterial[] {
  return (JOB_CHAPTERS[jobId] ?? []).map((c) => materialsForChapter(chart, c));
}

/** 신년 한 달의 이유(자리·풀이 말 예산을 거친 문장). 열두 달 근거 줄과 프롬프트가 같은 문장을 쓴다 */
export function monthReasonText(chart: ChartFacts, ym: string): string {
  return allocate(chart).months.get(ym) ?? "";
}

const MONTH_LABEL: Record<string, string> = { 기회: "좋은 달", 재물: "좋은 달", 귀인: "좋은 달", 연애: "좋은 달", 다지기: "다지기 달", 휴식: "쉬어 가는 달", 주의: "조심할 달" };

/** 신년 열두 달: 달마다 코드가 정한 이름과 가장 센 이유 한 가지(없으면 이름만) */
export function monthLinesForPrompt(chart: ChartFacts): string[] {
  const a = analysisOf(chart);
  const al = allocate(chart);
  return a.wolun
    .filter((w) => w.id.slice(6).startsWith(`${chart.yearRoles.main}-`))
    .map((w) => {
      const ym = w.id.slice(6);
      const t = a.monthTags.find((x) => x.ym === ym)!;
      const reason = al.months.get(ym) ?? "";
      return `- ${ym} · ${MONTH_LABEL[t.tag]}${w.moving ? " · 움직임 큰 달" : ""}${reason ? ` — ${reason}` : ""}`;
    });
}

export const MATERIAL_RULES = [
  "[근거 재료 사용 규칙]",
  "- 모든 문단은 아래 근거 중 하나 이상을 딛고 선다. 근거에 없는 성격 묘사·덕담·누구에게나 맞는 말은 쓰지 않는다.",
  "- 강도 3 근거는 반드시 본문에서 풀어 쓴다(그 뜻이 본문에 나와야 한다). 강도 순서대로 비중을 둔다.",
  "- 근거 문장은 '뜻'으로만 쓴다. 문장을 그대로 베끼지 말고 네 말과 이 사람의 생활 장면(구체 장면 2개 이상)으로 풀어 써라. 근거 문장과 8어절 이상 똑같으면 안 된다.",
  "- 근거 재료의 쉬운 말('꾸준히 쌓는 돈' 같은 따옴표 속 풀이, 어린 시절 자리·일터 자리·속마음 자리·말년 자리)은 이 리포트 전체에서 횟수가 정해져 있다. 따옴표 말은 각각 리포트 전체 최대 2번, 자리 이름은 장마다 최대 1번(리포트 전체 8번)이다. 재료에 이미 다른 말로 바뀌어 있으면(예: '돈 기운', '일하는 곳') 그 말도 그대로 되풀이하지 말고 이 장의 맥락에 맞는 구체적인 표현으로 바꿔 써라. 새 십신·구조를 지어내지 않는다.",
  "- 재료는 판정 투로 적혀 있다. '해로운 쪽·이로운 쪽·풀리는 방향·균형을 깨서·힘이 붙어' 같은 표현은 본문에 쓰지 말고, 이 사람의 생활 장면(일·돈·사람·집)의 말로 풀어 써라.",
  "- 과거 연도 재료에 '(그해 만 N세)'가 있으면 나이는 그 값만 쓴다. 나이를 새로 계산하거나 지어내지 않는다. 재료에 없는 연도의 나이는 말하지 않는다.",
  "- 도화·역마·화개·천을귀인·문창귀인(양인·괴강은 근거에 있을 때만)은 근거 재료에 나온 것만 쓰고, 처음 나올 때 한 문장으로 쉽게 풀어 준다. 백호·공망은 쓰지 않는다.",
  "- 성격·성향은 현재형으로 자신 있게 쓰고, '~했을 수 있어'는 과거 연도 사건에만 쓴다. 과거 연도는 근거에 적힌 연도만, 단정 없이 '~했을 수 있어'로 쓴다.",
  "- 몸에 관한 말은 컨디션·생활 습관까지만. 앞으로의 수술·질병·사고는 예측하지 않는다. 과거는 '몸을 돌봐야 할 일이 생겼을 수 있어' 수준이다.",
].join("\n");

export function formatMaterialsForPrompt(chart: ChartFacts, jobId: string): string {
  const mats = materialsForJob(chart, jobId);
  const lines: string[] = [MATERIAL_RULES];
  for (const m of mats) {
    lines.push("", `[근거 재료 — ${m.chapter} · 강도 높은 순]`);
    m.items.forEach((e, i) => {
      const text = e.key.startsWith("seun:") || e.key.startsWith("wolun:") ? firstSentences(e.plain, 4) : e.plain;
      lines.push(`${i + 1}. (강도 ${e.strength}) ${text}`);
    });
    if (m.chapter === "threeYears") lines.push("", "[신년 열두 달 — 달 이름·별점은 코드가 붙인다. 각 달 풀이는 이 이유를 뜻으로 풀어 쓴다]", ...monthLinesForPrompt(chart));
  }
  return lines.join("\n");
}
