/**
 * 장별 근거 재료 — 해석 엔진(analysis)이 계산한 근거 중 그 장에 배정된 것만, 강도 순으로 프롬프트에 넘긴다.
 * 프롬프트는 이 문장의 '뜻'만 쓰게 하고(그대로 베끼면 감사 경고), 강도 3 근거가 본문에 반영되지 않으면 감사 치명이다.
 */
import { allocatedTraitLines } from "./allocation";
import { cardLinesForPrompt } from "./chapter-cards";
import { questionPhraseOf, situationLinesFor } from "./question-intent";
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId, Evidence } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { GROUP_SHORT, TEN_GOD_EASY, groupOfGod, type TenGod } from "../saju/analysis/tables";
import { adjustParticle } from "../ko-particle";
import { childPremise, classifyQuestion, type QuestionType } from "./question-type";
import { agePhraseOf, futureYearLine, heavyMonthText, letterHopeLine, monthLife, yearFlowLine, yearLifeText } from "./life-language";
import { buildTimingPlan, daewoonStartLabel } from "./timing-plan";
import { daewoonGrades } from "./daewoon-grade";
import { adviceBlockForPrompt, coreAdviceBlockForPrompt } from "./advice-themes";
import { answerEvidence, QUESTION_RULES, questionRuleLines, typeOfChart } from "./question-rules";
import { hasQuestion } from "./topic-policy";
import { elementMeaningBlock, traitBlockForPrompt } from "./trait-owners";
import { findLowestEnergyMonth } from "../saju/preview";
import type { FieldId } from "../saju/analysis/fields";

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
  child: "marriage",
  health: "health",
  family: "people",
  move: null,
  exam: "career",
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
    const special = answerEvidence(chart);
    if (special) return { chapter, items: special };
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

/** 자리 이름을 짧은 말로 바꾼 뒤 앞말 받침에 맞게 조사를 다시 계산한다("어릴 때 환경와"→"어릴 때 환경과", "'재주 기운'로"→"'재주 기운'으로") */
const ALIAS_WORDS = [...new Set([...Object.values(PLACE_ALIAS), ...GOD_ENTRIES.map((e) => e.alias)])].sort((a, b) => b.length - a.length);
const ALIAS_PARTICLE_RE = new RegExp(`(${ALIAS_WORDS.join("|")})(['’”」]?)(으로|로|은|는|이|가|을|를|과|와)(?![가-힣])`, "g");
export function fixAliasParticles(text: string): string {
  return text.replace(ALIAS_PARTICLE_RE, (_m, word: string, close: string, particle: string) => `${word}${close}${adjustParticle(word, particle)}`);
}

/** 구조 근거 뒤의 괄호 자리 표시("(어릴 때 환경·일하는 곳)")를 지운다 — 자리가 뜻에 꼭 필요한 근거(일지·배우자 자리)에는 남긴다 */
const PLACE_PAREN_RE = /\s*\((?=[^()]*(?:어린 시절|어릴 때|일하는 곳|일터|속마음|말년|나이 든 뒤|집안))[^()]*\)/g;
export function stripPlaceParens(text: string): string {
  return text.replace(PLACE_PAREN_RE, "");
}

/** 미혼·선택 안 함이면 자녀 영역 단어는 "가족"으로 쓴다('자녀'·'아이'는 결혼·가정 장의 자녀 소제목과 기혼 경로에서만) */
export function familyWordForSingle(text: string): string {
  return text
    .replace(/자녀(와|과|가|이|는|은|를|을|의|도|에게|에|로)?(?![가-힣]*[을를이가은는와과])/g, (_m, p?: string) => `가족${p ? adjustParticle("가족", p) : ""}`)
    .replace(/(?<![가-힣])아이(와|과|가|이|는|은|를|을|의|도|에게|에|로)?(?![가-힣])/g, (_m, p?: string) => `가족${p ? adjustParticle("가족", p) : ""}`);
}

const REPORT_ORDER: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

type Allocated = { text: Map<string, string> };
const allocCache = new Map<string, Allocated>();

function chartKey(chart: ChartFacts): string {
  return `${chart.gender}|${chart.maritalStatus}|${chart.asOf}|${chart.age}|${chart.pillars.year.stem}${chart.pillars.year.branch}${chart.pillars.month.stem}${chart.pillars.month.branch}${chart.pillars.day.stem}${chart.pillars.day.branch}${chart.pillars.hour?.stem ?? ""}${chart.pillars.hour?.branch ?? ""}|${chart.question ?? ""}|${chart.concern}`;
}

