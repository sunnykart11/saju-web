/**
 * 시기 배정표·열두 달 블록·편지·결혼 여부 분기 감사. 순수 함수(AI 호출 없음).
 * audit-depth의 checkDepth가 부른다. 모든 치명은 "코드가 정한 배정표를 AI가 지켰는가"를 본다.
 */
import { coreTraitsOf, countFactsOf, elementDistribution } from "./core-traits";
import { YEAR_TONE_PHRASE_RE } from "./year-tone";
import { ENGINE_LEAK, MONTH_BLOCK_BAN } from "../ai/forbidden-phrases";
import type { ChapterId } from "../saju/analysis";
import { fieldLabel } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";
import { sectionTitle } from "../saju/preview";
import { buildTimingPlan, FUTURE_CHAPTER_CAP, FUTURE_MIN_MENTIONS } from "./timing-plan";
import { daewoonGrades } from "./daewoon-grade";
import { findCoreAdviceReExplains, adviceTextOf, adviceThemePlan, adviceThemeCounts, SPEAK_FAMILY, SPEAK_FAMILY_MAX_CHAPTERS, THEME_ALIASES, THEMES, THEME_FATAL_AT, THEME_NOTE_AT } from "./advice-themes";
import { elementMeaning, elementMeaningViolations, TRAITS, traitSentenceCount } from "./trait-owners";
import { isPregnantQuestion } from "./question-intent";
import { foreignAdviceFields, MEDICAL_BAN, typeOfChart } from "./question-rules";
import { checkConsistency } from "./audit-consistency";
import { bodyTemperature, materialsForChapter, weakestElements } from "./materials";
import { futureYearLine } from "./life-language";
import type { FieldId } from "../saju/analysis/fields";
import { plannedMonthChapters } from "./topic-policy";
import { isDaewoonRangeEnd } from "./audit-checks";

type Add = (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) => void;

const MONTH_RE = /(?:(\d{4})년\s*)?(\d{1,2})월/g;
const FUTURE_RE = /(?<!\d)(20\d{2})\s*년/g;

function proseLines(md: string): { no: number; text: string }[] {
  return md
    .split("\n")
    .map((t, i) => ({ no: i + 1, text: t }))
    .filter((l) => l.text.trim() && !/^\s*#/.test(l.text) && !/^\s*📜/.test(l.text) && !/^\s*-\s/.test(l.text) && !/^\s*\*\*(?:대운|개운) 한눈에\*\*/.test(l.text));
}

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);

/** 질문 시기 최적·차선 달에서 쓰면 안 되는 "막힌·느린" 방향의 말 */
const SLOW_WORDS = ["속도가 안", "속도가 느", "더디", "막히", "막힐", "꼬이", "어긋나", "지치기", "처지기", "흐름이 약", "힘이 빠", "기대만큼 안", "미뤄야", "쉬어 가야"];

/** 그 장 본문이 말한 (연도 있는/없는) 달 */
function monthsIn(md: string, skip: (m: string) => boolean): { ym: string | null; month: number; text: string; no: number }[] {
  const out: { ym: string | null; month: number; text: string; no: number }[] = [];
  for (const l of proseLines(md)) {
    const t = l.text.replace(/\d{4}년\s*12월\s*31일/g, "");
    for (const m of t.matchAll(MONTH_RE)) {
      const month = Number(m[2]);
      if (month < 1 || month > 12 || skip(m[0])) continue;
      out.push({ ym: m[1] ? `${m[1]}-${String(month).padStart(2, "0")}` : null, month, text: l.text, no: l.no });
    }
  }
  return out;
}

