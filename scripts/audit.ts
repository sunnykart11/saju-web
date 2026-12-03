/**
 * 리포트 자동 감사. AI 호출 없음 (Redis 읽기 또는 golden 파일 읽기만).
 *
 *   npm run audit -- golden
 *   npm run audit -- <orderId 또는 앞자리>
 *
 * 결과: docs/audit/<id>.md
 */
import fs from "node:fs";
import type { ElementKo } from "../src/lib/saju/gaewoon";
import path from "node:path";
import {
  findBodyJargon,
  D_DAY_LEAK,
  DEFINITIVE_FUTURE,
  ELEMENT_HANJA,
  EVIDENCE_JARGON,
  findDefinitiveReviewMatches,
  HONORIFIC_LEAK,
  INTERNAL_NAME_LEAK,
  META_RULE_LEAK,
  SCORE_LEAK,
} from "../src/lib/ai/forbidden-phrases";
import {
  inspectCrossSectionRepeats,
  inspectDuplicateSentences,
  inspectNearDuplicateSentences,
  inspectQuestionTimingOveruse,
  sentenceSimilarity,
} from "../src/lib/ai/postprocess";
import {
  inspectDaewoonAgeMismatches,
  bestMonthClaim,
  inspectMonthCountContradictions,
  inspectPillarCounts,
  POSITIVE_DAEWOON_WORDS,
  CAUTION_DAEWOON_WORDS,
  isBalanceSentence,
  MONTH_RUN_BEFORE_LABEL_RE,
  QUOTE_GAP_RES,
  SAME_YEAR_RUN_RE,
  inspectDaewoonLabelAgeMismatches,
  inspectDaewoonMismatches,
  inspectGaewoonMismatches,
  inspectReportMonthConflicts,
  inspectSectionMonthConflicts,
} from "../src/lib/report/audit-checks";
import { assembleTocSections } from "../src/lib/ai/section-split";
import { checkDepth, REPEAT_CODES_AS_NOTE } from "../src/lib/report/audit-depth";
import { endsPlainDa } from "../src/lib/report/banmal";
import { findDeletions } from "../src/lib/report/deletions";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis";
import { estimateUsd } from "../src/lib/ai/pricing";
import { proofreadSections } from "../src/lib/ai/proofread";
import { isolatedParagraphs } from "../src/lib/report/fragments";
import { dayElementWord, VAGUE_AGE_NUMERIC_RE, VAGUE_AGE_RE, wrongSameElement } from "../src/lib/report/typos";
import { allowsJobChangeTalk, classifyQuestion } from "../src/lib/report/question-type";
import { nameVocativeParticleRe, ORPHAN_PARTICLE_RES } from "../src/lib/report/name-usage";
import { isForbiddenIntroSentence, isHandoffSentence, lastSentence } from "../src/lib/report/intro";
import { buildDaewoonPromptItems } from "../src/lib/ai/prompts";
import { parseBestYm } from "../src/lib/report/timing";
import { REDUNDANT_ENDING_RE, TYPO_AUDIT_RES } from "../src/lib/report/typos";
import { replaceRelativeYears } from "../src/lib/ai/postprocess";
import { getIljuProfile } from "../src/lib/saju/ilju";
import { isWeaknessRestatement } from "../src/lib/report/balance";
import { sectionTitle } from "../src/lib/saju/preview";
import {
  BALANCE_ONE_SENTENCE_SECTION_ID,
  BALANCE_OWNER_SECTION_ID,
  NO_ADVICE_SECTION_IDS,
  NO_EVIDENCE_SECTION_IDS,
  NO_SUBHEADING_SECTION_IDS,
} from "../src/lib/report/briefs";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections";
import type { CoreInsight } from "../src/lib/ai/types";
import type { ChartFacts } from "../src/lib/saju/compute";
import {
  buildFixedCoreMonths,
  monthTagToCustomerLabel,
  selectMainYearMonths,
} from "../src/lib/saju/month-scores";

type Sev = "F" | "N";
type Finding = {
  sev: Sev;
  code: string;
  section: string;
  line: number;
  snippet: string;
  note?: string;
};

type Loaded = {
  id: string;
  source: string;
  chart: ChartFacts;
  core: CoreInsight;
  stored: Record<string, string>;
  birth: { y: number; m: number; d: number } | null;
  /** 후처리 전 각 장 원문(dev 전용 report:{id}:raw, 없으면 삭제 감사는 건너뜀) */
  raw?: Record<string, string>;
  /** 일부 장만 생성한 번들이면 없는 장 때문에 생기는 검사는 건너뛴다 */
  partial?: boolean;
  /** 실제 주문의 비용·생성 시간(Redis 원장) */
  runMeta?: { costUsd: number; durationSec: number | null; sonnetCalls: number; haikuCalls: number; regenCalls: number; regenSections: string[] };
};