/** 과거 연도 근거에 코드가 계산한 만 나이를 "2019년, 25세가 되는 해에 …"처럼 완성된 숫자 표현으로 넣는다(괄호 재료 형식 없음) */
function withAge(chart: ChartFacts, e: Evidence): string {
  if (e.kind !== "pastYear") return e.plain;
  const y = Number(e.key.slice(5));
  const age = analysisOf(chart).pastScan.find((x) => x.year === y)?.age;
  return age == null ? e.plain : e.plain.replace(`${y}년 무렵 `, `${y}년, ${agePhraseOf(chart, y)}에 `);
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
    for (const e of rawMaterialsForChapter(chart, ch).items) {
      // 대운 장 본문에는 나이를 쓰지 않는다(나이는 코드가 만든 대운 목록에만 있다)
      let raw = ch === "daewoon" ? e.plain : withAge(chart, e);
      if (e.kind === "structure") raw = stripPlaceParens(raw);
      let out = fixAliasParticles(render(raw));
      if (!childPremise(chart) && ch !== "marriage") out = familyWordForSingle(out);
      text.set(`${ch}|${e.key}`, out);
    }
  }
  if (allocCache.size >= 4) allocCache.delete(allocCache.keys().next().value as string);
  const out = { text };
  allocCache.set(key, out);
  return out;
}

export function materialsForChapter(chart: ChartFacts, chapter: ChapterId): ChapterMaterial {
  const al = allocate(chart);
  const raw = rawMaterialsForChapter(chart, chapter);
  return {
    chapter,
    items: raw.items.map((e) => {
      // 복기·신년운은 오행·자리 이름 없이 생활 언어로만 준다(그해 점수가 정한 대표 분야·기회/주의)
      if ((chapter === "threeYears" || chapter === "futureLetters") && e.key.startsWith("seun:")) return { ...e, plain: yearLifeText(chart, Number(e.key.slice(5))) || e.plain };
      return { ...e, plain: al.text.get(`${chapter}|${e.key}`) ?? e.plain };
    }),
  };
}

export function materialsForJob(chart: ChartFacts, jobId: string): ChapterMaterial[] {
  return (JOB_CHAPTERS[jobId] ?? []).map((c) => materialsForChapter(chart, c));
}

export const MATERIAL_RULES = [
  "[근거 재료 사용 규칙]",
  "- 모든 문단은 아래 근거 중 하나 이상을 딛고 선다. 근거에 없는 성격 묘사·덕담·누구에게나 맞는 말은 쓰지 않는다.",
  "- 강도 3 근거는 반드시 본문에서 풀어 쓴다(그 뜻이 본문에 나와야 한다). 강도 순서대로 비중을 둔다.",
  "- 근거 문장은 '뜻'으로만 쓴다. 문장을 그대로 베끼지 말고 네 말과 이 사람의 생활 장면(구체 장면 2개 이상)으로 풀어 써라. 근거 문장과 8어절 이상 똑같으면 안 된다.",
  "- 근거 재료의 쉬운 말('꾸준히 쌓는 돈' 같은 따옴표 속 풀이, 어린 시절 자리·일터 자리·속마음 자리·말년 자리)은 이 리포트 전체에서 횟수가 정해져 있다. 따옴표 말은 각각 리포트 전체 최대 2번, 자리 이름은 장마다 최대 1번(리포트 전체 8번)이다. 재료에 이미 다른 말로 바뀌어 있으면(예: '돈 기운', '일하는 곳') 그 말도 그대로 되풀이하지 말고 이 장의 맥락에 맞는 구체적인 표현으로 바꿔 써라. 새 십신·구조를 지어내지 않는다.",
  "- 재료는 판정 투로 적혀 있다. '해로운 쪽·이로운 쪽·풀리는 방향·균형을 깨서' 같은 표현은 본문에 쓰지 말고, 이 사람의 생활 장면(일·돈·사람·집)의 말로 풀어 써라.",
  "- 재료에 적힌 'N세가 되는 해' 같은 나이는 그 값만 쓴다(그 해 생일이 지난 뒤의 만 나이). 나이를 새로 계산하거나 지어내지 않는다. 재료에 없는 연도의 나이는 말하지 않는다. 나이가 적힌 연도와 다른 숫자 나이를 붙이지 않는다.",
  "- 도화·역마·화개·천을귀인·문창귀인(양인·괴강은 근거에 있을 때만)은 근거 재료에 나온 것만 쓰고, 처음 나올 때 한 문장으로 쉽게 풀어 준다. 백호·공망은 쓰지 않는다.",
  "- 성격·성향은 현재형으로 자신 있게 쓴다. 과거 연도는 근거에 적힌 연도만, '~였을 거야', '~가 있었지?'처럼 확신형으로 쓴다('반드시 ~했다'처럼 100%를 못 박는 말만 피한다). 재료의 '~해·~일 수 있어' 같은 완곡한 어미는 '~해·~가 들어와·~할 거야'처럼 확신형으로 바꿔 쓴다.",
  "- 몸에 관한 말은 컨디션·생활 습관까지만. 앞으로의 수술·질병·사고는 예측하지 않는다. 지난 해의 건강·몸 사건은 어떤 표현으로도 추측하지 않는다(몸을 돌봐야 할 일이 있었을 거야도 쓰지 않는다).",
].join("\n");