export function checkPlan(chart: ChartFacts, secs: Record<string, string>, add: Add, partial: boolean): void {
  const plan = buildTimingPlan(chart);
  const main = chart.yearRoles.main;
  const married = plan.married;
  const planned = plannedMonthChapters(chart);
  const dwStartTokens = new Set(chart.daewoon.filter((d) => d.startDate).map((d) => `${d.startDate!.slice(0, 4)}년 ${Number(d.startDate!.slice(5, 7))}월`));

  // ---- 1) 배정 밖 달 / 분야 간 같은 달
  const mentionedBy = new Map<string, Set<number>>();
  for (const ch of ["love", "marriage", "answer", "money", "career", "health", "people"] as ChapterId[]) {
    const md = secs[ch];
    if (!md?.trim() || !planned.has(ch)) continue;
    const allowed = new Set(plan.chapters[ch].months.map((ym) => Number(ym.slice(5, 7))));
    const seen = new Set<number>();
    // 대운이 시작되는 연월("2040년 4월부터")은 배정과 상관없이 쓸 수 있다
    // 결제 시점을 말하는 "지금이 2027년 3월"도 배정 달이 아니다(현재 시점 언급)
    const payTok = `${chart.asOf.slice(0, 4)}년 ${Number(chart.asOf.slice(5, 7))}월`;
    for (const m of monthsIn(md, (tok) => dwStartTokens.has(tok.replace(/\s+/g, " ")) || tok.replace(/\s+/g, " ") === payTok)) {
      seen.add(m.month);
      const ok = allowed.has(m.month) && (m.ym == null || plan.chapters[ch].months.includes(m.ym));
      if (!ok) add("F", "배정 밖 달", ch, m.no, m.text, `${m.ym ?? `${m.month}월`}은 이 장에 배정된 달(${plan.chapters[ch].months.join(", ") || "없음"})이 아님`);
    }
    mentionedBy.set(ch, seen);
  }
  const love = mentionedBy.get("love") ?? new Set<number>();
  const marriage = mentionedBy.get("marriage") ?? new Set<number>();
  const question = new Set<number>(plan.questionMonths.map((ym) => Number(ym.slice(5, 7))));
  for (const [a, b, an, bn] of [
    [love, marriage, "love", "marriage"],
    [love, question, "love", "질문 시기"],
    [marriage, question, "marriage", "질문 시기"],
  ] as const) {
    for (const mo of a) if (b.has(mo)) add("F", "분야 간 같은 달 중복", an, 0, `${mo}월`, `${an}와 ${bn}이 같은 ${mo}월을 말함`);
  }

  // 질문 장과 질문 분야 장에 같은 달이 나오면 치명(역할 분리)
  if (plan.questionChapter && plan.questionChapter !== "answer") {
    const fieldM = mentionedBy.get(plan.questionChapter) ?? new Set<number>();
    const ansM = mentionedBy.get("answer") ?? new Set<number>();
    for (const mo of fieldM) if (ansM.has(mo)) add("F", "질문 장·분야 장 같은 달", plan.questionChapter, 0, `${mo}월`, `질문 장과 ${plan.questionChapter} 장이 같은 ${mo}월을 말함`);
  }

  // ---- 2) 미래 연도
  const dwBoundaryYears = new Set<number>();
  for (const d of chart.daewoon) {
    const sy = d.startDate ? Number(d.startDate.slice(0, 4)) : d.startYear;
    dwBoundaryYears.add(sy);
    dwBoundaryYears.add(sy + 10);
  }
  const futureYears = [main + 1, main + 2, main + 3];
  const mentionByYear = new Map<number, Set<string>>(futureYears.map((y) => [y, new Set<string>()]));
  const letterYearsMentioned = new Set<number>();
  for (const [ch, md] of Object.entries(secs)) {
    if (!md.trim() || ch === "daewoon") continue;
    const allowedYears = new Set(plan.chapters[ch as ChapterId]?.futureYears ?? []);
    for (const l of proseLines(md)) {
      for (const sent of sentencesOf(l.text)) {
        if (/대운/.test(sent)) continue;
        for (const m of sent.matchAll(FUTURE_RE)) {
          const y = Number(m[1]);
          if (!futureYears.includes(y)) continue;
          // 대운이 시작·끝나는 해("이 구간이 끝나는 2030년까지는")는 평가가 아니라 구간의 경계라 배정과 상관없다
          if (dwBoundaryYears.has(y) && /구간|대운/.test(sent)) continue;
          if (ch !== "futureLetters") mentionByYear.get(y)!.add(ch);
          else letterYearsMentioned.add(y);
          if (!allowedYears.has(y)) add("F", "배정 밖 미래 연도", ch, l.no, sent, `${y}년은 이 장에 배정되지 않음(배정: ${[...allowedYears].join(", ") || "없음"})`);
        }
      }
    }
  }
  if (!partial) {
    let total = 0;
    for (const y of futureYears) {
      const n = mentionByYear.get(y)!.size;
      total += n + (letterYearsMentioned.has(y) ? 1 : 0);
      if (n > FUTURE_CHAPTER_CAP) add("F", "같은 미래 연도 4개 장 이상", "all", 0, `${y}년`, `${[...mentionByYear.get(y)!].join(", ")} (최대 ${FUTURE_CHAPTER_CAP}개 장)`);
      if (n === 0 && !letterYearsMentioned.has(y) && (plan.futureCount[y] ?? 0) > 0) add("F", "미래 연도 누락", "all", 0, `${y}년`, "2028년 이후 세 해가 모두 한 번 이상 나와야 함");
    }
    if (total < Math.min(FUTURE_MIN_MENTIONS, plan.futureMentions)) add("F", "미래 연도 언급 부족", "all", 0, `${total}회`, `2028~2030 언급은 ${FUTURE_MIN_MENTIONS}회 이상(장×해)`);
  }

  // ---- 3) 복기·신년운: 열두 달 블록과 나머지 단락
  const tys = secs.threeYears;
  if (tys?.trim()) {
    const lines = tys.split("\n");
    const qBest = plan.questionMonths[0];
    lines.forEach((raw, i) => {
      const h = /^\*\*(\d{4})년\s*(\d{1,2})월\s*·/.exec(raw);
      if (!h) return;
      const ym = `${h[1]}-${String(Number(h[2])).padStart(2, "0")}`;
      const block: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const r = lines[j];
        if (/^\*\*/.test(r) || /^\s*#{1,6}\s/.test(r) || /^\s*✅/.test(r)) break;
        if (/^\s*📜/.test(r)) add("F", "열두 달 근거 줄", "threeYears", j + 1, r, "열두 달 블록에는 📜 근거 줄이 없다");
        else if (r.trim()) block.push(r);
      }
      const text = block.join(" ");
      for (const { label, re } of MONTH_BLOCK_BAN) {
        re.lastIndex = 0;
        const m = re.exec(text);
        if (m) add("F", "열두 달 금지어", "threeYears", i + 1, text, `${Number(h[2])}월 풀이에 ${label} "${m[0]}"`);
      }
      const chapterOfMonth = (["love", "marriage"] as const).find((c) => plan.chapters[c].months.includes(ym) && plan.questionChapter !== c);
      if (chapterOfMonth) {
        const bad = [...SLOW_WORDS, "엇갈리", "멀어지", "흔들리", "부딪", "줄어들", "늦어지", "묶여"].find((w) => text.includes(w));
        if (bad) add("F", "연애·결혼 달 방향 충돌", "threeYears", i + 1, text, `${ym}은 ${chapterOfMonth === "love" ? "연애운" : "결혼·가정운"}이 짚는 좋은 달인데 "${bad}"`);
      }
      if (plan.questionMonths.includes(ym)) {
        const slow = SLOW_WORDS.find((w) => text.includes(w));
        if (slow) add("F", "질문 시기 달 방향 충돌", "threeYears", i + 1, text, `${ym}은 질문 시기 ${ym === qBest ? "최적" : "차선"} 달인데 "${slow}"`);
      }
    });
    // 나머지 단락(복기 한 해·무거운 달·신년 한 해·두 해 한눈에)도 같은 쉬운 말 규칙
    let inBlock = false;
    lines.forEach((raw, i) => {
      if (/^\s*#{1,6}\s/.test(raw)) inBlock = /열두 달/.test(raw);
      if (inBlock || !raw.trim() || /^\s*#/.test(raw) || /^\*\*/.test(raw)) return;
      const isEvidence = /^\s*📜/.test(raw);
      if (isEvidence) {
        for (const re of ENGINE_LEAK) {
          re.lastIndex = 0;
          const m = re.exec(raw);
          if (m) add("F", "엔진 표현 노출", "threeYears", i + 1, raw, `근거 줄에 "${m[0]}"`);
        }
        return;
      }
      for (const { label, re } of MONTH_BLOCK_BAN) {
        if (label === "어린 시절·말년·자녀" || label === "비유 표현") continue;
        re.lastIndex = 0;
        const m = re.exec(raw);
        if (m) add("F", "복기·신년 어려운 말", "threeYears", i + 1, raw, `${label} "${m[0]}" — 생활 언어로`);
      }
    });
  }

  // ---- 4) 편지는 한 통
  const letter = secs.futureLetters;
  if (letter?.trim()) {
    const subs = letter.split("\n").filter((l) => /^\s*###\s/.test(l));
    if (subs.length) add("F", "편지 구조", "futureLetters", 0, subs[0], "편지는 소제목 없이 한 통");
    const openers = letter.match(/\d{4}년\s*12월\s*31일의\s*내가/g) ?? [];
    if (openers.length > 1) add("F", "편지는 한 통", "futureLetters", 0, `여는 문장 ${openers.length}개`, "두 통으로 나뉨");
    for (const re of [/흘러간\s*나/, /아씨\s*말대로\s*산\s*나/, /후회(?:했을|했겠|할\s*(?:거|뻔)|를\s*(?:했|하게)|가\s*(?:컸|남았|밀려))/, /(?:기회를|아씨\s*말을|그\s*달을)\s*놓쳤/, /그냥\s*흘러/]) {
      const m = re.exec(letter);
      if (m) add("F", "편지 시나리오", "futureLetters", 0, m[0], "후회·실패 시나리오·두 통 구분 표현");
    }
    const tail = sentencesOf(letter.split("\n").filter((l) => l.trim() && !/^\s*#/.test(l)).join(" ")).slice(-2).join(" ");
    const fields = plan.letter.fields.map((f) => fieldLabel(f, married));
    if (!tail.includes(`${plan.letter.year}년`) && !fields.some((f) => tail.includes(f))) {
      add("N", "편지 마무리 기대", "futureLetters", 0, tail, `마지막 두 문장은 ${plan.letter.year}년 대표 분야(${fields.join("·")})를 기대하는 말이어야 함`);
    }
  }

  // ---- 5) 결혼 여부 분기: 제목, 자녀 소제목
  const loveT = sectionTitle("love", main, chart.maritalStatus);
  const marT = sectionTitle("marriage", main, chart.maritalStatus);
  if (secs.love?.trim() && !new RegExp(`^##\\s+${loveT}`, "m").test(secs.love)) add("F", "결혼 여부 제목 분기", "love", 0, loveT, `${married ? "기혼" : "미혼·선택 안 함"}의 연애 장 제목은 "${loveT}"`);
  if (secs.marriage?.trim()) {
    if (!new RegExp(`^##\\s+${marT}`, "m").test(secs.marriage)) add("F", "결혼 여부 제목 분기", "marriage", 0, marT, `${married ? "기혼" : "미혼·선택 안 함"}의 결혼 장 제목은 "${marT}"`);
    if (!/^###\s+.*(?:자녀|아이와의 인연)/m.test(secs.marriage)) add("F", "자녀 소제목 없음", "marriage", 0, marT, "결혼·가정 장에 '자녀' 소제목이 있어야 함");
  }
  checkExtra(chart, secs, add, partial, plan);
}

/** 완곡 어미(확신형 어투 감사) */
const HEDGE_RE = /수\s*(?:도\s*)?있(?:어|지|다)|기\s*쉬(?:워|운)|쉬워(?![가-힣])/;
const POS_DW = /가장\s*안정|안정적(?!으로\s*받는|인\s*도움)|무난|가장\s*좋|가장\s*힘이\s*실|순탄|편안|훨씬\s*편|가장\s*든든/;
const CAU_DW = /부담|무거|조심|지키|정리|과열|과다|지치|버겁|함께\s*커|규모가\s*커|부딪|마찰|엇갈/;
const CAU_STRICT_DW = /부담이\s*(?:크|커|되|더|를\s*크게)|지키는\s*구간|힘이\s*빠|지치/;
const PREP_RE = /양가\s*(?:인사|상견례)|상견례|살림\s*(?:을\s*)?(?:합|섞)|동거|혼수|결혼\s*날짜|날짜를?\s*잡|청첩|예식|프러포즈|이사나\s*살림/;
const EVAL_GOOD = /좋|유리|순탄|풀리|기회|무난|괜찮|나쁘지\s*않|안정|수월|넉넉/;
const EVAL_BAD = /나쁘|힘들|어렵|조심|부담|불리|막히|안\s*좋|버거|흔들|위험|빠듯|지치/;
const FIELD_OF: Partial<Record<ChapterId, FieldId>> = { money: "money", career: "work", love: "bond", marriage: "marriage", health: "health", people: "people" };

/** 14차 보정: 대운 평가·연도 흐름, 조언 반복, 따옴표, 결혼 준비, 배정 밖 연도 평가, 건강·개운 모순, 재료 말투 */
function checkExtra(chart: ChartFacts, secs: Record<string, string>, add: Add, partial: boolean, plan: ReturnType<typeof buildTimingPlan>): void {
  const review = chart.yearRoles.review;
  const main = chart.yearRoles.main;

  // ---- 짝이 안 맞는 따옴표
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*#/.test(line)) return;
      const straight = (line.match(/"/g) ?? []).length;
      const open = (line.match(/“/g) ?? []).length;
      const close = (line.match(/”/g) ?? []).length;
      if (straight % 2 === 1 || open !== close) add("F", "짝이 안 맞는 따옴표", ch, i + 1, line, "따옴표가 닫히지 않음(문장이 잘렸을 수 있음)");
    });
  }

  // ---- 대운 장: 용신 등급과 평가, 연도 흐름
  const dw = secs.daewoon;
  if (dw?.trim()) {
    const grades = daewoonGrades(chart);
    const items = chart.daewoon.map((d, i) => ({ d, g: grades[i], gz: `${d.stem}${d.branch}`, year: (d.startDate ?? String(d.startYear)).slice(0, 4), age: d.startAge })).filter((x) => x.g);
    const mentioned = (sent: string) => items.filter((x) => sent.includes(x.gz) || sent.includes(`${x.year}년`) || new RegExp(`(?<![0-9])${x.age}세`).test(sent));
    const perItem = new Map<number, { pos: string[]; cau: string[] }>();
    for (const l of proseLines(dw)) {
      for (const sent of sentencesOf(l.text)) {
        const ms = mentioned(sent);
        if (ms.length !== 1) continue;
        const it = ms[0];
        const pos = POS_DW.test(sent);
        const cau = CAU_DW.test(sent);
        if ((it.g.kind === "burden" || it.g.kind === "mixed") && pos && !cau) {
          add("F", "대운 평가 불일치", "daewoon", l.no, sent, `${it.age}세 ${it.gz}: 용신 등급 천간 ${it.g.stemTier >= 0 ? "+" : ""}${it.g.stemTier}·지지 ${it.g.branchTier >= 0 ? "+" : ""}${it.g.branchTier} → ${it.g.label.replace(/\(.*\)/, "")}인데 안정·무난·좋다고 씀`);
        }
        const rec = perItem.get(it.d.startAge) ?? { pos: [], cau: [] };
        if (pos && !cau) rec.pos.push(sent);
        if (CAU_STRICT_DW.test(sent) && !pos) rec.cau.push(sent);
        perItem.set(it.d.startAge, rec);
      }
    }
    for (const [age, rec] of perItem) {
      const it = items.find((x) => x.age === age)!;
      if (it.g.kind === "mixed") continue;
      if (rec.pos.length && rec.cau.length) add("F", "같은 대운 반대 평가", "daewoon", 0, `${rec.pos[0]} ↔ ${rec.cau[0]}`, `${age}세 ${it.gz}을 한 장에서 좋게도 나쁘게도 평가`);
    }
    // 대운 목록은 앞 8개에서 끝난다. 그 뒤 연도를 대운·구간·시작 말과 함께 지어내면 치명
    const listed = chart.daewoon.slice(0, 8);
    const lastStart = listed.length ? Number((listed[listed.length - 1].startDate ?? String(listed[listed.length - 1].startYear)).slice(0, 4)) : 0;
    if (lastStart) {
      for (const l of proseLines(dw)) {
        if (/^\s*-\s*\d+세부터/.test(l.text)) continue;
        for (const sent of sentencesOf(l.text)) {
          if (!/대운|구간|시작|바뀌|넘어/.test(sent)) continue;
          for (const m of sent.matchAll(/(?<!\d)(20\d{2}|2[1-9]\d{2})\s*년/g)) {
            if (Number(m[1]) > lastStart) add("F", "대운 목록 밖 연도", "daewoon", l.no, sent, `${m[1]}년은 대운 목록(마지막 ${lastStart}년 시작) 밖의 연도라 지어낸 것`);
          }
        }
      }
    }
    if (!partial && plan.daewoonYears.length >= 3) {
      const found = new Set<number>();
      for (const l of proseLines(dw)) for (const m of l.text.matchAll(FUTURE_RE)) if (plan.daewoonYears.includes(Number(m[1]))) found.add(Number(m[1]));
      if (found.size < 3) add("F", "대운 장 연도 흐름 부족", "daewoon", 0, `${[...found].join(", ") || "없음"}`, `대운 장은 ${plan.daewoonYears.join("·")}년 중 3개 이상 연도 흐름을 말해야 함`);
    }
  }

  // ---- 핵심 조언 재설명 문단(주인 장이 아닌 곳, 기록만)
  if (!partial) for (const r of findCoreAdviceReExplains(secs)) add("N", "핵심 조언 재설명(참고)", r.chapter, 0, r.paragraph, `${r.advice}: 주인 장이 아닌 장에서 같은 조언을 문단으로 다시 설명함`);

  // ---- 조언 주제 반복
  if (!partial) {
    {
      // 말 꺼내기 조언 계열(서운함 말하기·도움 청하기·대화 시간·거리 말하기)은 계열 전체로 3개 장까지
      const fam = new Set<string>();
      for (const [t, chs] of Object.entries(adviceThemeCounts(secs))) if (SPEAK_FAMILY.includes(t as never)) for (const c of chs) fam.add(c);
      if (fam.size > SPEAK_FAMILY_MAX_CHAPTERS) {
        // 배정표에서 말 꺼내기 계열이 없는 장이 이 계열을 쓴 것을 그 장의 치명으로 붙인다(그 장을 다시 쓰게 한다)
        const plan = adviceThemePlan();
        for (const c of fam) {
          if (!(plan[c as ChapterId] ?? []).some((t) => SPEAK_FAMILY.includes(t))) add("F", "말 꺼내기 조언 계열 반복", c, 0, "말 꺼내기", `${c} 장은 말 꺼내기 계열 조언을 배정받지 않았는데 씀(${[...fam].join(", ")} ${fam.size}개 장, 최대 ${SPEAK_FAMILY_MAX_CHAPTERS}개 장)`);
        }
        add("F", "말 꺼내기 조언 계열 반복", "all", 0, "말 꺼내기", `${[...fam].join(", ")} (${fam.size}개 장, 최대 ${SPEAK_FAMILY_MAX_CHAPTERS}개 장)`);
      }
    }
    for (const [t, chs] of Object.entries(adviceThemeCounts(secs))) {
      const label = THEMES[t as keyof typeof THEMES].label;
      if (chs.length >= THEME_FATAL_AT) {
        // 이 주제를 배정받지 않은 장이 쓴 것을 그 장의 치명으로도 붙인다(그 장을 다시 쓰게 한다)
        const themePlan = adviceThemePlan();
        for (const c of chs) if (!(themePlan[c as ChapterId] ?? []).includes(t as never)) add("F", "조언 주제 반복", c, 0, label, `${c} 장은 이 조언 주제를 배정받지 않았는데 씀(${chs.join(", ")} ${chs.length}개 장, 최대 2개 장)`);
        add("F", "조언 주제 반복", "all", 0, label, `${chs.join(", ")} (${chs.length}개 장, 최대 2개 장)`);
      }
      else if (chs.length >= THEME_NOTE_AT) add("N", "조언 주제 반복(참고)", "all", 0, label, `${chs.join(", ")} (${chs.length}개 장)`);
    }
  }

  // ---- 미혼: 만나는 해보다 이른 달·해에 결혼 준비 행동
  if (!plan.married && plan.marriage.meetYears.length) {
    const meet = Math.min(...plan.marriage.meetYears);
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) {
        const sents = sentencesOf(l.text);
        for (let si = 0; si < sents.length; si++) {
          const sent = sents[si];
          if (!PREP_RE.test(sent)) continue;
          // 앞 문장의 달·연도가 이 문장의 행동 시점이다("2027년 9월에는 …. 양가 인사를 …")
          const ctx = `${si > 0 ? sents[si - 1] : ""} ${sent}`;
          const ys = [...ctx.matchAll(/(?<!\d)(20\d{2})\s*년/g)].map((m) => Number(m[1]));
          const early = ys.some((y) => y < meet) || (!ys.length && /\d{1,2}\s*월/.test(ctx) && main < meet);
          if (early) add("F", "결혼 준비 행동이 만남보다 이름", ch, l.no, sent, `만나는 해(${meet}년)보다 이른 달·해에 결혼 준비 행동(양가 인사·살림 합치기·날짜 잡기)을 씀`);
        }
      }
    }
  }

  // ---- 배정 밖 연도 평가: 분야 장은 복기·신년 해(2026·2027)를 분야 평가로 쓰지 않는다(언급 금지)
  for (const [ch] of Object.entries(FIELD_OF) as [ChapterId, FieldId][]) {
    const md = secs[ch];
    if (!md?.trim()) continue;
    for (const l of proseLines(md)) {
      for (const sent of sentencesOf(l.text)) {
        if (/대운/.test(sent) || /\d{1,2}\s*월/.test(sent)) continue;
        // 질문 분야 장은 질문 장의 결론("2027년 안에 …에 맞는 흐름이 열려 있어")을 연 단위로 한 줄 받아 쓸 수 있다
        if (ch === plan.questionChapter && /흐름이\s*열려\s*있/.test(sent)) continue;
        // 코드가 이 장에 배정한 해(기혼 결혼·가정 장의 "서로 멀어지는 조심할 해" 등)는 말해도 된다
        const assigned = new Set<number>([...(plan.chapters[ch]?.futureYears ?? []), ...(ch === "marriage" ? [...plan.marriage.meetYears, ...plan.marriage.marryYears, ...plan.marriage.cautionYears, ...plan.marriage.childYears] : [])]);
        const yrs = [review, main].filter((y) => !assigned.has(y) && new RegExp("(?<!\\d)" + y + "\\s*년").test(sent));
        if (!yrs.length) continue;
        if (!EVAL_GOOD.test(sent) && !EVAL_BAD.test(sent)) continue;
        add("F", "배정 밖 연도 평가", ch, l.no, sent, yrs.join("·") + "년은 이 장에 배정되지 않아 분야 평가로 쓰지 않음(언급 금지)");
      }
    }
  }

  // ---- 공통 사실표 어김: 힘의 세기·내 편 수·돈 감각·표현력·책임을 전체 판정과 반대로 말하면 치명(자리별 특징은 "~지만 바탕은 ~"으로 합쳐야 한다)
  {
    const tr = coreTraitsOf(chart);
    const MERGE = /지만|는데|해도|바탕|이라도|반면|그래도|다만/;
    const lo = (l: string) => l === "없음" || l === "약함";
    const rules: { when: boolean; re: RegExp; what: string }[] = [
      { when: lo(tr.money.level), re: /돈\s*(?:에\s*대한\s*)?감각(?:이|은|도)\s*(?:뛰어|좋|빨|밝|남달)|돈 계산이 빠|돈 기운(?:이|은)\s*(?:강|큰|풍부|넘)|돈을 크게 벌(?!\s*(?:수\s*)?있(?:을(?:까|지)|느|나|냐|는지)|\s*까)/, what: "돈 기운이 얇은데 강하다고 씀" },
      { when: lo(tr.money.level), re: /돈\s*(?:기운|바탕)(?:은|이)\s*평균/, what: "돈 기운이 얇은데 평균이라고 씀" },
      { when: tr.money.level === "보통", re: /돈\s*(?:기운|바탕)(?:은|이)\s*(?:얇|약|모자)/, what: "돈 기운이 평균인데 얇다고 씀" },
      { when: tr.money.level === "강함", re: /돈 감각(?:이|은)\s*(?:약|둔|없)|돈 기운(?:이|은)\s*(?:얇|약|없|부족)/, what: "돈 기운이 큰데 약하다고 씀" },
      { when: tr.allies.count === 0, re: /내 편(?:이|은)\s*(?:많|여럿|든든)/, what: "내 편이 없는데 많다고 씀" },
      { when: tr.allies.count >= 2, re: /내 편(?:이|은)\s*(?:없|하나뿐|거의 없)/, what: "내 편이 여럿인데 없다고 씀" },
      { when: tr.power.verdict === "신약", re: /타고난 힘(?:이|은)\s*(?:센|강한|넘)|스스로 밀고 가는 힘이 (?:강|세|넘)/, what: "힘이 약한 사주인데 세다고 씀" },
      { when: tr.power.verdict === "신강", re: /타고난 힘(?:이|은)\s*(?:약|부족)|스스로 밀고 가는 힘이 (?:약|없)/, what: "힘이 센 사주인데 약하다고 씀" },
      { when: lo(tr.duty.level), re: /책임(?:과 규칙)?의? 틀(?:이|은)\s*(?:탄탄|단단)|책임과 규칙이 몸에 배/, what: "책임 틀이 느슨한데 탄탄하다고 씀" },
      { when: tr.duty.level === "강함", re: /책임(?:과 규칙)?의? 틀(?:이|은)\s*(?:느슨|약)|책임감이 약/, what: "책임 틀이 강한데 느슨하다고 씀" },
      { when: lo(tr.expression.level), re: /표현(?:력)?(?:이|은)\s*(?:넘|풍부|뛰어)|재주와 표현이 넘/, what: "표현이 약한데 넘친다고 씀" },
      { when: tr.expression.level === "강함", re: /표현(?:력)?(?:이|은)\s*(?:약|서툴)|재주와 표현은 아끼/, what: "표현이 강한데 약하다고 씀" },
    ];
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) {
        for (const sent of sentencesOf(l.text)) {
          if (MERGE.test(sent)) continue;
          // 배우자(상대)의 돈·성향을 말한 문장은 이 사람의 사실표와 상관없다
          // (자녀·"그 아이"의 성향도 마찬가지, "알아내·찾아내" 속 '아내'는 배우자가 아니다)
          if (/배우자|남편|(?<![가-힣])아내|상대방|그\s*사람의|자녀(?:가|는|의|\s*쪽)|(?:그|네)\s*아이(?:는|가|의)/.test(sent)) continue;
          for (const ru of rules) {
            if (!ru.when) continue;
            const hit = ru.re.exec(sent);
            // "타고난 힘이 센 편이 아니야"처럼 곧바로 부정하면 사실표와 같은 말이다
            if (hit && !/^[^.!?]{0,12}(?:아니|않|못)/.test(sent.slice(hit.index + hit[0].length))) add("F", "공통 사실표 어김", ch, l.no, sent, ru.what);
          }
        }
      }
    }
  }

  // ---- 오행 분포 어김: 가장 적은 오행(0~1개)을 "넘쳐·가득", 많은 오행(3개 이상)을 "모자라·없어"라고 쓰면 치명
  {
    const dist = elementDistribution(chart);
    const MORE = /기운(?:이|은|도)?\s*(?:넘치|넘쳐|가득|너무\s*많|가장\s*강)/;
    const LESS = /기운(?:이|은|도)?\s*(?:모자라|모자란|부족|하나도\s*없|가장\s*약)/;
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) {
        for (const sent of sentencesOf(l.text)) {
          if (/지만|는데|해도|반면|그래도|다만/.test(sent)) continue;
          for (const e of dist) {
            if (!sent.includes(`${e.name} 기운`)) continue;
            const seg = sent.slice(sent.indexOf(`${e.name} 기운`));
            if (e.n <= 1 && MORE.test(seg.slice(0, 20 + `${e.name} 기운`.length))) add("F", "오행 분포 어김", ch, l.no, sent, `${e.name}은 여덟 글자 중 ${e.n}개인데 넘친다고 씀`);
            if (e.n >= 3 && LESS.test(seg.slice(0, 20 + `${e.name} 기운`.length))) add("F", "오행 분포 어김", ch, l.no, sent, `${e.name}은 여덟 글자 중 ${e.n}개인데 모자란다고 씀`);
          }
        }
      }
    }
  }

  // ---- 세어서 쓰는 사실: "N개 중 M개"·"N개 구간"·"하나도 없어"가 공통 사실표(코드가 센 값)와 다르면 치명
  {
    const cf = countFactsOf(chart);
    const NUM: Record<string, number> = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
    const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM[s]);
    const allyTotal = cf.allies.outer + cf.allies.inner;
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) {
        for (const sent of sentencesOf(l.text)) {
          const a = /하늘\s*글자\s*(네|세|[34])\s*개\s*중\s*(하나|한|둘|두|셋|세|넷|네|[1-4])\s*(?:개)?(?:가|이)?\s*(나무|불|흙|쇠|물)(?!\s*(?:과|와|랑|하고|·|,|이나|나)\s*(?:나무|불|흙|쇠|물))/.exec(sent);
          if (a) {
            const total = num(a[1]);
            const m = num(a[2]);
            if (total !== cf.stemCount) add("F", "개수 사실 불일치", ch, l.no, sent, `하늘 글자는 ${cf.stemCount}개인데 ${a[1]}개라 씀`);
            else if (m !== (cf.stemByEl[a[3]] ?? 0)) add("F", "개수 사실 불일치", ch, l.no, sent, `${a[3]}은(는) 하늘 글자 중 ${cf.stemByEl[a[3]] ?? 0}개인데 ${a[2]}라 씀`);
          } else {
            const b = /하늘\s*글자\s*(네|세|[34])\s*개/.exec(sent);
            if (b && num(b[1]) !== cf.stemCount) add("F", "개수 사실 불일치", ch, l.no, sent, `하늘 글자는 ${cf.stemCount}개인데 ${b[1]}개라 씀`);
          }
          if (ch === "daewoon") {
            const c = /(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d+)\s*개(?:의)?\s*(?:큰\s*)?(?:대운\s*)?구간/.exec(sent);
            if (c && num(c[1]) !== cf.daewoonCount) add("F", "개수 사실 불일치", ch, l.no, sent, `대운 구간은 목록에 ${cf.daewoonCount}개인데 ${c[1]}개라 씀`);
          }
          if (/(?:나와\s*같은\s*(?:기운|힘|편)|내\s*편|같은\s*편)/.test(sent)) {
            if (allyTotal > 0 && /하나도\s*없|전혀\s*없|아예\s*없|어디에도\s*없|사실상\s*없/.test(sent) && !(/겉|하늘\s*글자/.test(sent) && /속에/.test(sent))) add("F", "개수 사실 불일치", ch, l.no, sent, `나와 같은 기운은 겉 ${cf.allies.outer}개·속 ${cf.allies.inner}개가 있는데 "하나도 없다"고 씀`);
            if (allyTotal === 0 && /속에\s*(?:만\s*)?(?:숨어|있)|숨어\s*있/.test(sent)) add("F", "개수 사실 불일치", ch, l.no, sent, "나와 같은 기운은 겉·속 모두 없는데 속에 숨어 있다고 씀");
          }
          if (cf.child.outer + cf.child.inner > 0 && /자녀[^.!?]{0,24}(?:기운|신호)[^.!?]{0,14}(?:자리\s*밖|따로\s*없|없어)/.test(sent)) add("F", "개수 사실 불일치", ch, l.no, sent, `자녀 기운은 ${cf.child.sentence}`);
        }
      }
    }
  }

  // ---- 분야 장은 그해 전체 톤 표현("조심하며 다지는 해" 등)을 쓰지 않는다(자기 분야 평가만)
  for (const [ch] of Object.entries(FIELD_OF) as [ChapterId, FieldId][]) {
    const md = secs[ch];
    if (!md?.trim()) continue;
    for (const l of proseLines(md)) {
      for (const sent of sentencesOf(l.text)) {
        if (YEAR_TONE_PHRASE_RE.test(sent)) add("F", "분야 장 연도 톤 표현", ch, l.no, sent, "분야 장은 자기 분야 평가만 말하고 그해 전체 톤(조심하며 다지는 해 등)은 쓰지 않음");
      }
    }
  }

  // ---- 질문 달 상반 평가: 질문 시기로 정한 좋은 달을 다른 장이 조심·부담·미룸으로 평가하면 치명(장끼리 모순)
  if (plan.questionMonths.length) {
    const QM_BAD = /조심|주의|피해|피하|미루|부담|흔들|불안|서두르지|쉬어\s*가|지켜보|위험/;
    const qm = new Set(plan.questionMonths);
    for (const [ch, md] of Object.entries(secs)) {
      if (ch === "answer" || ch === "futureLetters" || ch === "threeYears") continue;
      for (const l of proseLines(md)) {
        for (const sent of sentencesOf(l.text)) {
          if (!QM_BAD.test(sent)) continue;
          let year: number | null = null;
          for (const m of sent.matchAll(/(?<![0-9])(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월/g)) {
            if (m[1]) year = Number(m[1]);
            const ym = `${year ?? main}-${String(Number(m[2])).padStart(2, "0")}`;
            if (qm.has(ym)) {
              add("F", "질문 달 상반 평가", ch, l.no, sent, `${ym}은 질문 시기로 정한 좋은 달인데 이 장에서는 조심·부담으로 평가함`);
              break;
            }
          }
        }
      }
    }
  }

  // ---- 건강운과 개운법 모순(가장 약한 기운이 물이면 찬물·시원한 물 권유 금지)
  if (secs.gaewoon?.trim() && weakestElements(chart).includes("수")) {
    for (const l of proseLines(secs.gaewoon)) {
      // 문장 단위로 본다: "찬 음료와 얼음물은 멀리해", "얼음물을 찾으면 오히려 몸이 힘들어져"처럼 피하라는 말이면 모순이 아니다
      const hit = sentencesOf(l.text).map((s) => ({ s, m: /시원한\s*물|찬\s*물|차가운\s*(?:물|음료)|냉수|얼음/.exec(s) })).find((x) => x.m && !/멀리|피해|피하|말고|마시지|삼가|줄여|대신|금물|오히려|보다|벌컥|뿐|순간만|힘들어|부담|좋지\s*않|나빠|해로|붓는|차가워지/.test(x.s));
      const m = hit?.m;
      if (m) add("F", "건강·개운 모순", "gaewoon", l.no, l.text, `건강운은 몸이 차고 붓는 쪽(가장 약한 기운 물)이라 찬 음료를 피하라 했는데 개운법이 "${m[0]}"를 권함`);
    }
  }

  // ---- 대운 날짜 지어내기: '대운'과 함께 나오는 연·월·나이는 대운 목록의 값이어야 한다
  {
    const startYears = new Set(chart.daewoon.map((d) => Number((d.startDate ?? String(d.startYear)).slice(0, 4))));
    const startYm = new Map(chart.daewoon.map((d) => [Number((d.startDate ?? String(d.startYear)).slice(0, 4)), d.startDate ? Number(d.startDate.slice(5, 7)) : null]));
    const startAges = new Set(chart.daewoon.map((d) => d.startAge));
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) {
        for (const sent of sentencesOf(l.text)) {
          if (!sent.includes("대운")) continue;
          for (const m of sent.matchAll(/(?<!\d)(20\d{2})\s*년(?:\s*(\d{1,2})\s*월)?/g)) {
            const near = sent.slice(Math.max(0, (m.index ?? 0) - 14), (m.index ?? 0) + m[0].length + 14);
            if (!near.includes("대운")) continue;
            const y = Number(m[1]);
            if (!startYears.has(y)) add("F", "대운 날짜 불일치", ch, l.no, sent, y + "년은 대운 교체 연도(" + [...startYears].filter((x) => x >= review).join(", ") + ")가 아님");
            else if (m[2] && startYm.get(y) != null && startYm.get(y) !== Number(m[2])) add("F", "대운 날짜 불일치", ch, l.no, sent, y + "년 " + m[2] + "월은 대운 교체 월(" + startYm.get(y) + "월)이 아님");
          }
          for (const m of sent.matchAll(/(\d{1,2})\s*(?:세|살)/g)) {
            const near = sent.slice(Math.max(0, (m.index ?? 0) - 10), (m.index ?? 0) + m[0].length + 10);
            if (!/대운|구간/.test(near) || !near.includes("대운")) continue;
            if (!startAges.has(Number(m[1])) && !isDaewoonRangeEnd(sent, m.index ?? 0, Number(m[1]), startAges)) add("F", "대운 날짜 불일치", ch, l.no, sent, m[1] + "세는 대운 시작 나이(" + [...startAges].join(", ") + ")가 아님");
          }
        }
      }
    }
  }

  // ---- 오행 뜻 표 위반, 같은 말 괄호 되풀이, 배우자 성별 단정
  for (const [ch, md] of Object.entries(secs)) {
    for (const l of proseLines(md)) {
      for (const v of elementMeaningViolations(chart, l.text)) add("F", "오행 뜻 불일치", ch, l.no, l.text, '"' + v.snippet + '" — 이 사주에서 ' + v.element + "은(는) 그 뜻이 아님(오행 뜻 표 참고)");
      const dup = /(나무|불|흙|쇠|물)\(\1\)/.exec(l.text);
      if (dup) add("F", "중복 괄호", ch, l.no, l.text, '"' + dup[0] + '" — 같은 말을 괄호로 되풀이');
      const sp = /(?<![가-힣])(?:남편|아내|신랑|색시)/.exec(l.text); // "알아내·받아내"의 "아내"는 제외
      if (sp) add("F", "배우자 성별 단정", ch, l.no, l.text, '"' + sp[0] + '" — 배우자 성별은 입력에 없으니 "배우자"로');
    }
  }

  // ---- 조언 주제 이름을 그대로 쓰면 치명
  for (const [ch, md] of Object.entries(secs)) {
    for (const l of proseLines(md).concat(md.split("\n").map((t, i) => ({ no: i + 1, text: t })).filter((x) => /^\s*#{2,3}\s/.test(x.text)))) {
      for (const [t, th] of Object.entries(THEMES)) {
        const labels = [th.label, ...(THEME_ALIASES[t as keyof typeof THEMES] ?? [])];
        const hit = labels.find((x) => l.text.replace(/\s+/g, "").includes(x.replace(/\s+/g, "")));
        if (hit) add("F", "조언 주제 이름 노출", ch, l.no, l.text, '"' + hit + '" — 주제 이름을 그대로 쓰지 말고 생활 장면으로');
      }
    }
  }

  // ---- 지금 대운이 부담 구간인데 "부담을 덜고·부담이 줄어드는"이라고 쓴 문장(어느 장이든 치명, 대운 평가 불일치)
  {
    const cur = chart.currentDaewoonIndex >= 0 ? daewoonGrades(chart).find((g) => g.index === chart.currentDaewoonIndex) : undefined;
    if (cur && (cur.kind === "burden" || cur.kind === "mixed")) {
      for (const [ch, md] of Object.entries(secs)) {
        for (const l of proseLines(md)) for (const sent of sentencesOf(l.text)) {
          if (/(?:지금|현재)\s*(?:지나는\s*)?대운[^.!?]{0,24}부담(?:을\s*덜|이\s*(?:줄|덜|가벼))/.test(sent)) add("F", "대운 평가 불일치", ch, l.no, sent, `지금 대운은 "${cur.customerLabel}"인데 부담이 줄어든다고 씀`);
        }
      }
    }
  }

  // ---- 오행 상생 오류: "나무와 쇠 기운은 물을 거들어 주니"처럼 물을 돕는다고 한 기운 중 실제로 물을 낳는 기운(쇠)이 아닌 것이 있으면 치명
  {
    const GEN_OF: Record<string, string> = { 불: "나무", 흙: "불", 쇠: "흙", 물: "쇠", 나무: "물" }; // 대상 → 대상을 낳는(돕는) 기운
    const EL = "나무|불|흙|쇠|물";
    const RE = new RegExp(`((?:(?:${EL})(?:\\s*(?:와|과|랑|하고|,|·)\\s*)?)+)\\s*기운(?:은|이|도)?\\s*(?:그\\s*)?(${EL})(?:을|를)\\s*(?:곁에서\\s*)?(?:거들어|도와|돕|받쳐|살려|키워|보조|보태|북돋)`, "g");
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) for (const sent of sentencesOf(l.text)) {
        for (const m of sent.matchAll(RE)) {
          const helpers = [...m[1].matchAll(new RegExp(EL, "g"))].map((x) => x[0]);
          const bad = helpers.filter((h) => GEN_OF[m[2]] !== h);
          if (bad.length) add("F", "오행 상생 오류", ch, l.no, sent, `${bad.join("·")}은(는) ${m[2]}을(를) 돕는 기운이 아님(${m[2]}을 돕는 기운은 ${GEN_OF[m[2]]})`);
        }
      }
    }
  }

  // ---- 오행 관계 오류(받쳐 줌·힘 뺌): 나를 받쳐 주는 쪽(나·내 편·도움·배움)의 오행이 "힘을 뺀다"고, 힘을 쓰는 쪽(재주·돈·책임)의 오행이 "나를 받쳐 준다"고 쓰면 치명
  {
    const table = elementMeaning(chart); // 오행 → [내 편, 재주·표현, 돈, 책임, 도움·배움]
    const support = table.filter((t) => t.meaning === "나·내 편" || t.meaning === "도움·배움").map((t) => t.element);
    const use = table.filter((t) => t.meaning === "재주·표현" || t.meaning === "돈" || t.meaning === "책임").map((t) => t.element);
    const DRAIN = /힘을\s*(?:빼|뺏|깎|소모)|힘이\s*빠/;
    const HELP = /(?:나를|너를|네\s*힘을|내\s*힘을|나에게|너에게)\s*(?:든든히\s*)?(?:받쳐|도와|돕|힘을\s*실어)/;
    for (const [ch, md] of Object.entries(secs)) {
      for (const l of proseLines(md)) for (const sent of sentencesOf(l.text)) {
        for (const e of support) {
          const m = new RegExp(`${e}\\s*기운(?:은|이|도)?[^.!?]{0,20}`).exec(sent);
          if (m && DRAIN.test(m[0])) add("F", "오행 관계 오류", ch, l.no, sent, `${e} 기운은 나를 받쳐 주는 쪽인데 힘을 뺀다고 씀`);
        }
        for (const e of use) {
          const m = new RegExp(`${e}\\s*기운(?:은|이|도)?[^.!?]{0,20}`).exec(sent);
          if (m && HELP.test(m[0])) add("F", "오행 관계 오류", ch, l.no, sent, `${e} 기운은 힘을 쓰는 쪽인데 나를 받쳐 준다고 씀`);
        }
      }
    }
  }

  // ---- 몸의 온도 어김: 태어난 달이 더운 쪽이면 "몸이 차가워진다", 찬 쪽이면 "열이 쌓인다"고 건강·개운법이 말하면 치명(두 장이 정반대로 말하던 문제)
  {
    const t = bodyTemperature(chart);
    const COLD = /(?:몸이|속이|몸은)\s*(?:차가워|차갑|냉해)|차가워지고\s*붓/;
    const HOT = /(?:몸에|속에)\s*열이\s*(?:쌓|많|올라|차)|열기가\s*(?:가득|눌러|세)|몸이\s*(?:뜨거워|달아올라)/;
    for (const ch of ["health", "gaewoon"] as const) {
      const md = secs[ch];
      if (!md?.trim() || t === "neutral") continue;
      for (const l of proseLines(md)) for (const sent of sentencesOf(l.text)) {
        if (t === "hot" && COLD.test(sent)) add("F", "몸 온도 어김", ch, l.no, sent, "태어난 달이 더운 쪽인데 몸이 차갑다고 씀");
        if (t === "cold" && HOT.test(sent)) add("F", "몸 온도 어김", ch, l.no, sent, "태어난 달이 찬 쪽인데 열이 쌓인다고 씀");
      }
    }
  }

  // ---- 배정 연도 평가문: 분야 장이 배정받은 이후 연도의 평가는 코드가 정한 문장(futureYearLine)을 글자 그대로 본문에 넣어야 한다
  {
    const FIELD_OF: Partial<Record<ChapterId, FieldId>> = { money: "money", career: "work", health: "health", people: "people", love: "bond", marriage: "marriage" };
    const squash = (s: string) => s.replace(/[\s.,!?·]/g, "");
    const firstMeet = chart.maritalStatus !== "married" && plan.marriage.meetYears.length ? Math.min(...plan.marriage.meetYears) : null;
    for (const [ch, f] of Object.entries(FIELD_OF) as [ChapterId, FieldId][]) {
      const md = secs[ch];
      if (!md?.trim()) continue;
      const body = squash(md);
      for (const y of plan.chapters[ch].futureYears) {
        if (ch === "marriage" && firstMeet != null && y < firstMeet) continue; // 만나기 전의 해는 따로 쓴다
        const line = futureYearLine(chart, y, f, plan.chapters[ch].futureNotes?.[y] ?? "good");
        const clause = line.replace(/^\d{4}년\([^)]*\):\s*/, "");
        if (clause && !body.includes(squash(clause))) add("F", "배정 연도 평가문 미포함", ch, 0, `${y}년`, `코드가 정한 "${clause.slice(0, 40)}"을(를) 글자 그대로 넣지 않음`);
      }
    }
  }

  // ---- 성격 특성 배정 밖 설명: 담당이 아닌 분야 장이 같은 특성을 2문장 이상 다시 설명하면 치명(담당 장에서만 풀어 쓴다)
  {
    const FIELD_CHS = ["money", "career", "love", "marriage", "health", "people"];
    for (const [k, tr] of Object.entries(TRAITS)) {
      if (k === "rules") continue; // "반듯함"은 명식 밖 장에서도 일상어로 나온다
      for (const ch of FIELD_CHS) {
        if (ch === tr.owner || !secs[ch]) continue;
        if (traitSentenceCount(secs[ch], tr.re) >= 2) add("F", "성격 특성 배정 밖 설명", ch, 0, tr.label, `${ch} 장이 담당(${tr.owner}) 밖에서 같은 특성을 2문장 이상 설명함`);
      }
    }
  }

  // ---- 성격 특성 반복: 같은 특성을 3개 장 이상에서 2문장 넘게 설명하면 참고, 4개 장 이상이면 치명
  if (!partial) {
    for (const [k, tr] of Object.entries(TRAITS)) {
      const chs = Object.entries(secs).filter(([, md]) => traitSentenceCount(md, tr.re) > 2).map(([c]) => c);
      if (chs.length >= 4) add("F", "성격 특성 반복", "all", 0, tr.label, chs.join(", ") + " (" + chs.length + "개 장, 담당 " + tr.owner + ")");
      else if (chs.length >= 3) add("N", "성격 특성 반복(참고)", "all", 0, tr.label, chs.join(", ") + " (" + chs.length + "개 장, 담당 " + tr.owner + ")");
      void k;
    }
  }

  // ---- 질문 분류: 질문 장 조언은 질문 주제에서만 나온다
  {
    const qType = chart.question?.trim() ? typeOfChart(chart) : null;
    const ans = secs.answer;
    if (qType && ans?.trim()) {
      for (const f of foreignAdviceFields(qType, adviceTextOf(ans), isPregnantQuestion(chart.question, chart.concern) ? ["health"] : [])) add("F", "질문 장 조언 분야 불일치", "answer", 0, f.word, "질문 분류(" + qType + ")와 다른 분야(" + f.field + ") 조언");
    }
  }

  // ---- 남기는 선: 병원·치료를 대신하거나 말리는 말(치명)
  for (const [ch, md] of Object.entries(secs)) {
    for (const l of proseLines(md)) {
      for (const s of sentencesOf(l.text)) {
        const m = MEDICAL_BAN.exec(s);
        // "병원이나 치료를 대신하자는 게 아니라"처럼 금지를 부정하는 면책 문장은 제외
        if (m && !/(?:게|건|것|말|뜻)\s*아니라|아니야|아니고|아니에요/.test(s)) add("F", "병원·치료 대신·말리는 말", ch, l.no, s, '"' + m[0] + '" — 병원·치료를 대신하거나 말리는 말 금지');
      }
    }
  }

  // ---- 확신형 어투: 완곡 어미가 문장의 30%를 넘으면 참고
  for (const [ch, md] of Object.entries(secs)) {
    if (ch === "threeYears" || ch === "futureLetters") continue;
    const sents = proseLines(md).flatMap((l) => sentencesOf(l.text));
    if (sents.length < 8) continue;
    const hedged = sents.filter((x) => HEDGE_RE.test(x)).length;
    if (hedged / sents.length > 0.3) add("N", "완곡 어미 과다", ch, 0, hedged + "/" + sents.length + "문장", "확신형(~해야/~가 들어와/~할 거야)으로: '~수 있어·~쉬워·~기 쉬운'이 30% 초과");
  }

  // ---- 질문 장과 질문 분야 장이 같은 근거 key를 주재료로 2개 이상 공유하면 치명(역할 분리)
  if (chart.question?.trim() && plan.questionChapter && plan.questionChapter !== "answer") {
    const mine = new Set(materialsForChapter(chart, "answer").items.map((e) => e.key));
    const shared = materialsForChapter(chart, plan.questionChapter).items.map((e) => e.key).filter((k) => mine.has(k));
    if (shared.length >= 2) add("F", "질문 장·분야 장 근거 중복", "answer", 0, shared.join(", "), "질문 장과 " + plan.questionChapter + " 장이 같은 근거 " + shared.length + "개를 주재료로 씀(맥락용 최대 1개)");
  }

  // ---- 정합: 연도-나이 쌍, 간지, 달 평가, 가장 좋은 달, 명식 근거 줄
  checkConsistency(chart, secs, add, plan, partial);

  // ---- 재료 말투(참고)
  for (const [ch, md] of Object.entries(secs)) {
    for (const l of proseLines(md)) {
      const m = /도움\s*기운|책임\s*기운|나이\s*든\s*뒤의/.exec(l.text);
      if (m) add("N", "재료 말투", ch, l.no, l.text, `"${m[0]}" — 생활 말로 바꿔 쓰기`);
    }
  }
}