/** 로그·파일에 이름·생년월일·질문을 남기지 않기 위한 마스킹(결과 파일과 콘솔 모두) */
let MASKS: [RegExp, string][] = [];
function esc(t: string): string {
  return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function buildMasks(L: Loaded) {
  const m: [RegExp, string][] = [];
  const q = (L.chart as { question?: string | null }).question?.trim();
  if (q) m.push([new RegExp(esc(q), "g"), "(질문)"]);
  if (L.birth) {
    const { y, m: mo, d } = L.birth;
    m.push([new RegExp(`${y}년\\s*${mo}월\\s*${d}일`, "g"), "(생일)"]);
    m.push([new RegExp(`${y}-0?${mo}-0?${d}`, "g"), "(생일)"]);
  }
  const name = L.chart.name?.trim();
  if (name) {
    if (name.length >= 3) m.push([new RegExp(esc(name), "g"), "(이름)"]);
    else m.push([new RegExp(`(?<![가-힣])${esc(name)}(?=[아야이은는을를에의와과도]|[\\s,.!?]|$)`, "g"), "(이름)"]);
  }
  MASKS = m;
}
function mask(t: string): string {
  let out = t;
  for (const [re, to] of MASKS) out = out.replace(re, to);
  return out;
}

const ROOT = path.resolve(__dirname, "..");
const findings: Finding[] = [];

function add(sev: Sev, code: string, section: string, line: number, snippet: string, note?: string) {
  if (sev === "F" && REPEAT_CODES_AS_NOTE.has(code)) sev = "N"; // 반복류는 참고(사용자 결정 2026-12-04)
  findings.push({ sev, code, section, line, snippet: mask(snippet.replace(/\s+/g, " ").trim()).slice(0, 110), note: note ? mask(note) : note });
}

/* ------------------------------------------------------------------ 로드 */

function loadEnvLocal() {
  const p = path.join(ROOT, ".env.local");
  if (!fs.existsSync(p)) return;
  for (const raw of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(raw);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function loadBundle(file: string): Loaded {
  const p = path.resolve(ROOT, file);
  const b = JSON.parse(fs.readFileSync(p, "utf8"));
  const stored: Record<string, string> = {};
  for (const [k, v] of Object.entries(b.jobs as Record<string, { markdown: string }>)) stored[k] = v.markdown;
  return {
    id: path.basename(file).replace(/.json$/, ""),
    source: `번들 ${file} (${b.meta?.source ?? ""})`,
    chart: b.chart,
    core: b.core,
    stored,
    birth: b.input ? { y: b.input.year, m: b.input.month, d: b.input.day } : null,
    partial: Boolean(b.meta?.partial),
  };
}

function loadGolden(): Loaded {
  const g = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/report-golden.json"), "utf8"));
  const stored: Record<string, string> = {};
  for (const [k, v] of Object.entries(g.jobs as Record<string, { markdown: string }>)) stored[k] = v.markdown;
  return {
    id: "golden",
    source: "tests/fixtures/report-golden.json",
    chart: g.chart,
    core: g.core,
    stored,
    birth: { y: g.input.year, m: g.input.month, d: g.input.day },
  };
}

async function loadOrder(arg: string): Promise<Loaded> {
  loadEnvLocal();
  const store = await import("../src/lib/store");
  const redis = store.getRedis();
  let orderId = arg;
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(arg)) {
    const keys = ((await redis.keys(`order:${arg}*`)) as string[]).filter((k) => /^order:[^:]+$/.test(k));
    if (keys.length !== 1) {
      throw new Error(
        keys.length === 0
          ? `주문 ${arg}을(를) Redis에서 찾지 못했습니다 (발송 후 TTL 만료 가능).`
          : `접두어 ${arg}에 주문이 ${keys.length}개 걸립니다. 더 길게 입력하세요.`,
      );
    }
    orderId = keys[0].slice("order:".length);
  }
  const order = await store.getOrder(orderId);
  if (!order) throw new Error(`order:${orderId} 없음`);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report || !report.chart || !report.core) throw new Error(`report:${orderId} 없음 또는 core/chart 비어 있음 (만료 가능)`);
  const stored: Record<string, string> = {};
  for (const [k, v] of Object.entries(report.sections)) stored[k] = v.markdown;
  let birth: Loaded["birth"] = null;
  try {
    const job = await store.getJob(orderId);
    if (job) birth = { y: job.input.year, m: job.input.month, d: job.input.day };
  } catch {
    /* 입력값 만료·키 없음 */
  }
  // 비용·생성 시간: 호출 원장과 주문 시각
  let costUsd = 0;
  let sonnetCalls = 0;
  let haikuCalls = 0;
  let regenCalls = 0;
  const regenSet = new Set<string>();
  for (const e of report.usageLedger ?? []) {
    if (e.phase === "regen") {
      regenCalls += 1;
      regenSet.add(e.jobId);
    }
    const model = e.model ?? (e.phase === "rewrite" || e.jobId === "core" ? "claude-haiku-5-5" : "claude-sonnet-5-5");
    if (model === "claude-haiku-5-5") haikuCalls += 1;
    else sonnetCalls += 1;
    costUsd += estimateUsd({
      model,
      inputTokens: e.inputTokens ?? 0,
      outputTokens: e.outputTokens ?? 0,
      cacheCreationInputTokens: e.cacheCreationInputTokens ?? 0,
      cacheReadInputTokens: e.cacheReadInputTokens ?? 0,
    });
  }
  const t0 = Date.parse(order.createdAt);
  const t1 = order.sentAt ? Date.parse(order.sentAt) : NaN;
  const durationSec = Number.isNaN(t0) || Number.isNaN(t1) ? null : Math.round((t1 - t0) / 1000);
  return {
    id: arg,
    source: `Redis order:${orderId.slice(0, 8)} (status=${order.status})`,
    chart: report.chart,
    core: report.core,
    stored,
    birth,
    runMeta: { costUsd, durationSec, sonnetCalls, haikuCalls, regenCalls, regenSections: [...regenSet] },
    raw: await store.getRawBodies(orderId).catch(() => ({})),
  };
}

/* ------------------------------------------------------------------ 유틸 */

const STEMS_H = "甲乙丙丁戊己庚辛壬癸";
const BRANCHES_H = "子丑寅卯辰巳午未申酉戌亥";
const STEMS_K = "갑을병정무기경신임계";
const BRANCHES_K = "자축인묘진사오미신유술해";
const STEM_EL = ["목", "목", "화", "화", "토", "토", "금", "금", "수", "수"];
const BRANCH_EL = ["수", "토", "목", "목", "토", "화", "화", "토", "금", "금", "토", "수"];
const EL_WORDS: Record<string, string[]> = {
  목: ["나무", "목 기운"],
  화: ["불"],
  토: ["흙"],
  금: ["쇠", "금 기운"],
  수: ["물"],
};

function stemIdx(c: string): number {
  const i = STEMS_H.indexOf(c);
  return i >= 0 ? i : STEMS_K.indexOf(c);
}
function branchIdx(c: string): number {
  const i = BRANCHES_H.indexOf(c);
  return i >= 0 ? i : BRANCHES_K.indexOf(c);
}
function ganjiOf(stem: string, branch: string) {
  return { s: stemIdx(stem), b: branchIdx(branch) };
}

function hasBatchim(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
}
function isRieul(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 8;
}

type Line = { no: number; raw: string; body: string; evidence: string; isHeading: boolean };
function toLines(md: string): Line[] {
  return md.split("\n").map((raw, i) => {
    const sc = raw.indexOf("📜");
    return {
      no: i + 1,
      raw,
      body: (sc >= 0 ? raw.slice(0, sc) : raw).trimEnd(),
      evidence: sc >= 0 ? raw.slice(sc) : "",
      isHeading: /^\s*#{1,6}\s/.test(raw),
    };
  });
}
function sentences(text: string): string[] {
  return (text.match(/[^.!?。…]+(?:[.!?。…]+|$)/g) ?? []).map((s) => s.trim()).filter(Boolean);
}
function stripQuotes(s: string): string {
  return s.replace(/「[^」\n]*」/g, "");
}
function monthsIn(seg: string): number[] {
  const out = new Set<number>();
  for (const m of seg.matchAll(/(\d{1,2})\s*~\s*(\d{1,2})\s*월/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 1 && b <= 12 && a <= b) for (let x = a; x <= b; x++) out.add(x);
  }
  for (const m of seg.matchAll(/(?<!\d)(\d{1,2})\s*월/g)) {
    const x = Number(m[1]);
    if (x >= 1 && x <= 12) out.add(x);
  }
  return [...out];
}

/* ------------------------------------------------------------------ 검사 */

function checkFacts(L: Loaded, secs: Record<string, string>) {
  const { chart, core } = L;
  const main = chart.yearRoles.main;
  const review = chart.yearRoles.review;
  const dw = chart.daewoon;
  const monthlyBy = new Map(chart.monthly.map((m) => [m.ym, m]));
  const yearlyBy = new Map(chart.yearly.map((y) => [y.year, y]));
  const tagBy = new Map(core.months.map((m) => [m.ym, m.tag]));

  /* --- 데이터 수준 --- */
  // 별점 연도
  const stars = selectMainYearMonths(core.months, main);
  if (stars.length !== 12 || stars.some((m) => !m.ym.startsWith(`${main}-`))) {
    add("F", "별점연도", "core", 0, `맨 위 별점 12칸이 ${main}년 12개월이 아님: ${stars.map((m) => m.ym).join(",")}`);
  }
  const fixed = buildFixedCoreMonths(chart);
  for (const f of fixed) {
    const m = core.months.find((x) => x.ym === f.ym);
    if (!m || m.score !== f.score || m.tag !== f.tag) {
      add("F", "별점연도", "core", 0, `${f.ym} 별점·태그가 코드 계산과 다름 (core ${m?.score}${m?.tag} / 계산 ${f.score}${f.tag})`);
    }
  }
  // 개운표
  const gw = chart.gaewoon;
  if (core.luckyColor && !gw.colors.some((c) => core.luckyColor.includes(c))) {
    add("F", "개운표", "core", 0, `luckyColor "${core.luckyColor}" ∉ ${gw.colors.join("·")}`);
  }
  if (core.luckyDirection && !gw.directions.some((d) => core.luckyDirection.includes(d))) {
    add("F", "개운표", "core", 0, `luckyDirection "${core.luckyDirection}" ∉ ${gw.directions.join("·")}`);
  }
  if (!gw.numbers.includes(core.luckyNumber)) {
    add("F", "개운표", "core", 0, `luckyNumber ${core.luckyNumber} ∉ ${gw.numbers.join("·")}`);
  }
  if (core.usefulElement !== chart.usefulElement) {
    add("F", "개운표", "core", 0, `core.usefulElement ${core.usefulElement} ≠ chart ${chart.usefulElement}`);
  }
  // 개운법 장에 표가 실제로 있는지
  const gws = secs.gaewoon;
  if (gws) {
    for (const c of gw.colors) if (!gws.includes(c)) add("F", "개운표", "gaewoon", 0, `개운법 장에 색 "${c}" 없음`);
    for (const d of gw.directions) if (!gws.includes(d)) add("F", "개운표", "gaewoon", 0, `개운법 장에 방향 "${d}" 없음`);
    for (const n of gw.numbers) if (!new RegExp(`(?<!\\d)${n}(?!\\d)`).test(gws)) add("F", "개운표", "gaewoon", 0, `개운법 장에 숫자 ${n} 없음`);
    if (!gws.includes(gw.season)) add("F", "개운표", "gaewoon", 0, `개운법 장에 계절 "${gw.season}" 없음`);
  } else {
    if (!L.partial) add("F", "개운표", "gaewoon", 0, "개운법 장 자체가 없음");
  }
  for (const m of core.months) {
    const good = ["기회", "재물", "귀인", "연애"].includes(m.tag);
    const ok = good ? m.score >= 4 : m.tag === "다지기" ? m.score === 3 : m.score <= 2;
    if (!ok) add("F", "별점·태그 불일치", "core", 0, `${m.ym} ${m.tag} ★${m.score}`, "좋은 달 4개 이상 · 다지기 3개 · 쉬어 가는 달·조심할 달 2개 이하");
  }
  const tagCaution = core.months.filter((m) => m.tag === "주의").map((m) => m.ym).sort().join(",");
  const coreCaution = [...core.cautionYms].sort().join(",");
  if (tagCaution !== coreCaution) add("F", "월 태그≠본문", "core", 0, `cautionYms(${coreCaution}) ≠ 주의 태그 달(${tagCaution})`);
  if (/전후|쯤|무렵|\d\s*~\s*\d+\s*월/.test(core.questionTiming ?? "")) add("F", "시기 범위 표현", "core", 0, core.questionTiming, "questionTiming에 범위 표현");
  // 질문 시기 결론 안의 추천 달이 주의 달과 충돌
  const cautionMain = new Set(
    core.cautionYms.filter((ym) => ym.startsWith(`${main}-`)).map((ym) => Number(ym.slice(5, 7))),
  );
  for (const clause of (core.questionTiming ?? "").split(/,|·/)) {
    if (/금지|피하|피해|주의|조심|보류/.test(clause)) continue;
    if (!/최적|차선|추천|좋/.test(clause)) continue;
    for (const mo of monthsIn(clause)) {
      if (cautionMain.has(mo)) add("F", "추천·주의 충돌", "core", 0, `questionTiming "${clause.trim()}" 의 ${mo}월이 ${main}년 조심할 달`);
    }
  }

  /* --- 본문 수준 --- */
  const birthYears = new Set<number>();
  if (L.birth) birthYears.add(L.birth.y);
  else for (let d = -1; d <= 1; d++) birthYears.add(Number(chart.asOf.slice(0, 4)) - chart.age + d);
  const asOfD = new Date(chart.asOf);
  const okDates = new Set<string>();
  const addDate = (y: number, m: number, d: number) => okDates.add(`${y}-${m}-${d}`);
  if (chart.nextDaewoonDate) {
    const [y, m, d] = chart.nextDaewoonDate.split("-").map(Number);
    addDate(y, m, d);
  }
  if (chart.nextDaewoonDate) {
    const [, nm, nd] = chart.nextDaewoonDate.split("-").map(Number);
    for (const d of dw) addDate(d.startYear, nm, nd);
  }
  for (const mo of chart.monthly) {
    const [y, m, d] = mo.jieqiDate.split("-").map(Number);
    addDate(y, m, d);
  }
  if (!Number.isNaN(asOfD.getTime())) {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(asOfD);
    const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
    addDate(g("year"), g("month"), g("day"));
  }
  const okMD = new Set([...okDates].map((s) => s.split("-").slice(1).join("-")));
  for (const d of dw) {
    if (d.startDate) {
      const [y, m, dd] = d.startDate.split("-").map(Number);
      addDate(y, m, dd);
    }
  }
  okMD.add("12-31");
  okMD.add("1-1");

  for (const [sid, md] of Object.entries(secs)) {
    let yearCtx: number | null = null;
    let curMonth: string | null = null;
    for (const ln of toLines(md)) {
      if (ln.isHeading) {
        curMonth = null;
        if (/복기/.test(ln.raw) && !/신년/.test(ln.raw)) yearCtx = review;
        else if (/신년/.test(ln.raw) && !/복기/.test(ln.raw)) yearCtx = main;
        continue;
      }
      const text = stripQuotes(ln.raw);
      // 날짜
      for (const m of text.matchAll(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g)) {
        const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
        const isBirth = birthYears.has(y) && (!L.birth || (L.birth.m === mo && L.birth.d === d));
        if (!okDates.has(`${y}-${mo}-${d}`) && !(y === main && mo === 12 && d === 31) && !(y === review && mo === 12 && d === 31) && !isBirth) {
          add("F", "날짜", sid, ln.no, m[0], "대운 교체일·절입일·결제일·생일·12/31이 아님");
        }
      }
      for (const m of text.matchAll(/(?<!\d|년\s)(?<![0-9]{4}년\s?)(\d{1,2})\s*월\s*(\d{1,2})\s*일/g)) {
        if (!okMD.has(`${Number(m[1])}-${Number(m[2])}`)) add("F", "날짜", sid, ln.no, m[0], "알려진 날짜 목록에 없음");
      }
      for (const m of text.matchAll(/(?<!\d)(19\d{2}|20\d{2}|21\d{2})\s*년/g)) {
        const y = Number(m[1]);
        const lo = Math.min(...birthYears);
        if (y < lo || y > main + 100) add("F", "날짜", sid, ln.no, m[0], "연도 범위 이탈");
      }
      // 세운 간지
      for (const m of text.matchAll(/(\d{4})\s*년(?:은|는|이|의)?\s*([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해])\s*(?:년|해)/g)) {
        const y = yearlyBy.get(Number(m[1]));
        if (!y) continue;
        const a = ganjiOf(y.stem, y.branch);
        if (stemIdx(m[2]) !== a.s || branchIdx(m[3]) !== a.b) add("F", "날짜", sid, ln.no, m[0], `${m[1]}년 간지는 ${y.stem}${y.branch}`);
      }
      // 월운 간지 (연도 명시 또는 근거 줄)
      for (const m of text.matchAll(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월(?:은|는|이|의)?\s*([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해])\s*월/g)) {
        const mo = Number(m[2]);
        const years = m[1] ? [Number(m[1])] : yearCtx ? [yearCtx] : [review, main];
        const ok = years.some((y) => {
          const mm = monthlyBy.get(`${y}-${String(mo).padStart(2, "0")}`);
          if (!mm) return false;
          const a = ganjiOf(mm.stem, mm.branch);
          return stemIdx(m[3]) === a.s && branchIdx(m[4]) === a.b;
        });
        if (!ok) add("F", "날짜", sid, ln.no, m[0], `월운 간지 불일치 (${years.join("/")}년 ${mo}월)`);
      }
      // 열두 달 줄 근거의 간지
      const head = /^\s*\*\*(?:\d{4}년\s*)?(\d{1,2})월/.exec(ln.raw);
      if (head) curMonth = head[1];
      // 새 형식은 근거 줄이 월 제목 아래 별도 줄에 온다
      const bullet = head ?? (ln.evidence && curMonth ? [ln.raw, curMonth] : null);
      if (bullet && ln.evidence) {
        const mm = monthlyBy.get(`${main}-${bullet[1].padStart(2, "0")}`);
        const g = /([甲乙丙丁戊己庚辛壬癸])([子丑寅卯辰巳午未申酉戌亥])월/.exec(ln.evidence);
        if (mm && g) {
          const a = ganjiOf(mm.stem, mm.branch);
          if (stemIdx(g[1]) !== a.s || branchIdx(g[2]) !== a.b) add("F", "날짜", sid, ln.no, ln.evidence, `${bullet[1]}월 근거 간지는 ${mm.stem}${mm.branch}`);
        }
      }
    }
  }

  // 대운 나이·오행
  for (const [sid, md] of Object.entries(secs)) {
    const lines = toLines(md);
    for (const i of inspectDaewoonMismatches(md, dw, { currentDaewoonIndex: chart.currentDaewoonIndex })) add("F", "대운 나이·오행", sid, i.line, i.match, "대운 간지가 목록과 다름");
    if (sid !== "daewoon") {
      for (const ln of lines) {
        const body = stripQuotes(ln.body);
        for (const m of body.matchAll(/(\d{1,2})\s*세\s*(?:대운|구간)/g)) add("F", "N세 대운 표현", sid, ln.no, body, `"${m[0]}"는 대운 장에서만 허용`);
      }
    }
    for (const ln of lines) {
      const body = stripQuotes(ln.body);
      for (const m of body.matchAll(/(\d{1,2})\s*월\s*(?:전후|쯤|무렵|경(?![가-힣])|께)/g)) add("F", "시기 범위 표현", sid, ln.no, body, `"${m[0]}" — 정확한 한 달로만`);
    }
    for (const i of inspectDaewoonLabelAgeMismatches(md, dw)) add("F", "대운 나이·오행", sid, i.line, i.match, "N세 대운/구간의 N이 시작 나이가 아님");
    if (sid === "daewoon") {
      for (const i of inspectDaewoonAgeMismatches(md, dw, chart.age, analysisOf(chart).pastScan.map((x) => x.age).filter((x): x is number => x != null), Number(chart.asOf.slice(0, 4)))) add("F", "대운 나이·오행", sid, i.line, i.match, "대운 장의 나이가 시작 나이·현재 나이가 아님");
    }
    for (const ln of lines) {
      if (ln.isHeading) continue;
      for (const s of sentences(stripQuotes(ln.body))) {
        const ageM = [...s.matchAll(/(\d{1,2})\s*세(?:부터|이후|에|쯤|무렵|가|야|까지)?/g)];
        const ages = ageM.map((m) => Number(m[1]));
        const yearM = [...s.matchAll(/(\d{4})\s*년/g)];
        // 년도 ↔ 나이 짝 (14자 안에 붙어 있을 때만)
        // 연도마다 가장 가까운 나이 하나만 짝으로 본다("1997년에 시작한 7세 대운과 2007년에 시작한 17세 대운" 같은 나열 오탐 방지)
        for (const ym of yearM) {
          const y = Number(ym[1]);
          // 한국어 어순("2007년에 시작한 17세 대운")상 연도 바로 뒤의 나이를 먼저, 없으면 앞의 가장 가까운 나이
          const after = ageM.filter((am) => (am.index ?? 0) > (ym.index ?? 0));
          const before = ageM.filter((am) => (am.index ?? 0) < (ym.index ?? 0));
          const nearest: RegExpMatchArray | null = after[0] ?? before[before.length - 1] ?? null;
          if (!nearest || Math.abs((nearest.index ?? 0) - (ym.index ?? 0)) > 14) continue;
          const a = Number(nearest[1]);
          const byYear = dw.find((d) => d.startYear === y);
          const byAge = dw.find((d) => d.startAge === a);
          if (byYear && byAge && byYear !== byAge && !/까지|~|끝|마지막|이전/.test(s)) add("F", "대운 나이·오행", sid, ln.no, s, `${y}년은 ${byYear.startAge}세 대운 시작인데 ${a}세와 같이 씀`);
        }
        // 나이 ↔ 오행
        // 한 문장에 나이가 여러 번 나오면("47세에 불과 흙, 57세에 물") 각 나이를 다음 나이 앞까지의 조각으로 따로 검사한다
        const ageStarts = ageM.map((m) => ({ a: Number(m[1]), at: m.index ?? 0 }));
        for (let ai = 0; ai < Math.min(ageStarts.length, ages.length); ai++) {
          const a = ageStarts[ai].a;
          const seg = s.slice(ageStarts[ai].at, ageStarts[ai + 1]?.at ?? s.length);
          const d = dw.find((x) => x.startAge === a);
          if (!d || !/(?:대운|구간|기운)/.test(s)) continue;
          const els = new Set<string>([STEM_EL[stemIdx(d.stem)], BRANCH_EL[branchIdx(d.branch)]]);
          const mentioned = Object.entries(EL_WORDS).filter(([, ws]) => ws.some((w) => new RegExp(`${w}\\s*기운|${w}(?:이|가)\\s*들어|${w}의\\s*기운`).test(seg))).map(([el]) => el);
          if (mentioned.length > 0 && !/않|없|안\s|못/.test(seg) && !mentioned.some((el) => els.has(el))) {
            add("F", "대운 나이·오행", sid, ln.no, s, `${a}세 대운은 ${d.stem}${d.branch}(${[...els].join("·")}) — 문장의 오행 ${mentioned.join("·")}`);
          }
        }
      }
    }
  }

  // 개운 색·방향 불일치 (타 오행 값)
  for (const [sid, md] of Object.entries(secs)) {
    for (const i of inspectGaewoonMismatches(md, gw, analysisOf(chart).strength.yongshin.hee as ElementKo[])) add("F", "개운표", sid, i.line, i.match, "다른 오행의 색·방향·계절");
  }

  // 월 태그와 본문
  const LABELS: [RegExp, Set<string>, string][] = [
    [/조심할\s*달|주의\s*달/g, new Set(["주의"]), "조심할 달"],
    [/쉬어\s*가는\s*달|쉬어가는\s*달|휴식\s*달/g, new Set(["휴식"]), "쉬어 가는 달"],
    [/다지기\s*달/g, new Set(["다지기"]), "다지기 달"],
    [/좋은\s*달|기회\s*달|재물\s*달|귀인\s*달|연애\s*달|기회가\s*(?:열리는|열린|오는|들어오는|들어온)\s*달|기회의\s*달/g, new Set(["기회", "귀인", "재물", "연애"]), "좋은 달"],
  ];
  const mm2 = (y: number, m: number) => tagBy.get(`${y}-${String(m).padStart(2, "0")}`);
  for (const [sid, md] of Object.entries(secs)) {
    let yearCtx: number | null = null;
    const seenBullets: number[] = [];
    for (const ln of toLines(md)) {
      if (ln.isHeading) {
        if (/복기/.test(ln.raw) && !/신년/.test(ln.raw)) yearCtx = review;
        else if (/신년/.test(ln.raw) && !/복기/.test(ln.raw)) yearCtx = main;
        continue;
      }
      const bullet0 = /^\s*\*\*(?:(\d{4})년\s*)?(\d{1,2})월(?:\s*\(([^)]*)\))?\*\*\s*(.*)$/.exec(ln.body);
      // 새 형식: **2027년 4월 · 다지기 달 · ★★★☆☆** (코드가 만든 제목)
      const bullet1 = /^\s*\*\*(\d{4})년\s*(\d{1,2})월\s*·\s*([^·*]+?)\s*·\s*[★☆]+\*\*\s*$/.exec(ln.body);
      const bullet =
        bullet1 && Number(bullet1[1]) === main
          ? [bullet1[0], bullet1[2], bullet1[3]]
          : bullet0 && (!bullet0[1] || Number(bullet0[1]) === main)
            ? [bullet0[0], bullet0[2], `${bullet0[3] ?? ""} ${bullet0[4] ?? ""}`]
            : null;
      if (bullet && sid === "threeYears") {
        const mo = Number(bullet[1]);
        seenBullets.push(mo);
        const tag = mm2(main, mo);
        const first = LABELS.map(([re, set, name]) => {
          re.lastIndex = 0;
          const m = re.exec(bullet[2]);
          return m ? { idx: m.index, set, name, text: m[0] } : null;
        })
          .filter((x): x is NonNullable<typeof x> => !!x)
          .sort((a, b) => a.idx - b.idx)[0];
        if (!first) add("F", "월 태그≠본문", sid, ln.no, ln.body, `${mo}월 제목에 달 이름 없음 (기대 ${monthTagToCustomerLabel(tag ?? "다지기")})`);
        else if (tag && !first.set.has(tag)) add("F", "월 태그≠본문", sid, ln.no, `${mo}월 → "${first.text}"`, `${main}-${String(mo).padStart(2, "0")} 태그는 ${tag}(${monthTagToCustomerLabel(tag)})`);
        continue;
      }
      for (const s of sentences(stripQuotes(ln.body))) {
        for (const [re, set, name] of LABELS) {
          re.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = re.exec(s)) !== null) {
            // "…하면 조심할 달인 2027년 4월"처럼 라벨이 뒤에 오는 달을 꾸미면 앞의 달과 짝짓지 않는다
            if (/^\s*(?:인|이던|이라는|이었던)\s*(?:\d{4}\s*년\s*)?\d{1,2}\s*월/.test(s.slice(m.index + m[0].length))) continue;
            const pre = s.slice(Math.max(0, m.index - 36), m.index);
            // "11월인 지금과 12월은 다지기 달"처럼 달 두 개를 한 번에 말한 문장도 모든 달을 검사한다
            const run = MONTH_RUN_BEFORE_LABEL_RE.exec(pre);
            if (!run) continue;
            // "조심할 달이 1월과 6월, 좋은 달이 2월이니"처럼 목록이 쉼표로 끝나고 다음 절의 라벨이 오면 앞 목록의 평가가 아니다
            if (/,\s*$/.test(run[1])) continue;
            // "조심할 달이 겹치는 1월과 10월만 넘기면 중간의 좋은 달들이…"처럼 달을 넘기는 동작 뒤의 라벨은 그 달들의 평가가 아니다
            if (/넘기|넘어|피하|지나|거치|빼고|제외/.test(pre.slice(run.index + run[1].length))) continue;
            const mos = monthsIn(run[1]);
            const yy = [...s.slice(0, m.index).matchAll(/(\d{4})\s*년/g)].map((x) => Number(x[1])).pop();
            const years = yy ? [yy] : yearCtx ? [yearCtx] : [review, main];
            for (const mo of mos) {
              const tags = years.map((y) => mm2(y, mo)).filter((t): t is NonNullable<typeof t> => !!t);
              if (tags.length && !tags.some((t) => set.has(t))) {
                add("F", "월 태그≠본문", sid, ln.no, s, `${mo}월을 "${m[0]}"이라 함 — 실제 ${years.map((y) => `${y}:${mm2(y, mo)}`).join(" ")} (${name} 아님)`);
              }
            }
          }
        }
      }
    }
    if (sid === "threeYears") {
      const miss = Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => seenBullets.filter((x) => x === m).length !== 1);
      if (miss.length) add("F", "월 태그≠본문", sid, 0, `신년 열두 달 제목이 정확히 한 번씩이 아님: ${miss.join(",")}월`);
    }
  }

  // 추천 달·주의 달 충돌
  for (const [sid, md] of Object.entries(secs)) {
    for (const i of inspectSectionMonthConflicts(md, core.cautionYms.filter((y) => y.startsWith(`${main}-`)))) {
      add("F", "추천·주의 충돌", sid, i.line, i.match, `${main}년 조심할 달을 추천 문맥에서 씀`);
    }
  }
  const seenConf = new Set(
    findings.filter((f) => f.code === "추천·주의 충돌").map((f) => `${f.section}:${f.line}:${Number(f.snippet.replace("월", ""))}`),
  );
  for (const c of inspectReportMonthConflicts(secs)) {
    const mo = Number(c.issue.match.replace("월", ""));
    const key = `${c.sectionId}:${c.issue.line}:${mo}`;
    if (cautionMain.has(mo) && !seenConf.has(key)) {
      seenConf.add(key);
      add("F", "추천·주의 충돌", c.sectionId, c.issue.line, c.issue.match, "다른 장에서 조심하라고 한 달을 추천 문맥에서 씀");
    }
  }
}