/** 이 장이 말할 수 있는 달·미래 연도(코드가 정한 시기 배정표). 배정되지 않은 달·미래 연도는 이 장에서 쓰지 않는다 */
export function timingBlockForPrompt(chart: ChartFacts, chapters: ChapterId[]): string[] {
  const plan = buildTimingPlan(chart);
  const married = plan.married;
  // 구조 변경: 공통 사실표를 모든 장에 주지 않고, 장별 배정표(allocation.ts)에서 이 장이 맡은 성향·사실·장면만 준다
  const lines: string[] = [...allocatedTraitLines(chart, chapters, plan.questionChapter)];
  const ym = (v: string) => `${v.slice(0, 4)}년 ${Number(v.slice(5, 7))}월`;
  // 달·해를 넘길 때 좋은 시기/조심할 시기를 같이 넘긴다(본문 평가가 열두 달 태그와 반대로 나오지 않게)
  const tagByYm = new Map(analysisOf(chart).monthTags.map((t) => [t.ym, t.tag]));
  const polOfTag = (tag: string | undefined): string => (tag === "주의" ? "조심할 시기" : tag === "휴식" ? "쉬어 가는 시기" : "좋은 시기");
  const ymp = (v: string) => `${ym(v)}(${polOfTag(tagByYm.get(v))})`;
  const yl = (ys: number[]) => (ys.length ? ys.map((y) => `${y}년(${agePhraseOf(chart, y)})`).join(" · ") : "없음");
  for (const ch of chapters) {
    const t = plan.chapters[ch];
    if (ch === "threeYears" || ch === "intro" || ch === "myeongsik" || ch === "gaewoon") continue;
    lines.push("", `[시기 배정 — ${ch} · 이 장에서 쓸 수 있는 달과 연도. 이 밖의 구체적인 달과 2028년 이후 연도는 쓰지 않는다]`);
    if (ch === "daewoon") {
      lines.push("- 대운은 구간마다 1~2문장으로만 풀고, 나머지 비중은 아래 연도 흐름(연 단위)으로 말한다. 달은 쓰지 않는다.");
      lines.push(`- 아래 연도 중 최소 ${Math.min(3, plan.daewoonYears.length)}개 연도를 본문(지금 지나는 구간·앞으로의 흐름)에서 '2027년에는 ~'처럼 연도로 풀어 쓴다. 연도 없이 대운 이야기만 하면 안 된다.`);
      lines.push("- 대운 평가는 사주 데이터 daewoon의 gradeLabel을 그대로 따른다: '부담이 커서 지키는 구간'을 안정·무난·가장 좋다고 쓰지 않고, '도움은 이어지지만 부담이 함께 커지는 구간'을 '가장 안정적'이라 쓰지 않는다. 같은 대운은 장 안에서 한 가지로만 평가한다.");
      for (const y of plan.daewoonYears) lines.push(`- ${yearFlowLine(chart, y, false)}`);
      {
        const shown = chart.daewoon.slice(0, 8);
        const last = shown[shown.length - 1];
        if (last) lines.push(`- 대운 목록은 ${(last.startDate ?? String(last.startYear)).slice(0, 4)}년에 시작하는 대운에서 끝난다. 그 뒤의 연도나 '~년에 시작하는 구간'을 지어내지 않는다. 나이는 본문에 쓰지 않고 연도로만 말한다.`);
      }
      continue;
    }
    lines.push(...situationLinesFor(chart, ch));
    // 지금 지나는 대운 평가는 코드가 정한 한 값이다(분야 장이 대운 장과 반대로 말하지 않게)
    {
      const g = chart.currentDaewoonIndex >= 0 ? daewoonGrades(chart).find((x) => x.index === chart.currentDaewoonIndex) : undefined;
      if (g) lines.push(`- 지금 지나는 대운 평가(코드 판정): "${g.label}". 이 장에서 지금의 대운·구간을 말할 때 이 평가와 반대로 쓰지 않는다(부담 구간을 "돈길이 열리는·도움이 이어지는" 구간이라고, 도움 구간을 "부담이 큰" 구간이라고 쓰지 않는다). 분야별 이야기는 이 평가 안에서 한다.`);
    }
    if (ch === "futureLetters") {
      lines.push(`- 편지에서 쓸 수 있는 달: ${t.months.length ? t.months.map(ymp).join(" · ") : "없음(달을 쓰지 않는다)"} (편지 전체 최대 3번)`);
      lines.push(`- 마지막 한두 문장은 이 해를 기대하는 말로 끝낸다: ${letterHopeLine(chart, plan.letter.year, plan.letter.fields)}`);
      continue;
    }
    if (ch === "answer") {
      lines.push(`- 쓸 수 있는 달: ${t.months.length ? t.months.map(ymp).join(" · ") : "없음"}`);
      if (t.childPlan) lines.push(`- 말할 수 있는 이후 연도(2028년 이후): ${t.futureYears.length ? t.futureYears.join("년 · ") + "년" : "없음"}`);
      if (t.outlook) {
        const o = t.outlook;
        const f = CHAPTER_FIELD_OF[plan.questionChapter ?? "money"] ?? "money";
        lines.push(
          o.basis.startsWith("daewoon:")
            ? `- 2028년 이후 전망 1개: ${plan.questionChapter === "career" ? "일" : "돈"}은 ${chart.yearRoles.main}년에 연 길이 ${daewoonStartLabel(chart, o.year) ?? `${o.year}년`}부터 더 크게 넓어져. 규모가 커지는 만큼 관리도 필요해(관리 문구 필수).`
            : `- 2028년 이후 전망 1개: ${futureYearLine(chart, o.year, f, t.futureNotes?.[o.year] ?? "good")}`,
        );
      }
      continue;
    }
    lines.push(`- 쓸 수 있는 달: ${t.months.length ? t.months.map(ymp).join(" · ") : "없음(구체적인 달을 쓰지 않는다)"}`);
    // 연애·결혼 장의 달은 신년운 열두 달의 같은 달에 붙은 표식 문장과 같은 방향으로 설명한다(같은 배정표에서 나온 달이다)
    if (ch === "love" || ch === "marriage") {
      for (const v of t.months) {
        const mk = monthLife(chart, v)?.marker;
        if (mk) lines.push(`- 열두 달의 ${ym(v)}에는 "${mk}"라고 적혀 있다. 이 달은 그 말과 같은 방향(무엇을 하기에 맞는 달인지)으로만 설명하고, 다른 일에 좋다고 하지 않는다.`);
      }
    }
    const field = CHAPTER_FIELD_OF[ch];
    if (field) {
      lines.push(`- 말할 수 있는 이후 연도(2028년 이후): ${t.futureYears.length ? t.futureYears.join("년 · ") + "년" : "없음"}`);
      // 미혼 결혼 장: 만나는 해보다 이른 해는 결혼·자녀를 확신하지 않는 문장으로 바꾼다(만남 전 결혼 준비·자녀 확신 금지)
      const firstMeet = !married && ch === "marriage" && plan.marriage.meetYears.length ? Math.min(...plan.marriage.meetYears) : null;
      for (const y of t.futureYears) {
        if (firstMeet != null && y < firstMeet) {
          lines.push(`  · [만나기 전의 해] ${y}년(${agePhraseOf(chart, y)}): 아직 상대를 만나기 전이라 결혼 이야기가 구체적으로 오가는 해가 아니야. 마음의 기준을 차분히 정리하는 해로만 쓴다(결혼 준비·자녀가 온다는 확신 문장 금지)`);
          continue;
        }
        lines.push(`  · [${(t.futureNotes?.[y] ?? "good") === "caution" ? "조심할 해" : "좋은 해"}] ${futureYearLine(chart, y, field, t.futureNotes?.[y] ?? "good")}`);
      }
      lines.push(`- ${t.futureYears.length ? "이 장은 이후 연도를 위 줄의 해로만 말하고, 그 해의 평가는 줄의 ‘년(나이): ’ 뒤 문장을 글자 그대로 본문에 넣는다(앞뒤 이어 쓰는 말은 자유, 평가 문장은 바꾸지 않는다). 대운 설명은 1~2문장으로 줄인다. 조심하라고 적힌 해만 조심으로, 나머지는 좋은 쪽으로 쓴다." : "이 장은 2028년 이후 연도를 쓰지 않는다."}`);
      {
        const ys = [chart.yearRoles.review, chart.yearRoles.main];
        lines.push(`- ${ys[0]}년과 ${ys[1]}년은 이 장에서 언급하지 않는다(그 두 해의 흐름은 복기·신년운이 맡는다). 위에 배정된 연도와 달 밖의 해는 좋다·나쁘다를 말하지 않는다.`);
      }
      if (ch === "health") lines.push("- 건강은 '위험 신호가 있는 해 1개 + 습관 만들기 좋은 해 1개' 형식으로 쓴다(병명·수술·사고 예측 금지).");
    }
    if (hasQuestion(chart) && plan.questionChapter === ch && plan.questionMonths.length) {
      // 같은 분야 장은 질문 장의 결론을 연 단위로 한 줄 받아 쓰고 뒤집지 못한다
      const qy = plan.questionMonths[0].slice(0, 4);
      lines.push(`- 질문 장의 결론(연 단위, 이 분야 장은 이 결론을 뒤집거나 다르게 말하지 못한다): ${qy}년 안에 ${questionPhraseOf(chart.question, chart.concern, chart.maritalStatus)}에 맞는 흐름이 열려 있어. 이 분야를 다루는 문단 중 한 곳에서 이 결론을 한 줄로 먼저 말하고, "곧바로 하기보다 미뤄라·연습부터" 같은 반대 결론은 쓰지 않는다.`);
    }
    if (hasQuestion(chart) && plan.questionChapter === ch) {
      lines.push(`- 이 장은 질문 주제(${QUESTION_RULES[typeOfChart(chart)].label})를 2~3문장으로만 다룬다. 이 장은 질문과 같은 분야라 구체적인 달은 하나도 쓰지 않는다(달은 질문 장이 맡는다). 구조·습관 중심으로 쓰고, 시기는 연 단위(해)로만 말한다. 질문 장이 답한 시기와 직답을 되풀이하지 않고, 이 장 본래 주제(구조·관리)는 근거대로 충분히 쓴다. 다른 장을 가리키는 말("자세한 시기는 질문 장에서", "질문 장에서 다뤘다" 등)은 쓰지 않는다.`);
    }
    if (ch === "marriage") {
      const m = plan.marriage;
      if (married) {
        lines.push(`- 서로 멀어져 조심할 해: ${yl(m.cautionYears)}`);
      } else {
        if (m.meetYears.length) lines.push(`- 결혼 준비 행동(양가 인사·상견례·살림 합치기·이사·날짜 잡기·혼수)은 만나는 해(${Math.min(...m.meetYears)}년)보다 이른 해·달에는 쓰지 않는다. 그 전의 달은 결혼관·생활 기준을 정리해 두는 달로만 쓴다.`);
        if (chart.maritalStatus === "single") {
          lines.push(`- 만남의 흐름이 열리는 해: ${yl(m.meetYears)} → 관계가 깊어질 수 있는 흐름의 해: ${yl(m.marryYears)} (만나는 해를 한 번 짚고 이어지는 해까지 한 흐름으로 말한다. "결혼한다·만난다"로 확정하지 않고 흐름으로 쓴다)`);
        } else {
          const gentle = chart.maritalStatus === "widowed" ? "마음이 준비된다면" : "원한다면";
          lines.push(`- 새 동반자와의 관계가 깊어질 수 있는 흐름의 해(${gentle}): ${yl(m.marryYears)} (혼인 상태가 ${chart.maritalStatus === "unknown" ? "입력되지 않았으니 '배우자가 있다면·혼자라면'으로 조건부" : "이혼·사별이라 첫 결혼·양가 인사·신혼 살림을 전제하지 않고"} 쓴다. 만남·재혼을 확정하지 않고 흐름으로 쓴다)`);
        }
      }
      if (chart.age >= 55) {
        // 55세 이상: 출산 전제("앞으로 아이 인연")를 쓰지 않고 자녀·손주·아랫세대와의 관계로 쓴다(입력 자녀 값을 따른다)
        const byInput =
          chart.children === "no"
            ? "자녀 없음으로 입력했다 → 자녀가 있다고 말하지 않고 조카·후배·제자 같은 아랫세대와의 인연으로만 쓴다"
            : chart.children === "yes"
              ? "자녀 있음으로 입력했다 → 자녀와의 관계(거리·대화·기대)를 중심으로, 손주가 있는지는 단정하지 않는다"
              : "자녀 유무는 입력에 없다 → '자녀가 있다면'처럼 조건으로 쓰고 있다고도 없다고도 단정하지 않는다";
        lines.push(`- [자녀 소제목·55세 이상] "자녀가 있다면 자녀와의 관계, 손주나 아랫세대와의 인연"으로 쓴다. 출산·임신·'앞으로 아이 인연이 닿는다면'·'아이 인연이 선명해지는 해'는 쓰지 않고 이 항목의 해는 짚지 않는다(장 지시의 자녀 예시 문구보다 이 줄이 먼저다). ${byInput}.`);
      } else {
      const childWord = married ? "자녀와의 관계" : "자녀 인연";
      const firstMeetY = !married && m.meetYears.length ? Math.min(...m.meetYears) : null;
      const earlyChild = firstMeetY != null && m.childYears.some((y) => y < firstMeetY);
      lines.push(
        earlyChild
          ? `- ${childWord}의 해(${yl(m.childYears)})가 만나는 해(${firstMeetY}년)보다 이르다 → 이 해는 "아이에 대한 생각이 구체해지는 해" 정도로만 쓴다(아이가 온다·가족이 는다·준비한다고 확신하지 않는다)`
          : m.childYears.length
          ? `- ${childWord}${adjustParticle(childWord, "이")} 선명해지는 해: ${yl(m.childYears)} (이 해는 ${married ? "자녀가 있다면 그 관계가 선명해지는 해" : "아이 인연이 닿는다면 그 흐름이 선명해지는 해"}처럼 조건으로 짚는다. 자녀가 있다·생긴다고 확정하지 않는다)`
          : `- ${childWord}${childWord.endsWith("계") ? "는" : "은"} 이 장에서는 자녀 항목의 해를 말하지 않는다(자녀와의 관계 스타일을 2~3문장으로).`,
      );
      }
    }
    if (ch === "love") {
      const m = plan.marriage;
      lines.push(married ? `- 부부 사이가 특히 가까워지는 해: ${yl(plan.chapters.love.futureYears)}` : `- ${chart.maritalStatus === "single" ? "인연이 닿기 쉬운 흐름이 열리는 해" : "마음을 나눌 관계가 가까워지는 흐름의 해"}: ${yl(m.meetYears)} (확정하지 않고 흐름으로 쓴다)`);
    }
  }
  return lines;
}

