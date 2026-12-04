/**
 * 개인화 깊이 감사 — 장별로 배정된 근거가 본문에 반영됐는지, 재료 문장 복사, 같은 근거·과거 연도의 장 사이 반복,
 * 금지·계산 없는 신살, 미래 건강 예측, 과거 단정, 풀이 없는 용어 첫 등장, 뻔한 문장.
 * 순수 함수(AI 호출 없음). scripts/audit.ts가 결과를 치명(F)·참고(N)로 센다.
 */
import { ALLOWED_SINSAL, ENGINE_LEAK, FORBIDDEN_SINSAL } from "../ai/forbidden-phrases";
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId, Evidence } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { PLACE_PHRASES, materialsForChapter } from "./materials";
import { TEN_GOD_EASY } from "../saju/analysis/tables";
import { LETTER_MONTH_LIMIT, plannedMonthChapters, questionTypeOf, topicChapters } from "./topic-policy";
import { checkPlan } from "./audit-plan";
import { isDaewoonRangeEnd } from "./audit-checks";
import { ageInYear, buildTimingPlan } from "./timing-plan";

export type DepthFinding = { sev: "F" | "N"; code: string; section: string; line: number; snippet: string; note?: string };

const CHAPTER_IDS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

const STOP = new Set(["있어", "해서", "하는", "되는", "쉬워", "편이야", "때문", "그래서", "하지만", "에서", "으로", "이야", "있는", "같은", "자리", "기운"]);

/** 근거 plain에서 구별되는 낱말(3글자 이상 한글 덩어리 앞 3글자) */
function distinctTokens(plain: string): string[] {
  const out = new Set<string>();
  for (const w of plain.match(/[가-힣]{3,}/g) ?? []) {
    const t = w.slice(0, 3);
    if (!STOP.has(w) && !STOP.has(t)) out.add(t);
  }
  return [...out];
}

/** 본문에 이 근거가 반영됐는가: 키워드가 나오거나, 근거의 구별 낱말이 3개 이상 겹친다 */
/** 십성 묶음 근거(group:인성 등)는 "도움 기운"이라는 말이 아니어도 같은 뜻의 생활 말이 나오면 반영이다 */
const GROUP_SYNONYMS: Record<string, string[]> = {
  비겁: ["내 편", "나와 같은 기운", "나와 같은 힘", "경쟁자", "비슷한 기운"],
  식상: ["재주", "표현", "말솜씨", "아이디어"],
  재성: ["돈 기운", "돈 감각", "재물", "수입", "현실 감각"],
  관성: ["책임", "규칙", "압박", "윗사람", "조직"],
  인성: ["도움을 받", "도움이 되", "도와주는", "받쳐 주는", "받침", "배움", "배울", "스승", "선배", "보호"],
};

export function isReflected(text: string, ev: Evidence): boolean {
  // 힘의 세기 근거: "내 힘이 주변 기운보다 약한 편이야"는 "힘은 약한 편·타고난 힘·힘이 센 …"처럼 쓰면 반영이다
  if (ev.key === "strength" && /힘(?:이|은|도)?\s*(?:약|센|강|부족|넘)|약한\s*편|센\s*편|타고난\s*힘|힘의\s*세기/.test(text)) return true;
  const grp = /^group:(.+)$/.exec(ev.key)?.[1];
  if (grp && GROUP_SYNONYMS[grp]?.some((k) => text.includes(k))) return true;
  // 한 글자 오행 말(쇠·불·흙·물)은 "쇠 기운"처럼 기운과 함께 나올 때만 반영으로 본다
  if (ev.keywords.some((k) => (k.length >= 2 && text.includes(k)) || (k.length === 1 && "불흙쇠물".includes(k) && text.includes(`${k} 기운`)))) return true;
  const toks = distinctTokens(ev.plain);
  return toks.filter((t) => text.includes(t)).length >= 3;
}