function checkParticles(L: Loaded, secs: Record<string, string>) {
  const name = L.chart.name.trim();
  const bad: [RegExp, string][] = [
    [/\((?:이|가|을|를|은|는|과|와|으로|로)\)|(?:이|가|을|를|은|는|과|와)\((?:이|가|을|를|은|는|과|와)\)/g, "괄호 병기 조사"],
    [/([가-힣])(은는|는은|을를|를을)(?=[\s.,!?])/g, "겹친 조사"],
    [/(올해|내년|작년)\s*\(\s*\d{4}년\s*\)/g, "상대연도+연도 병기"],
    [/(올해|내년|작년)(?:인|이라는|이란)?\s*\d{4}년/g, "상대연도+연도 병기"],
    [/(\d{4})년\s*남은\s*\1년/g, "N년 남은 N년(연도 겹침)"],
    [/(\d{4})년\s*\d{1,2}월(?!\s*(?:과|와|및|랑|,|·))(?:에|은|이라|이|도|까지)?\s+[^.!?\d,·]{0,12}?\1년(?!\s*\d{1,2}\s*월)/g, "같은 연도 겹침(월 항목 뒤 같은 해)"],
    [/(?<=\d{1,2}월[^.!?]{0,20})(\d{4})년도(?=\s)/g, "연도 뒤 '도'(올해도 치환 의심)"],
    [/(\d{4})년\s+안\s+(?=풀|돼|된|되|맞|좋|풀리|해|한|가|오)/g, "연도 뒤 부정 '안'(올해 안 치환 의심)"],
    [/(\d{4})년\s+(?:쓸|벌|모을|쌓을|갚을|낼|받을|늘릴|줄일)\s/g, "조사 없는 연도+동사(내년 쓸 치환 의심)"],
    [/(?<![가-힣])이해는(?=[^.!?]{0,25}해(?:라서|야|인|이야|로))/g, "'이 해는' 붙임"],
  ];
  // "2027년인 2027년", "2026년(2026년)", "2027년 2027년"처럼 같은 연도가 바로 이어지는 비문
  const sameYearRun = SAME_YEAR_RUN_RE;
  // 단위 뒤 조사 (받침 규칙)
  const unitRules: { unit: string; wrong: string[] }[] = [
    { unit: "년", wrong: ["는", "가", "를", "와", "로"] },
    { unit: "월", wrong: ["는", "가", "를", "와", "으로"] },
    { unit: "일", wrong: ["는", "가", "를", "와", "으로"] },
    { unit: "번", wrong: ["는", "가", "를", "와", "로"] },
    { unit: "세", wrong: ["은", "이", "을", "과", "으로"] },
    { unit: "시", wrong: ["은", "이", "을", "과", "으로"] },
  ];
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      const text = stripQuotes(ln.raw);
      for (const [re, why] of bad) {
        re.lastIndex = 0;
        for (const m of text.matchAll(re)) add("F", "깨진 조사", sid, ln.no, text.slice(Math.max(0, (m.index ?? 0) - 12), (m.index ?? 0) + m[0].length + 8), why);
      }
      for (const re of QUOTE_GAP_RES) {
        re.lastIndex = 0;
        for (const m of ln.raw.matchAll(re)) {
          add("F", "따옴표 앞 빈칸", sid, ln.no, ln.raw.slice(Math.max(0, (m.index ?? 0) - 14), (m.index ?? 0) + m[0].length + 8), "물음표·느낌표와 닫는 따옴표 사이 공백");
        }
      }
      sameYearRun.lastIndex = 0;
      for (const m of text.matchAll(sameYearRun)) {
        add("F", "같은 연도 연속", sid, ln.no, text.slice(Math.max(0, (m.index ?? 0) - 12), (m.index ?? 0) + m[0].length + 8), `"${m[0]}"`);
      }
      for (const r of unitRules) {
        const re = new RegExp(`(?<![가-힣])(\\d{1,4})${r.unit}(${r.wrong.join("|")})(?=[\\s.,!?…)」"'’”]|$)`, "g");
        for (const m of text.matchAll(re)) add("F", "깨진 조사", sid, ln.no, text.slice(Math.max(0, (m.index ?? 0) - 10), (m.index ?? 0) + m[0].length + 8), `${m[1]}${r.unit} 뒤 "${m[2]}" (받침 불일치)`);
      }
      if (name) {
        const last = name[name.length - 1];
        const wrongVoc = hasBatchim(last) ? `${name}야` : `${name}아`;
        for (const m of text.matchAll(new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:아|야)(?![가-힣])`, "g"))) {
          if (m[0] === wrongVoc) add("F", "깨진 조사", sid, ln.no, m[0], `호칭 받침 불일치 (${hasBatchim(last) ? "아" : "야"}여야 함)`);
        }
      }
      void isRieul;
    }
  }
}

function checkForbidden(L: Loaded, secs: Record<string, string>) {
  const tagLeak = /(?:기회|귀인|재물|연애|주의|휴식)\s*달|(?:월|달)\s*태그|\b태그\b/g;
  const judge = /신강|신약|득령|(?<![가-힣])설기|동점/g; // ("낯설기도"의 설기는 판정 용어가 아니다)
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      const body = stripQuotes(ln.body);
      const ev = ln.evidence;
      if (!ln.isHeading || true) {
        for (const t of findBodyJargon(body)) {
          add("F", "금지 용어", sid, ln.no, body, `본문에 "${t}"`);
        }
        ELEMENT_HANJA.lastIndex = 0;
        for (const m of body.matchAll(ELEMENT_HANJA)) add("F", "금지 용어", sid, ln.no, body, `오행 한자 "${m[0]}"`);
        for (const m of body.matchAll(judge)) add("F", "금지 용어", sid, ln.no, body, `판정 용어 "${m[0]}"`);
        for (const m of body.matchAll(tagLeak)) add("F", "금지 용어", sid, ln.no, body, `태그명 "${m[0]}"`);
      }
      if (ev) {
        for (const t of EVIDENCE_JARGON) if (ev.includes(t)) add("F", "금지 용어", sid, ln.no, ev, `근거 줄에 "${t}"`);
        ELEMENT_HANJA.lastIndex = 0;
        for (const m of ev.matchAll(ELEMENT_HANJA)) add("F", "금지 용어", sid, ln.no, ev, `근거 줄 오행 한자 "${m[0]}"`);
        for (const m of ev.matchAll(judge)) add("F", "금지 용어", sid, ln.no, ev, `근거 줄 판정 용어 "${m[0]}"`);
        for (const m of ev.matchAll(tagLeak)) add("F", "금지 용어", sid, ln.no, ev, `근거 줄 태그명 "${m[0]}"`);
        for (const t of ["용신", "원국"]) if (ev.includes(t)) add("N", "근거 줄 전문어", sid, ln.no, ev, `근거 줄에 "${t}"`);
      }
      for (const re of INTERNAL_NAME_LEAK) {
        re.lastIndex = 0;
        for (const m of ln.raw.matchAll(re)) add("F", "금지 용어", sid, ln.no, ln.raw, `내부 이름 "${m[0]}"`);
      }
      for (const re of SCORE_LEAK) {
        re.lastIndex = 0;
        for (const m of body.matchAll(re)) add("F", "금지 용어", sid, ln.no, body, `점수·별점 "${m[0]}"`);
      }
      if (/[★⭐]/.test(ln.raw) && !/·\s*[★☆]+/.test(ln.raw)) add("F", "금지 용어", sid, ln.no, ln.raw, "본문에 별 기호(코드가 만든 제목·목록 제외)");
    }
  }
}

/** 구조: 목차에 없는(삭제된) ## 제목, 소제목 없는 장의 ###, 한마디 줄 금지 장의 ✅ */
function checkStructure(L: Loaded, secs: Record<string, string>) {
  const main = L.chart.yearRoles.main;
  for (const [sid, md] of Object.entries(secs)) {
    const title = sectionTitle(sid, main, L.chart.maritalStatus === "married", !L.chart.question?.trim());
    // 코드가 책임지는 줄: 장 제목이 있어야 하고, 대운 목록 줄 수는 대운 개수(최대 8)와 같아야 한다
    if (!toLines(md).some((ln) => /^##\s+(?!#)/.test(ln.raw))) add("F", "장 제목 없음", sid, 0, title, "장에 ## 제목 줄이 없음");
    if (sid === "daewoon") {
      const want = Math.min(8, L.chart.daewoon.length);
      const got = md.split("\n").filter((x) => /^-\s*\d+세부터\s*·/.test(x)).length;
      if (got !== want) add("F", "대운 목록 줄 수 불일치", sid, 0, `${got}줄`, `대운 개수에 맞춰 ${want}줄이어야 함`);
    }
    for (const ln of toLines(md)) {
      if (/^##\s+(?!#)/.test(ln.raw) && ln.raw.replace(/^##\s+/, "").trim() !== title) {
        add("F", "목차에 없는 제목", sid, ln.no, ln.raw, `이 장의 제목은 "${title}"`);
      }
      if (NO_SUBHEADING_SECTION_IDS.has(sid) && /^###/.test(ln.raw)) add("F", "소제목 없는 장의 소제목", sid, ln.no, ln.raw);
      if (NO_ADVICE_SECTION_IDS.has(sid) && /^\s*✅/.test(ln.raw)) add("F", "한마디 금지 장", sid, ln.no, ln.raw);
    }
  }
}

/** 질문 시기: 모든 장이 코드가 정한 같은 최적 달을 말해야 한다. 대운 교체 달은 최적이 될 수 없다 */
function checkTiming(L: Loaded, secs: Record<string, string>) {
  const qt = L.core.questionTiming ?? "";
  const best = /최적\s*(\d{4})년\s*(\d{1,2})월/.exec(qt);
  if (!best) return;
  const bestYear = Number(best[1]);
  const bestMonth = Number(best[2]);
  const changeYm = L.chart.nextDaewoonDate?.slice(0, 7);
  if (changeYm && changeYm === `${bestYear}-${String(bestMonth).padStart(2, "0")}`) {
    add("F", "질문 시기 불일치", "core", 0, qt, "대운 교체 달이 최적 달로 정해짐");
  }
  const bad = (m: { year: number | null; month: number }) => m.month !== bestMonth || (m.year !== null && m.year !== bestYear);
  // 핵심 한 줄의 월도 같은 달이어야 한다
  for (const m of stripQuotes(L.core.oneLine ?? "").matchAll(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/g)) {
    if (bad({ year: m[1] ? Number(m[1]) : null, month: Number(m[2]) })) add("F", "질문 시기 불일치", "core", 0, L.core.oneLine, `핵심 한 줄의 "${m[0]}"가 코드가 정한 최적 ${bestYear}년 ${bestMonth}월과 다름`);
  }
  if (L.core.oneLine && endsPlainDa(L.core.oneLine)) add("N", "핵심 한 줄 말투", "core", 0, L.core.oneLine, "반말 해체(~야/~해)로 통일 — '~다'로 끝남");
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      if (ln.isHeading || /^\s*[📜]/.test(ln.raw)) continue;
      for (const s of sentences(stripQuotes(ln.body))) {
        const claim = bestMonthClaim(s);
        if (claim && bad(claim)) add("F", "질문 시기 불일치", sid, ln.no, s, `최적 달이 ${bestYear}년 ${bestMonth}월이 아님`);
      }
    }
    // 장마다 한 줄 요약(### 한 줄로 보면 바로 아래)의 시기 월도 같은 달이어야 한다
    const lines = toLines(md);
    lines.forEach((ln, i) => {
      if (!ln.isHeading || !/한 줄로 보면/.test(ln.raw)) return;
      const next = lines[i + 1]?.body ?? "";
      for (const m of stripQuotes(next).matchAll(/이직|옮기|퇴사|결정/g)) {
        void m;
        for (const mm of stripQuotes(next).matchAll(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/g)) {
          if (bad({ year: mm[1] ? Number(mm[1]) : null, month: Number(mm[2]) })) add("F", "질문 시기 불일치", sid, lines[i + 1].no, next, "한 줄 요약의 이직·결정 시기가 최적 달과 다름");
        }
        break;
      }
    });
  }
}

function checkOwnership(L: Loaded, secs: Record<string, string>) {
  const weakness = getIljuProfile(L.chart.ilju).weakness;
  for (const [sid, md] of Object.entries(secs)) {
    // 근거 줄을 쓰지 않는 장에 📜 줄이 남아 있으면 안 된다(조립 단계가 지우므로 보통 0건)
    if (NO_EVIDENCE_SECTION_IDS.has(sid)) {
      for (const ln of toLines(md)) if (ln.evidence) add("F", "근거 줄 금지 장", sid, ln.no, ln.raw);
    }
    if (sid === BALANCE_OWNER_SECTION_ID) continue;
    // 일주 약점은 사주명식풀이만 설명한다
    for (const ln of toLines(md)) {
      if (ln.isHeading || !ln.body.trim() || /^\s*-\s/.test(ln.body)) continue;
      for (const sent of sentences(ln.body)) {
        if (isWeaknessRestatement(sent, weakness)) add("F", "약점 재설명", sid, ln.no, sent, "일주 약점 설명은 사주명식풀이 전담");
      }
    }
    const hits: { no: number; s: string }[] = [];
    for (const ln of toLines(md)) {
      if (ln.isHeading || !ln.body.trim() || /^\s*-\s/.test(ln.body)) continue;
      for (const sent of sentences(ln.body)) if (isBalanceSentence(sent)) hits.push({ no: ln.no, s: sent });
    }
    // 개운법은 이유 한 문장만 허용. 나머지 장은 0건이어야 한다
    const allowed = sid === BALANCE_ONE_SENTENCE_SECTION_ID ? 1 : sid === "health" ? 2 : 0;
    for (const h of hits.slice(allowed)) {
      add("F", "오행 균형 설명 중복", sid, h.no, h.s, sid === BALANCE_ONE_SENTENCE_SECTION_ID ? "개운법은 한 문장만 허용" : "오행 균형 설명은 사주명식풀이 전담");
    }
  }
}

/** 이름 사용·질문 유형·조심할 달 개수 (10차) */
function checkNameAndType(L: Loaded, secs: Record<string, string>) {
  const name = L.chart.name?.trim();
  const type = classifyQuestion((L.chart as { question?: string | null }).question, L.chart.concern);
  const mainCaution = L.core.cautionYms.filter((y) => y.startsWith(`${L.chart.yearRoles.main}-`)).length;
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      if (ln.isHeading) continue;
      const body = stripQuotes(ln.body);
      // 이름이 지워지고 조사만 홀로 남은 문장
      for (const re of ORPHAN_PARTICLE_RES) {
        re.lastIndex = 0;
        for (const m of body.matchAll(re)) add("F", "홀로 남은 조사", sid, ln.no, body.slice(Math.max(0, (m.index ?? 0) - 6), (m.index ?? 0) + 24), `"${m[0].trim()}"가 문장에 홀로 남음(이름만 지워진 흔적)`);
      }
      // 이름 + 호칭 어미 + 조사("별아는")
      if (name) {
        const re = nameVocativeParticleRe(name);
        for (const m of body.matchAll(re)) add("F", "이름+호칭+조사", sid, ln.no, body, `"${m[0]}" — 이름은 호칭으로만, 문장 속에서는 "너"`);
      }
      // 질문이 이직이 아닌데 이직 이야기
      if (!allowsJobChangeTalk(type) && ["intro", "answer", "futureLetters"].includes(sid) && /이직|퇴사|전직/.test(body)) {
        add("F", "질문 유형 불일치", sid, ln.no, body, `질문 유형은 ${type}인데 이직 이야기가 나옴`);
      }
      // "조심해야 할 달이 하나 있어"의 개수가 실제 조심할 달 수와 다름
      for (const s of sentences(body)) {
        const m = /조심[^.!?]{0,6}달[이가]\s*(하나|한\s*개|둘|두\s*개|셋|세\s*개|넷|네\s*개)\s*(?:있|야|이야)/.exec(s);
        if (m) {
          const n = { 하나: 1, 한개: 1, 둘: 2, 두개: 2, 셋: 3, 세개: 3, 넷: 4, 네개: 4 }[m[1].replace(/\s/g, "")] ?? 0;
          if (n && n !== mainCaution) add("F", "숫자 모순", sid, ln.no, s, `조심할 달은 ${L.chart.yearRoles.main}년에 ${mainCaution}개인데 ${n}개라고 함`);
        }
      }
    }
  }
}

/** 사실·표기·구조 추가 검사 (6차 개편) */
function checkExtras(L: Loaded, secs: Record<string, string>) {
  const { chart, core } = L;
  const pillars = [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour].filter(
    (p): p is NonNullable<typeof p> => !!p,
  );
  const best = parseBestYm(core.questionTiming ?? "");
  const asOfYm = chart.asOf.slice(0, 7);
  const q = (chart as { question?: string | null }).question?.trim();
  for (const [sid, md] of Object.entries(secs)) {
    const lines = toLines(md);
    for (const ln of lines) {
      const body = stripQuotes(ln.body);
      // 기둥 수
      for (const s of sentences(body)) {
        const r = inspectPillarCounts(s, pillars);
        if (r) add("F", "기둥 수 불일치", sid, ln.no, s, `${r.part === "sky" ? "위쪽(하늘)" : "아래쪽(땅)"} 글자가 ${r.element}인 기둥은 실제 ${r.actual}개인데 ${r.claimed}개라고 함`);
      }
      // 한자 月·오탈자
      if (/月/.test(ln.raw)) add("F", "한자 月", sid, ln.no, ln.raw, "근거 줄 포함 '月'은 '월'로");
      for (const re of TYPO_AUDIT_RES) {
        re.lastIndex = 0;
        for (const m of ln.raw.matchAll(re)) add("F", "오탈자", sid, ln.no, ln.raw, `"${m[0]}"`);
      }
    }
    // 한마디는 장 끝에 한 번만, 개운법 근거 줄은 끝 하나
    const adviceIdx = lines.map((l, i) => (/^\s*✅/.test(l.raw) ? i : -1)).filter((i) => i >= 0);
    if (adviceIdx.length > 1) add("F", "한마디 위치", sid, lines[adviceIdx[1]].no, lines[adviceIdx[1]].raw, "✅ 한마디는 장 끝에 한 번만");
    if (adviceIdx.length === 1) {
      const lastNonEmpty = [...lines].reverse().find((l) => l.raw.trim());
      if (lastNonEmpty && lastNonEmpty.no !== lines[adviceIdx[0]].no) add("F", "한마디 위치", sid, lines[adviceIdx[0]].no, lines[adviceIdx[0]].raw, "✅ 한마디가 장 맨 끝이 아님");
    }
    if (sid === "gaewoon") {
      const ev = lines.filter((l) => /^\s*📜/.test(l.raw));
      if (ev.length > 1) add("F", "근거 줄 분산", sid, ev[1].no, ev[1].raw, "개운법 근거 줄은 장 끝 하나로");
    }
    // 열두 달: 최소 2문장, 미래 달에 "지금" 금지
    if (sid === "threeYears") {
      lines.forEach((ln, i) => {
        const h = /^\*\*(\d{4})년\s*(\d{1,2})월\s*·/.exec(ln.raw);
        if (!h || Number(h[1]) !== chart.yearRoles.main) return;
        const ym = `${h[1]}-${String(Number(h[2])).padStart(2, "0")}`;
        const txt: string[] = [];
        for (let j = i + 1; j < lines.length; j++) {
          const raw = lines[j].raw;
          if (/^\s*📜/.test(raw) || /^\*\*/.test(raw) || /^\s*#{1,6}\s/.test(raw)) break;
          if (raw.trim()) txt.push(raw.trim());
        }
        const joined = txt.join(" ");
        // 결제일 이전(지난) 달은 과거형 한 문장이 정상이다(코드가 쓴다)
        const isPastMonth = chart.monthly.find((m) => m.ym === ym)?.tense !== "future";
        if (sentences(joined).length < (isPastMonth ? 1 : 2)) add("F", "열두 달 문장 수", sid, ln.no, joined, `${Number(h[2])}월 풀이가 2문장 미만`);
        if (joined.includes(`${chart.yearRoles.review}년`)) add("F", "신년 월 항목의 지난 연도", sid, ln.no, joined, `${Number(h[2])}월 항목(신년)에 ${chart.yearRoles.review}년이 나옴`);
        if (ym > asOfYm && /지금(?!까지|껏)/.test(joined)) add("F", "미래 달 '지금'", sid, ln.no, joined, `${Number(h[2])}월은 아직 오지 않은 달`);
      });
    }
    // 첫마디 규칙
    if (sid === "intro" && best) {
      const rules = { mainYear: chart.yearRoles.main, reviewYear: chart.yearRoles.review, hookLines: getIljuProfile(chart.ilju).hookLines };
      for (const ln of lines) {
        if (ln.isHeading || !ln.body.trim()) continue;
        for (const s of sentences(ln.body)) {
          if (isForbiddenIntroSentence(s, rules)) add("F", "첫마디 금지 문장", sid, ln.no, s, "차선·조심할 달·두 해 정리·미리보기 문구");
          for (const m of stripQuotes(s).matchAll(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/g)) {
            if (Number(m[2]) !== best.month || (m[1] && Number(m[1]) !== best.year)) add("F", "첫마디 금지 문장", sid, ln.no, s, `첫마디에는 최적 ${best.year}년 ${best.month}월만: "${m[0]}"`);
          }
        }
      }
      const last = lastSentence(md);
      if (!isHandoffSentence(last)) add("F", "첫마디 마지막 문장", sid, 0, last, "다음 장(사주명식풀이)으로 넘기는 문장이어야 함");
    }
  }
  // 두 통의 편지: 결제 연도보다 이른 연도는 쓰지 않는다(편지는 신년 12월 31일 시점, 읽는 때는 결제 시점)
  const letters = secs.futureLetters;
  if (letters) {
    const payYear = Number(chart.asOf.slice(0, 4));
    for (const ln of toLines(letters)) {
      if (ln.isHeading) continue;
      for (const m of stripQuotes(ln.raw).matchAll(/(?<!\d)(19\d{2}|20\d{2})\s*년/g)) {
        if (Number(m[1]) < payYear) add("F", "편지 연도", "futureLetters", ln.no, ln.raw, `"${m[0]}"는 ${payYear}년보다 이름`);
      }
      for (const m of ln.raw.matchAll(/\d{4}년\s*12월\s*31일의\s*내가[^.!?\n]{0,40}편지를\s*쓴다/g)) {
        add("F", "편지 첫 문장", "futureLetters", ln.no, m[0], '"…편지를 써."로 시작해야 함');
      }
    }
  }
  // 대운 해석 방향: 이미 많은 기운이 더해지는 대운을 '따뜻하고 안정'처럼 좋게만 풀면 안 된다
  if (secs.daewoon) {
    for (const ln of toLines(secs.daewoon)) {
      if (ln.isHeading || /^\s*-\s/.test(ln.body)) continue;
      const sents = sentences(stripQuotes(ln.body));
      for (let si = 0; si < sents.length; si++) {
        const sent = sents[si];
        // 대운 이름은 앞 문장에서 말하고 다음 문장에서 풀이하는 경우가 많아 앞 문장까지 함께 본다
        const ctx = `${sents[si - 1] ?? ""} ${sent}`;
        for (const it of buildDaewoonPromptItems(chart)) {
          const mentions = ctx.includes(`${it.stem}${it.branch}`) || ctx.includes(`${it.startYear}년`) || new RegExp(`(?<![0-9])${it.startAge}세`).test(ctx);
          if (!mentions) continue;
          if (it.addsExcessElement && !it.includesUsefulElement && POSITIVE_DAEWOON_WORDS.test(sent) && !CAUTION_DAEWOON_WORDS.test(sent)) {
            add("F", "대운 해석 방향", "daewoon", ln.no, sent, `${it.stem}${it.branch}: ${it.effectLabel} 인데 좋게만 풀었음`);
          }
        }
      }
    }
  }
  // 달 개수 숫자 모순: "조심할 달이 하나 있어" 뒤에 두 달 나열
  for (const [sid, md] of Object.entries(secs)) {
    for (const c of inspectMonthCountContradictions(md.split("\n"))) add("F", "숫자 모순", sid, c.line, c.text, `달 ${c.declared}개라 해 놓고 ${c.listed}개를 나열`);
  }
  // 일간과 다른 오행을 "같은 X 기운"이라 부름 / 대운 장의 나이 어림말 / 고립 문단(참고)
  const dayWord = dayElementWord(chart.dayMaster?.element);
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      for (const w of wrongSameElement(ln.raw, dayWord)) add("F", "같은 기운 오용", sid, ln.no, ln.raw, `"${w}" — 중심 글자(${dayWord})와 다른 오행인데 '같은'이라 함`);
      if (sid === "daewoon" && !ln.isHeading && VAGUE_AGE_RE.test(stripQuotes(ln.body))) {
        add(VAGUE_AGE_NUMERIC_RE.test(stripQuotes(ln.body)) ? "F" : "N", "대운 나이 어림말", sid, ln.no, ln.body, "나이는 코드가 준 구간(ageRange) 숫자만");
      }
    }
    if (sid !== "threeYears") {
      for (const p of isolatedParagraphs(md)) add("N", "한 문장짜리 고립 문단", sid, 0, p.text, "삭제 뒤 남은 조각이거나 말이 끊겼는지 확인");
    }
  }
  // 질문 원문: 답 장은 「원문」 그대로, 연도·표현을 바꾼 인용은 금지
  if (q && secs.answer) {
    if (!secs.answer.includes(`「${q}」`)) add("F", "질문 원문 인용", "answer", 0, q, "질문을 「」로 원문 그대로 인용하지 않음");
    const variant = replaceRelativeYears(q, chart.asOf);
    if (variant !== q) {
      for (const [sid, md] of Object.entries(secs)) {
        const stripped = md.split(`「${q}」`).join("");
        for (const ln of toLines(stripped)) if (ln.raw.includes(variant)) add("F", "질문 원문 인용", sid, ln.no, ln.raw, `"${variant}"처럼 연도로 바꿔 인용함`);
      }
    }
  }
}

function checkLeaks(secs: Record<string, string>, stored: Record<string, string>) {
  const markers: [RegExp, string][] = [
    [/<<<|>>>/g, "<<< >>> 표식"],
    [/SAJU\s*:/g, "SAJU: 표식"],
    [/\(약\s*\d+\s*자\)|\d+\s*~\s*\d+\s*자(?!리)/g, "글자 수 지시"],
    [/\{[a-zA-Z_]+\}|\{\{|\}\}|\{신년\}|\{main\}/g, "치환 안 된 자리표시"],
    [/\bundefined\b|\bnull\b|\bNaN\b|\[object Object\]/g, "undefined/null"],
    [/```/g, "코드펜스"],
    [/\u0000/g, "널 문자"],
    [/·\s*본문|·\s*근거·한마디|본문\s*\(\d+\s*~\s*\d+\s*단락\)/g, "작업용 제목"],
  ];
  void stored; // 저장 원문의 <<<SAJU:id>>> 표식은 다중 장 분할용이라 정상. 화면용 장만 검사한다.
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      for (const [re, why] of markers) {
        re.lastIndex = 0;
        for (const m of ln.raw.matchAll(re)) add("F", "표식 누출", sid, ln.no, ln.raw, `${why} "${m[0]}"`);
      }
    }
  }
  const metaExtra = [/이\s*규칙(?:에\s*따라|대로|을\s*(?:지켜|따라)|상)/g, /규칙에\s*따라/g, /지시(?:에|대로|받)/g, /다음\s*장에서\s*(?:쓰|다루)/g, /작성\s*(?:규칙|지침)/g, /출력\s*형식/g];
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      const body = stripQuotes(ln.body);
      for (const re of [...META_RULE_LEAK, ...metaExtra]) {
        re.lastIndex = 0;
        for (const m of body.matchAll(re)) add("F", "규칙 문장 누출", sid, ln.no, body, `"${m[0]}"`);
      }
    }
  }
}