/** 건강운이 말하는 가장 약한 기운(엔진 근거 key element:weakest:*) */
export function weakestElements(chart: ChartFacts): string[] {
  return analysisOf(chart)
    .facets.filter((e) => e.key.startsWith("element:weakest:"))
    .map((e) => e.key.slice("element:weakest:".length));
}

const WEAK_GUIDE: Record<string, string> = {
  수: "몸이 차가워지고 붓는 쪽 → 찬 음료·찬물·냉수·얼음·시원한 물을 권하지 않는다. 따뜻한 물·미지근한 물, 몸을 덥히는 습관을 권한다(더운 날에도 찬 음료 대신 미지근한 물)",
  화: "머리가 달아오르고 잠이 얕아지는 쪽 → 늦은 밤 자극적인 음식·카페인·뜨겁게 달아오르는 환경을 권하지 않는다",
  토: "속이 더부룩하고 식사 리듬이 흐트러지는 쪽 → 차갑고 기름진 음식, 불규칙한 식사를 권하지 않는다",
  금: "호흡이 얕아지고 목·피부가 건조해지는 쪽 → 건조한 환경, 마른 공기를 권하지 않는다. 물을 자주 마시는 습관은 괜찮다",
  목: "눈·목·어깨가 뻣뻣해지는 쪽 → 오래 앉아 있기, 몸을 웅크리는 습관을 권하지 않는다",
};