const norm = (s: string) => s.replace(/[\s'"‘’“”「」()]+/g, " ").trim();

/** 근거 문장과 본문이 8어절 이상 연속으로 같은가 */
export function copiedRun(body: string, plain: string, n = 8): string | null {
  const b = ` ${norm(body)} `;
  for (const sent of plain.split(/(?<=[.!?])\s+/)) {
    const words = norm(sent).replace(/[.!?,]/g, "").split(" ").filter(Boolean);
    for (let i = 0; i + n <= words.length; i++) {
      const run = words.slice(i, i + n).join(" ");
      if (b.replace(/[.!?,]/g, "").includes(run)) return run;
    }
  }
  return null;
}

const GENERIC = [
  /사람마다\s*다르/,
  /노력하면\s*좋은\s*결과/,
  /마음먹기에\s*달렸/,
  /누구에게나\s*(?:있|찾아|올)/,
  /모든\s*일이\s*(?:다\s*)?잘\s*풀/,
  /행복한\s*일이\s*가득/,
  /좋은\s*일이\s*(?:많이\s*)?생길\s*거/,
  /항상\s*감사/,
  /긍정적인\s*마음(?:을|으로)\s*(?:가지|유지)/,
  /자신을\s*믿(?:고|어)\s*나아가/,
  /열심히\s*하면\s*(?:다\s*)?잘/,
];

const SINSAL_EASY: Record<string, RegExp> = {
  도화: /눈길|매력|끌/,
  역마: /움직|이동|옮|변화/,
  화개: /혼자|깊이|정신|예술/,
  천을귀인: /도와|도움/,
  문창귀인: /글|공부|시험|말/,
  양인: /날|밀어붙|강한|끈기/,
  괴강: /강한|극단|기질/,
};

/** 병·수술을 부정하거나 "되기 전에"로 막는 문장은 예언이 아니다("큰 병을 예측하는 게 아니라", "큰 병보다", "큰 병이 되기 전에") */
const NEGATED_HEALTH = /없이|아니라|걱정할|걱정하기|걱정하지|걱정\s*말|기보다|(?:게|건|것|말|뜻|얘기|이야기)\s*아니라|아니야|아닌|보다(?:는)?\s|되기\s*전|되지\s*않|오지\s*않|않아|없어|없는|없다|예측하는\s*게/;
const HEALTH_FUTURE = /(수술|(?<!수)입원|(?<![가-힣])암(?:에|이|을|으로|\s*진단)|큰\s*병|중병|질병|사고수|골절|응급실|사망|요절|목숨|세상을\s*떠)/;

function lines(md: string): { no: number; text: string }[] {
  return md.split("\n").map((t, i) => ({ no: i + 1, text: t })).filter((l) => l.text.trim() && !/^\s*(#|📜)/.test(l.text));
}

function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
}


/* ---------------------------------------------------------------- 달·자리·풀이 말·주제·나이 */

const PLACE_ANY = /어린 시절·집안 자리|사회·일터·부모 자리|속마음·배우자 자리|자녀·말년·결과 자리|어린 시절 자리|일터 자리|속마음 자리|말년 자리/g;
const PLACE_CANON: Record<string, string> = {
  "어린 시절·집안 자리": "어린 시절 자리",
  "사회·일터·부모 자리": "일터 자리",
  "속마음·배우자 자리": "속마음 자리",
  "자녀·말년·결과 자리": "말년 자리",
};
const MONTH_RE = /(?:\d{4}년\s*)?\d{1,2}월/g;

/** 코드가 붙인 목록 줄(대운 한눈에·개운 한눈에)과 장 안내 제목은 달 검사에서 뺀다 */
function proseLines(md: string): { no: number; text: string }[] {
  return md
    .split("\n")
    .map((t, i) => ({ no: i + 1, text: t }))
    .filter((l) => l.text.trim() && !/^\s*#/.test(l.text) && !/^\s*-\s/.test(l.text) && !/^\s*\*\*(?:대운|개운) 한눈에\*\*/.test(l.text) && !/^\s*📜/.test(l.text));
}

function monthMentions(text: string): string[] {
  return [...text.replace(/\d{4}년\s*12월\s*31일/g, "").matchAll(MONTH_RE)].map((m) => m[0]);
}

/** 질문 시기 결론에 나온 달(YYYY-MM) */
function timingYms(core?: { questionTiming?: string }): Set<string> {
  const out = new Set<string>();
  for (const m of (core?.questionTiming ?? "").matchAll(/(\d{4})년\s*(\d{1,2})월/g)) out.add(`${m[1]}-${String(Number(m[2])).padStart(2, "0")}`);
  return out;
}

const TOPIC_WORDS: Record<string, string> = {
  money: "돈|재물|금전|수입",
  career: "일|이직|직장|커리어",
  love: "사랑|연애|인연",
  marriage: "결혼|배우자",
  child: "자녀|임신|아이",
  health: "건강|몸",
  family: "가족|부모|자녀",
  move: "이사|집",
  exam: "시험|공부|합격",
  direction: "방향|진로",
};


function checkPolicies(chart: ChartFacts, secs: Record<string, string>, core: { questionTiming?: string } | undefined, add: (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) => void) {
  const mAllowed = plannedMonthChapters(chart);
  const tAllowed = topicChapters(chart);
  const a = analysisOf(chart);
  const qYms = new Set<string>([...timingYms(core), ...buildTimingPlan(chart).questionMonths]);
  const asOfM = /^(\d{4})-(\d{2})/.exec(chart.asOf);
  const readingMonth = asOfM ? `${asOfM[1]}년 ${Number(asOfM[2])}월` : "";
  const topicRe = new RegExp(`(?:${TOPIC_WORDS[questionTypeOf(chart)]}|${TOPIC_WORDS[({ 돈: "money", 일: "career", 사랑: "love", 건강: "health", 가족: "family", 방향: "direction" } as Record<string, string>)[chart.concern] ?? "direction"]})\\s*(?:때문에\\s*|에\\s*대한\\s*|관련\\s*)?(?:고민|걱정)`);
  const placeByChapter = new Map<string, Map<string, number>>();
  const placeTotal = { n: 0 };
  const godTotal = new Map<string, number>();
  const ageByYear = new Map(a.pastScan.map((s) => [s.year, s.age]));
  const pastSet = new Set(a.pastYears.map((e) => Number(e.key.slice(5))));
  void ageByYear;
  void pastSet;
  const plan = buildTimingPlan(chart);
  /** 이 장에서 연도 없이 말해도 되는 코드 나이: 현재 나이, 이 장의 과거 연도 근거·배정 연도·리포트 두 해의 나이 */
  const allowedAges = (ch: string): Set<number> => {
    const out = new Set<number>([chart.age, ageInYear(chart, chart.yearRoles.review), ageInYear(chart, chart.yearRoles.main)]);
    for (const e of a.pastYears.filter((x) => x.chapters.includes(ch as ChapterId))) out.add(ageInYear(chart, Number(e.key.slice(5))));
    for (const y of plan.chapters[ch as ChapterId]?.futureYears ?? []) out.add(ageInYear(chart, y));
    if (ch === "intro") for (const e of a.pastYears) out.add(ageInYear(chart, Number(e.key.slice(5))));
    // 대운 장은 대운 목록의 시작 나이(8세·18세·28세…)를 연도 없이 말해도 된다
    if (ch === "daewoon") for (const d of chart.daewoon) out.add(d.startAge);
    return out;
  };

  // 대운이 시작되는 연월("2028년 4월부터")은 달 정책의 대상이 아니다(대운 시작은 나이 없이 연월로 말한다)
  const dwStartRes = chart.daewoon.filter((d) => d.startDate).map((d) => new RegExp(`${d.startDate!.slice(0, 4)}년\\s*${Number(d.startDate!.slice(5, 7))}월`, "g"));
  const cleanDaewoonStarts = (t: string): string => dwStartRes.reduce((acc, re) => acc.replace(re, ""), t);

  for (const [ch, md] of Object.entries(secs)) {
    if (!md.trim()) continue;
    const prose = proseLines(md);

    // ① 달 언급 정책
    if (!mAllowed.has(ch as ChapterId)) {
      for (const l of prose) {
        // 두 통의 편지 첫 문장은 읽는 시점의 달을 고정으로 쓴다
        // (편지 머리의 "1월의 나야"처럼 읽는 시점의 달을 연도 없이 부르는 것도 같다)
        const readNum = readingMonth ? Number(/(\d{1,2})월/.exec(readingMonth)?.[1]) : 0;
        const ms = monthMentions(cleanDaewoonStarts(l.text)).filter(
          (m) => !(ch === "futureLetters" && readingMonth && (m.replace(/\s+/g, " ") === readingMonth || (!/\d{4}/.test(m) && Number(/(\d{1,2})월/.exec(m)?.[1]) === readNum))),
        );
        if (ms.length) add("F", "달 언급 불허 장", ch, l.no, l.text, `구체적인 달 "${ms[0]}" — 달은 복기·신년운·질문 장·질문 분야 장에서만`);
      }
    } else if (ch === "futureLetters") {
      let n = 0;
      for (const l of prose) {
        const omitted: string[] = [];
        // 편지 머리("…의 내가 2027년 3월의 나에게 편지를 써")의 날짜는 편지 달 언급이 아니다
        for (const m of monthMentions(l.text.replace(/[^.!?]*(?:나에게|내게)\s*편지[^.!?]*[.!?]?/g, ""))) {
          if (readingMonth && m.replace(/\s+/g, " ") === readingMonth) continue;
          n += 1;
          const ym = /^(\d{4})년\s*(\d{1,2})월/.exec(m);
          if (ym && !qYms.has(`${ym[1]}-${String(Number(ym[2])).padStart(2, "0")}`)) add("F", "편지 달 언급", ch, l.no, l.text, `"${m}"는 질문 시기 결론의 달이 아님`);
          else if (!ym) omitted.push(m);
        }
        // 한 줄에서 연도를 생략한 달은 한 번에 모아 보고한다
        if (omitted.length) add("N", "편지 달 연도 생략", ch, l.no, l.text, `"${omitted.join(", ")}"`);
      }
      if (n > LETTER_MONTH_LIMIT) add("F", "편지 달 언급 초과", ch, 0, `${n}번`, `두 통의 편지는 질문 관련 달 최대 ${LETTER_MONTH_LIMIT}번`);
    }

    // ② 자리 이름 횟수(장·전체)
    const counts = new Map<string, number>();
    for (const l of prose) for (const m of l.text.matchAll(PLACE_ANY)) {
      const c = PLACE_CANON[m[0]] ?? m[0];
      counts.set(c, (counts.get(c) ?? 0) + 1);
      placeTotal.n += 1;
    }
    placeByChapter.set(ch, counts);
    for (const [ph, n] of counts) {
      if (n > 2) add("F", "자리 이름 반복", ch, 0, ph, `이 장에서 ${n}번(최대 1번, 2배 초과)`);
      else if (n > 1) add("N", "자리 이름 반복", ch, 0, ph, `이 장에서 ${n}번(최대 1번)`);
    }

    // ② 십신 풀이 말 횟수 누적
    for (const l of prose) for (const phrase of Object.values(TEN_GOD_EASY)) {
      const n = l.text.split(phrase).length - 1;
      if (n) godTotal.set(phrase, (godTotal.get(phrase) ?? 0) + n);
    }

    // ③ 질문 주제가 새는 문제
    if (!tAllowed.has(ch as ChapterId)) {
      for (const l of prose) if (topicRe.test(l.text)) add("N", "질문 주제 누출", ch, l.no, l.text, "질문 주제는 첫마디·질문 장·해당 분야 장에서만");
    }

    // ④ 나이: 문장 안(또는 바로 앞 네 문장)에 연도가 있으면 그해의 코드 나이와, 연도가 없으면 이 장에 허용된 코드 나이와 대조한다
    for (const l of prose) {
      const sents = sentencesOf(l.text);
      sents.forEach((sent, si) => {
        // 대운 장은 "27세부터 10년 대운" 같은 구간 설명의 나이를 따로 말한다
        if (/대운/.test(sent) || (ch === "daewoon" && /구간|부터|까지|동안/.test(sent))) return;
        const ageHits = [...sent.matchAll(/(\d{1,3})\s*(?:세|살)(?![가-힣]*\s*(?:이상|이하|미만))/g)].map((m) => ({ n: Number(m[1]), at: m.index ?? 0 }));
        if (ageHits.length === 0) return;
        const yearIn = (text: string, before = Infinity): number | null => {
          let last: number | null = null;
          for (const m of text.matchAll(/(?<!\d)(19\d{2}|20\d{2})\s*년/g)) {
            const y = Number(m[1]);
            if ((m.index ?? 0) < before && y >= chart.yearRoles.review - 15 && y <= chart.yearRoles.main + 40) last = y;
          }
          return last;
        };
        for (const hit of ageHits) {
          // "지금 32세는…"처럼 현재 나이를 말하는 것은 앞 문장의 다른 연도와 대조하지 않는다
          if (hit.n === chart.age && /(?:지금|현재)\s*$/.test(sent.slice(Math.max(0, hit.at - 8), hit.at))) continue;
          // 나이 바로 앞에 같은 문장에서 말한 연도가 가장 가깝고, 없으면 앞 네 문장 안의 연도
          let year = yearIn(sent, hit.at);
          for (let k = si - 1; k >= Math.max(0, si - 4) && year == null; k--) year = yearIn(sents[k]);
          if (year != null) {
            const want = ageInYear(chart, year);
            if (hit.n !== want) add("F", "나이 불일치", ch, l.no, sent, `${year}년의 코드 나이는 ${want}살(문장의 ${hit.n})`);
          } else {
            const ok = allowedAges(ch);
            if (!ok.has(hit.n) && !isDaewoonRangeEnd(sent, hit.at, hit.n, ok)) add("F", "나이 불일치", ch, l.no, sent, `연도 없이 쓴 나이 ${hit.n}은 이 장에 허용된 코드 나이(${[...ok].sort((x, y) => x - y).join(", ")})가 아님`);
          }
        }
      });
    }

    // ⑤ 엔진 내부 표현
    for (const l of prose) for (const re of ENGINE_LEAK) {
      re.lastIndex = 0;
      const m = re.exec(l.text);
      if (m) add("F", "엔진 표현 노출", ch, l.no, l.text, `"${m[0]}" — 재료 문장의 판정 투`);
    }
  }

  if (placeTotal.n > 16) add("F", "자리 이름 반복", "all", 0, `${placeTotal.n}번`, "리포트 전체 최대 8번(2배 초과)");
  else if (placeTotal.n > 8) add("N", "자리 이름 반복", "all", 0, `${placeTotal.n}번`, "리포트 전체 최대 8번");
  for (const [phrase, n] of godTotal) {
    if (n > 4) add("F", "십신 풀이 말 반복", "all", 0, phrase, `리포트 전체 ${n}번(최대 2번, 2배 초과)`);
    else if (n > 2) add("N", "십신 풀이 말 반복", "all", 0, phrase, `리포트 전체 ${n}번(최대 2번)`);
  }
  void PLACE_PHRASES;
}

/** 반복류(2026-12-04 사용자 결정): 고객이 읽고 바로 틀렸다고 느끼는 오류가 아니라서 치명이 아니라 참고로 기록한다. 재생성도 일으키지 않는다 */
export const REPEAT_CODES_AS_NOTE: ReadonlySet<string> = new Set(["조언 주제 반복", "말 꺼내기 조언 계열 반복", "성격 특성 반복", "성격 특성 배정 밖 설명", "근접 중복 문장", "강도3 근거 미반영", "장 사이 반복 구절", "자리 이름 반복"]);

export function checkDepth(chart: ChartFacts, secs: Record<string, string>, opts: { partial?: boolean; core?: { questionTiming?: string } } = {}): DepthFinding[] {
  const out: DepthFinding[] = [];
  const add = (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) =>
    out.push({ sev, code, section, line, snippet: snippet.replace(/\s+/g, " ").trim().slice(0, 110), note });
  const a = analysisOf(chart);
  const pastYears = a.pastYears.map((e) => Number(e.key.slice(5)));
  const sinsalNames = new Set(a.sinsal.hits.map((h) => h.name as string));
  const hasGwiin = sinsalNames.has("천을귀인") || sinsalNames.has("문창귀인");
  const reflectCount = new Map<string, number>();
  const yearCount = new Map<number, number>();

  for (const ch of CHAPTER_IDS) {
    const md = secs[ch] ?? "";
    if (!md.trim()) {
      continue;
    }
    const body = lines(md).map((l) => l.text).join("\n");
    const mats = materialsForChapter(chart, ch).items.filter((e) => e.kind !== "luck" || e.key.startsWith("seun:") || e.key.startsWith("daeun:"));

    // 1) 배정 근거 반영
    if (mats.length > 0 && ch !== "answer" && ch !== "futureLetters") {
      const hit = mats.filter((e) => isReflected(body, e));
      if (hit.length === 0) add("F", "근거 0개 반영", ch, 0, `${ch} 장에 배정된 근거 ${mats.length}개가 본문에 하나도 없다`);
      for (const e of mats.filter((x) => x.strength === 3 && !hit.includes(x))) {
        // 과거 사건(past:연도)은 양념이라 빠져도 고객에게 보이는 오류가 아니다 → 참고
        if (e.key.startsWith("past:")) {
          add("N", "과거 사건 근거 미반영", ch, 0, e.key, `근거 "${e.plain.slice(0, 40)}…"의 뜻이 본문에 없다`);
          continue;
        }
        add("F", "강도3 근거 미반영", ch, 0, e.key,`근거 "${e.plain.slice(0, 40)}…"의 뜻이 본문에 없다`);
      }
    }
    for (const e of mats) if (isReflected(body, e)) reflectCount.set(e.key, (reflectCount.get(e.key) ?? 0) + 1);

    // 2) 재료 문장 복사
    for (const e of mats) {
      const run = copiedRun(body, e.plain);
      if (run) add("N", "재료 문장 복사", ch, 0, run, `근거 ${e.key}를 8어절 이상 그대로 베낌`);
    }

    // 3) 과거 연도 장 사이 반복(집계)
    for (const y of pastYears) if (new RegExp(`${y}년`).test(body)) yearCount.set(y, (yearCount.get(y) ?? 0) + 1);

    // 4) 금지·계산 없는 신살
    for (const l of lines(md)) {
      for (const t of FORBIDDEN_SINSAL) if (l.text.includes(t)) add("F", "금지 신살", ch, l.no, l.text, `"${t}"는 본문 금지`);
      for (const t of ALLOWED_SINSAL) {
        // "태양인 사람"·"모양인가"의 "양인"은 신살이 아니라 다른 낱말의 일부다(앞에 한글이 붙지 않은 "양인"만 센다)
        if (t === "양인" ? !/(?<![가-힣])양인(?!지|가|데|걸|이야|이라|이니|이었|이다)/.test(l.text) : !l.text.includes(t)) continue;
        const calc = t === "귀인" ? hasGwiin : sinsalNames.has(t);
        if (!calc) add("F", "계산 없는 신살", ch, l.no, l.text, `"${t}"는 이 사주에서 계산되지 않았다`);
      }
      // 7) 미래 건강 예측
      if (HEALTH_FUTURE.test(l.text)) {
        for (const s of sentencesOf(l.text)) if (HEALTH_FUTURE.test(s) && !NEGATED_HEALTH.test(s)) add("F", "건강 예측·병명", ch, l.no, s, "수술·질병·사고 표현");
      }
      // 8) 과거 연도 단정은 확신형 어투로 허용한다(100%를 못 박는 말은 '단정 표현' 참고로만 잡는다)
      // 뻔한 문장
      for (const re of GENERIC) if (re.test(l.text)) add("N", "뻔한 문장", ch, l.no, l.text, `"${re.source}"`);
    }

    // 5) 풀이 없는 신살 첫 등장
    for (const t of Object.keys(SINSAL_EASY)) {
      if (!sinsalNames.has(t)) continue;
      const all = sentencesOf(body);
      const i = all.findIndex((s) => s.includes(t));
      if (i < 0) continue;
      const near = [all[i], all[i + 1] ?? ""].join(" ");
      if (!SINSAL_EASY[t].test(near)) add("N", "풀이 없는 용어", ch, 0, all[i], `"${t}" 첫 등장에 쉬운 풀이가 없다`);
    }
  }

  checkPolicies(chart, secs, opts.core, add);
  checkPlan(chart, secs, add, !!opts.partial);

  // 같은 근거·같은 과거 연도가 3개 장 이상
  if (!opts.partial) {
    for (const [k, n] of reflectCount) if (n >= 3) add("N", "같은 근거 3개 장 이상", "all", 0, k, `${n}개 장에 반영`);
    for (const [y, n] of yearCount) if (n >= 3) add("N", "같은 과거 연도 3개 장 이상", "all", 0, `${y}년`, `${n}개 장에 등장`);
  }
  // 반복류는 참고로 낮춘다
  for (const f of out) if (f.sev === "F" && REPEAT_CODES_AS_NOTE.has(f.code)) f.sev = "N";
  return out;
}