/** "### 한 줄로 보면" 블록은 중복 검사에서 뺀다(장 맨 앞 한 줄 요약이 본문과 겹치는 것은 정상) */
function withoutSummaryBlock(md: string): string {
  const out: string[] = [];
  let skipping = false;
  for (const line of md.split("\n")) {
    if (/^\s*#{1,6}\s/.test(line)) skipping = /한 줄로 보면/.test(line);
    if (!skipping) out.push(line);
  }
  return out.join("\n");
}

function checkDuplicates(secs: Record<string, string>) {
  for (const [sid, md0] of Object.entries(secs)) {
    const md = withoutSummaryBlock(md0);
    // 두 통의 편지는 PRD 8-1대로 "N년 12월 31일의 내가"로 같이 시작하므로 그 여는 문장은 중복으로 보지 않는다
    const isLetterOpener = (x: { match: string }) => /^\d{4}년\s*12월\s*31일의\s*내가/.test(x.match);
    for (const i of inspectDuplicateSentences(md).filter((x) => !isLetterOpener(x))) add("F", "중복 문장", sid, i.line, i.match);
    for (const i of inspectNearDuplicateSentences(md).filter((x) => !/^\*\*(?:\d{4}년\s*)?\d{1,2}월/.test(x.match) && !/^(?:그다음\s*|그\s*뒤\s*)?(?:\d{4}년\(\d+살\s*무렵\)|\d+살\s*무렵)/.test(x.match) && !/\d{4}년[^.!?]{0,12}\d+살\s*무렵/.test(x.match) && !isLetterOpener(x))) add("F", "근접 중복 문장", sid, i.line, i.match);
  }
  // 장 사이 완전 동일 문장 (25자 이상)
  const seen = new Map<string, string>();
  for (const [sid, md] of Object.entries(secs)) {
    for (const ln of toLines(md)) {
      if (ln.isHeading || /^\s*[✅📜]/.test(ln.raw)) continue;
      for (const s of sentences(ln.body)) {
        const key = s.replace(/[\s*]/g, "");
        if (key.length < 25) continue;
        const prev = seen.get(key);
        if (prev && prev !== sid) add("F", "중복 문장", sid, ln.no, s, `${prev} 장에도 같은 문장`);
        else if (!prev) seen.set(key, sid);
      }
    }
  }
}

function checkReference(L: Loaded, secs: Record<string, string>) {
  for (const r of inspectCrossSectionRepeats(secs)) {
    add("N", "장 사이 반복 구절", r.sectionIds.join("/"), 0, r.phrase);
  }
  // 장 사이 근접 중복
  const entries = Object.entries(secs);
  const pool: { sid: string; s: string }[] = [];
  for (const [sid, md] of entries) {
    for (const ln of toLines(md)) {
      if (ln.isHeading || /^\s*[✅📜]/.test(ln.raw)) continue;
      for (const s of sentences(ln.body)) if (s.replace(/\s/g, "").length >= 25) pool.push({ sid, s });
    }
  }
  const reported = new Set<string>();
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      if (pool[i].sid === pool[j].sid) continue;
      if (sentenceSimilarity(pool[i].s, pool[j].s) >= 0.85) {
        const k = `${pool[i].sid}|${pool[j].sid}|${pool[j].s.slice(0, 20)}`;
        if (!reported.has(k)) {
          reported.add(k);
          add("N", "장 사이 근접 문장", `${pool[i].sid}/${pool[j].sid}`, 0, pool[j].s);
        }
      }
    }
  }
  // 약점 재설명 의심: 사주명식풀이의 '약점과 주의' 문장과 비슷한 문장이 다른 장에 있으면 참고로 알린다
  const myeong = secs[BALANCE_OWNER_SECTION_ID];
  if (myeong) {
    const weak: string[] = [];
    let inWeak = false;
    for (const ln of toLines(myeong)) {
      if (ln.isHeading) {
        inWeak = /약점/.test(ln.raw);
        continue;
      }
      if (inWeak && !/^\s*[✅📜]/.test(ln.raw)) for (const s of sentences(ln.body)) if (s.replace(/\s/g, "").length >= 20) weak.push(s);
    }
    for (const [sid, md] of entries) {
      if (sid === BALANCE_OWNER_SECTION_ID) continue;
      for (const ln of toLines(md)) {
        if (ln.isHeading || /^\s*[✅📜]/.test(ln.raw)) continue;
        for (const s of sentences(ln.body)) {
          if (s.replace(/\s/g, "").length < 20) continue;
          if (weak.some((w) => sentenceSimilarity(w, s) >= 0.55)) add("N", "약점 재설명 의심", sid, ln.no, s, "사주명식풀이 '약점과 주의'와 비슷한 문장");
        }
      }
    }
  }
  const gw = L.chart.gaewoon;
  const gwWords = [...gw.colors, ...gw.directions];
  for (const [sid, md] of entries) {
    for (const ln of toLines(md)) {
      const body = stripQuotes(ln.body);
      if (ln.isHeading) continue;
      for (const m of findDefinitiveReviewMatches(body)) add("N", "단정 표현", sid, ln.no, body, `복기 단정 "${m}"`);
      for (const re of [...DEFINITIVE_FUTURE, /반드시|100\s*%|무조건|확실히|틀림없이/g]) {
        re.lastIndex = 0;
        for (const m of body.matchAll(re)) add("N", "단정 표현", sid, ln.no, body, `"${m[0]}"`);
      }
      for (const re of D_DAY_LEAK) {
        re.lastIndex = 0;
        for (const m of body.matchAll(re)) add(sid === "futureLetters" ? "N" : "F", "상대 시간 표현", sid, ln.no, body, `"${m[0]}" — 시기는 "YYYY년 M월"로만`);
      }
      for (const re of HONORIFIC_LEAK) {
        re.lastIndex = 0;
        for (const m of body.matchAll(re)) add("N", "존댓말", sid, ln.no, body, `"${m[0]}"`);
      }
      if (/미리보기/.test(body)) add("N", "미리보기 언급", sid, ln.no, body);
      REDUNDANT_ENDING_RE.lastIndex = 0;
      for (const m of body.matchAll(REDUNDANT_ENDING_RE)) add("N", "어미 중복", sid, ln.no, body, `"${m[0]}" — '수'가 겹침`);
      if (sid === "daewoon" && /결정하지|이직|퇴사|옮기지|옮겨/.test(body)) add("N", "대운 장 결정 조언", sid, ln.no, body, "이직·결정 조언은 질문 답 장 담당");
      if (sid !== "gaewoon") for (const w of gwWords) if (body.includes(w) && /색|쪽|방향|곁에|입|두면/.test(body)) add("N", "개운 목록 분산", sid, ln.no, body, `"${w}"`);
      const rep = /(\S{2,})\s+\1(?=[\s.,!?])/.exec(body);
      if (rep) add("N", "단어 반복", sid, ln.no, body, `"${rep[1]}"`);
    }
    // 질문 시기를 말할 책임이 있는 장(복기·신년운, 질문 답, 편지)은 제외. 대운 장은 날짜 1~2번 + 이직·결정 조언 금지를 이 검사로 확인한다
    if (!["threeYears", "answer", "futureLetters"].includes(sid)) {
      for (const i of inspectQuestionTimingOveruse(md, L.core.questionTiming)) add("N", "질문 시기 남발", sid, i.line, i.match);
    }
  }
}