/** 태어난 달의 온도(코드): 여름달 더운 쪽, 겨울달 찬 쪽. 건강운과 개운법은 몸의 온도를 이 값과 반대로 말하지 않는다 */
export function bodyTemperature(chart: ChartFacts): "hot" | "cold" | "neutral" {
  const b = chart.pillars.month.branch;
  return "巳午未".includes(b) ? "hot" : "亥子丑".includes(b) ? "cold" : "neutral";
}

/** 가장 약한 기운의 몸 설명(월령 온도와 반대로 말하지 않는다) */
export function weakGuide(e: string, chart: ChartFacts): string {
  const t = bodyTemperature(chart);
  if (e === "수" && t === "hot") return "몸에 열이 쌓이고 입이 마르며 피로가 쌓이는 쪽 → 늦은 밤 자극적인 음식·카페인·뜨거운 환경을 권하지 않는다. 찬 음료·얼음물을 몰아 마시는 것도 권하지 않고, 미지근한 물을 자주 마시는 습관을 권한다";
  if (e === "화" && t === "cold") return "몸이 차고 손발이 시려 움츠러드는 쪽 → 찬 음식·차가운 바닥·과한 냉방을 권하지 않는다. 따뜻한 차·보온을 권한다";
  return WEAK_GUIDE[e] ?? "";
}