/* ------------------------------------------------------------------ 리포트 */

function render(L: Loaded, secs: Record<string, string>): string {
  const F = findings.filter((f) => f.sev === "F");
  const N = findings.filter((f) => f.sev === "N");
  const group = (list: Finding[]) => {
    const m = new Map<string, Finding[]>();
    for (const f of list) m.set(f.code, [...(m.get(f.code) ?? []), f]);
    return m;
  };
  const out: string[] = [];
  out.push(`# 리포트 감사 — ${L.id}`);
  out.push("");
  out.push(`- 출처: ${L.source}`);
  out.push(`- 연도: 복기 ${L.chart.yearRoles.review} / 신년 ${L.chart.yearRoles.main} · 결제 기준 ${L.chart.asOf}`);
  out.push(`- 장 ${Object.keys(secs).length}개, 총 ${Object.values(secs).reduce((a, s) => a + s.length, 0).toLocaleString()}자`);
  if (L.runMeta) {
    out.push(`- 비용 $${L.runMeta.costUsd.toFixed(4)}(공식 단가, Sonnet ${L.runMeta.sonnetCalls}회·Haiku ${L.runMeta.haikuCalls}회) · 생성 시간 ${L.runMeta.durationSec == null ? "알 수 없음" : `${L.runMeta.durationSec}초`}`);
    // 재생성(phase "regen") 호출은 위 비용·호출 수에 이미 들어 있다
    out.push(`- 재생성 ${L.runMeta.regenSections.length}장(${L.runMeta.regenCalls}회)${L.runMeta.regenSections.length ? `: ${L.runMeta.regenSections.join(", ")}` : ""}`);
  }
  out.push(`- **치명 ${F.length}건 / 참고 ${N.length}건**`);
  out.push("");
  out.push("## 요약");
  out.push("");
  out.push("| 구분 | 항목 | 건수 |");
  out.push("| --- | --- | ---: |");
  for (const [code, list] of group(F)) out.push(`| 치명 | ${code} | ${list.length} |`);
  for (const [code, list] of group(N)) out.push(`| 참고 | ${code} | ${list.length} |`);
  if (findings.length === 0) out.push("| - | 없음 | 0 |");
  out.push("");
  out.push("## 치명");
  out.push("");
  if (F.length === 0) out.push("없음");
  for (const [code, list] of group(F)) {
    out.push(`### ${code} (${list.length})`);
    out.push("");
    for (const f of list) {
      out.push(`- \`${f.section}${f.line ? `:L${f.line}` : ""}\` ${f.snippet}${f.note ? ` — _${f.note}_` : ""}`);
    }
    out.push("");
  }
  out.push("## 참고");
  out.push("");
  if (N.length === 0) out.push("없음");
  for (const [code, list] of group(N)) {
    out.push(`### ${code} (${list.length})`);
    out.push("");
    for (const f of list.slice(0, 30)) out.push(`- \`${f.section}${f.line ? `:L${f.line}` : ""}\` ${f.snippet}${f.note ? ` — _${f.note}_` : ""}`);
    if (list.length > 30) out.push(`- … 외 ${list.length - 30}건`);
    out.push("");
  }
  out.push("## 장별 글자 수");
  out.push("");
  out.push("| 장 | 글자 | 치명 | 참고 |");
  out.push("| --- | ---: | ---: | ---: |");
  for (const [sid, md] of Object.entries(secs)) {
    out.push(`| ${sid} | ${md.length.toLocaleString()} | ${F.filter((f) => f.section === sid).length} | ${N.filter((f) => f.section === sid).length} |`);
  }
  out.push("");
  return out.join("\n");
}

/* ------------------------------------------------------------------ 비문 탐지 (선택, Haiku) */

/** Haiku 비문 탐지는 src/lib/ai/proofread.ts 모듈을 쓴다(수정 없음, 목록만) */
async function runProofread(secs: Record<string, string>) {
  loadEnvLocal();
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY가 없습니다(.env.local)");
  return proofreadSections(secs, key);
}

/** 후처리 삭제: 저장된 원문(report:{id}:raw)과 최종 본문을 견준 결과. 건수에는 넣지 않는다 */
function renderDeletions(L: Loaded): string {
  const raw = L.raw ?? {};
  const jobs = SECTION_JOBS.filter((j) => raw[sectionStorageKey(j)] != null && L.stored[sectionStorageKey(j)] != null);
  if (jobs.length === 0) return "\n## 후처리 삭제\n\n- 후처리 전 원문(report:{id}:raw)이 없어 건너뜀(dev 생성 주문에만 저장된다)\n";
  const out: string[] = ["", "## 후처리 삭제 (원문 ↔ 최종 본문, 건수에 포함하지 않음)", "", "| 장 | 삭제 문장 | 삭제 문단 | 이유 |", "| --- | ---: | ---: | --- |"];
  const detail: string[] = [];
  for (const j of jobs) {
    const key = sectionStorageKey(j);
    const r = findDeletions(raw[key], L.stored[key]);
    out.push(`| ${j.jobId} | ${r.sentences.length} | ${r.paragraphs.length} | ${Object.entries(r.byReason).map(([k, v]) => `${k} ${v}`).join(", ") || "-"} |`);
    for (const d of r.sentences) detail.push(`- \`${j.jobId}:L${d.line}\` [${d.reason}] ${mask(d.text.replace(/\s+/g, " ")).slice(0, 110)}`);
    for (const p of r.paragraphs) detail.push(`- \`${j.jobId}:L${p.line}\` **문단 통째 삭제** ${mask(p.text.replace(/\s+/g, " ")).slice(0, 110)}`);
  }
  return `${out.join("\n")}\n\n### 삭제 위치(원문 줄 번호)\n\n${detail.join("\n") || "- 없음"}\n`;
}