/** 개운법 장에 넘기는 건강 요점: 건강운과 반대되는 생활 조언(찬 음료 피하라 ↔ 시원한 물)을 막는다 */
export function healthHintForGaewoon(chart: ChartFacts): string[] {
  const ws = weakestElements(chart);
  if (!ws.length) return [];
  return [
    "",
    "[건강 요점 — 건강운 장과 같은 근거. 개운법의 생활 조언은 이 요점과 반대로 말하지 않는다]",
    ...ws.map((e) => `- 가장 약한 기운 ${e}: ${weakGuide(e, chart)}`),
  ];
}

const CHAPTER_FIELD_OF: Partial<Record<ChapterId, FieldId>> = { money: "money", career: "work", love: "bond", marriage: "marriage", health: "health", people: "people" };

/** 복기에서 특히 무거운 달의 생활 언어 재료 */
export function heavyMonthLine(chart: ChartFacts): string {
  const m = findLowestEnergyMonth(chart);
  const ym = `${chart.yearRoles.review}-${String(m).padStart(2, "0")}`;
  return `- ${chart.yearRoles.review}년 ${m}월 — 일어났을 일: ${heavyMonthText(chart, ym)}`;
}

export function formatMaterialsForPrompt(chart: ChartFacts, jobId: string): string {
  const mats = materialsForJob(chart, jobId);
  const lines: string[] = [MATERIAL_RULES];
  for (const m of mats) {
    lines.push("", `[근거 재료 — ${m.chapter} · 강도 높은 순]`);
    m.items.forEach((e, i) => {
      const text = e.key.startsWith("seun:") || e.key.startsWith("wolun:") ? firstSentences(e.plain, 4) : e.plain;
      lines.push(`${i + 1}. (강도 ${e.strength}) ${text}`);
    });
    if (m.chapter === "threeYears") {
      lines.push(
        "",
        "[복기에서 특히 무거운 달 — 생활 언어 재료]",
        heavyMonthLine(chart),
      );
    }
  }
  lines.push(...timingBlockForPrompt(chart, JOB_CHAPTERS[jobId] ?? []));
  lines.push(...adviceBlockForPrompt(JOB_CHAPTERS[jobId] ?? []));
  lines.push(...coreAdviceBlockForPrompt(JOB_CHAPTERS[jobId] ?? []));
  lines.push(...cardLinesForPrompt(chart, JOB_CHAPTERS[jobId] ?? []));
  lines.push(...traitBlockForPrompt(chart, JOB_CHAPTERS[jobId] ?? []));
  lines.push(...elementMeaningBlock(chart));
  if ((JOB_CHAPTERS[jobId] ?? []).includes("gaewoon")) lines.push(...healthHintForGaewoon(chart));
  if ((JOB_CHAPTERS[jobId] ?? []).includes("answer")) lines.push(...questionRuleLines(chart));
  return lines.join("\n");
}