async function main() {
  const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
  const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const proofread = flags.includes("--proofread");
  if (!arg) {
    console.error("사용법: npm run audit -- <orderId|golden> [--proofread]");
    process.exit(2);
  }
  const L = arg === "golden" ? loadGolden() : arg.startsWith("bundle:") ? loadBundle(arg.slice(7)) : await loadOrder(arg);
  buildMasks(L);
  const secs = assembleTocSections(L.stored, L.chart.yearRoles.main, L.chart.maritalStatus === "married");
  checkFacts(L, secs);
  for (const f of checkDepth(L.chart, secs, { partial: L.partial, core: L.core })) add(f.sev, f.code, f.section, f.line, f.snippet, f.note);
  checkParticles(L, secs);
  checkForbidden(L, secs);
  checkStructure(L, secs);
  checkTiming(L, secs);
  checkOwnership(L, secs);
  checkExtras(L, secs);
  checkNameAndType(L, secs);
  checkLeaks(secs, L.stored);
  checkDuplicates(secs);
  checkReference(L, secs);

  const dir = path.join(ROOT, "docs", "audit");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${L.id}.md`);
  fs.writeFileSync(file, render(L, secs) + renderDeletions(L), "utf8");
  const F = findings.filter((f) => f.sev === "F").length;
  const N = findings.length - F;
  console.log(`audit ${L.id}: 치명 ${F}건 / 참고 ${N}건 → docs/audit/${L.id}.md`);
  if (proofread) {
    const r = await runProofread(secs);
    const lines = [
      `# 비문 의심 문장 — ${L.id} (Haiku, 수정 없음, 치명·참고 건수에 포함하지 않음)`,
      "",
      `- 호출 ${r.calls}회, 비용 약 $${r.usd.toFixed(4)}, 의심 ${r.issues.length}건`,
      "",
      ...r.issues.map((i) => `- \`${i.section}\` ${i.sentence} — _${i.reason}_${i.kind === "typo" ? " **[오타·확실]**" : ""}`),
      "",
    ];
    const maskedLines = lines.map((l) => mask(l));
    fs.writeFileSync(path.join(dir, `${L.id}.proofread.md`), maskedLines.join("\n"), "utf8");
    fs.appendFileSync(file, `\n## 비문 의심 문장(Haiku, 수정 없음 · 건수에 포함하지 않음)\n\n${maskedLines.slice(2).join("\n")}\n`, "utf8");
    console.log(`proofread ${L.id}: 의심 ${r.issues.length}건, 호출 ${r.calls}회, $${r.usd.toFixed(4)} → docs/audit/${L.id}.proofread.md`);
  }
  process.exit(F > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(2);
});
