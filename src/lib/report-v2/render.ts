/**
 * AI JSON → 화면 양식(장별 마크다운, delivery/parse-section.ts가 읽는 형식)과 표지·달력용 핵심 값.
 * 문장은 고치지 않는다. 표(대운 목록·개운 한눈에)는 코드 계산값으로 그린다.
 */
import { ganjiKo, stemEl, branchEl } from "../saju/analysis";
import { bankEntryOf, bridgeOf, FIXED_LEAD } from "../saju/first-words-bank";
import type { ChartFacts } from "../saju/compute";
import { chapterSpecs, hasQuestion, SECTION_ORDER, sectionTitle, type ChapterSpec } from "./outline";
import type { ChapterContent, ReportContent, ReportCore } from "./types";

const EL_WORD: Record<string, string> = { 목: "나무", 화: "불", 토: "흙", 금: "쇠", 수: "물" };
/** 문단 안 줄바꿈은 화면 블록 규칙(한 줄 = 한 문단)에 맞춰 공백으로 바꾼다. 문장은 그대로 */
const flat = (s: string | undefined): string => (s ?? "").replace(/\s*\n+\s*/g, " ").trim();
const stars = (n: number): string => {
  const k = Math.max(1, Math.min(5, Math.round(n || 1)));
  return "★".repeat(k) + "☆".repeat(5 - k);
};
const ymdKo = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
};

function paragraphs(list: string[] | undefined): string[] {
  return (list ?? []).map(flat).filter(Boolean);
}

function chapterBody(spec: ChapterSpec, ch: ChapterContent, insertBefore?: Record<string, string[]>): string[] {
  const out: string[] = [];
  if (spec.oneLine && flat(ch.oneLine)) out.push("### 한 줄로 보면", flat(ch.oneLine));
  const got = ch.sections ?? [];
  if (!spec.headings.length) {
    // 소제목이 없는 장(질문 없는 답변 장)은 문단만 잇는다
    out.push(...got.flatMap((sec) => paragraphs(sec.paragraphs)));
  } else {
    // 소제목 수가 코드 구조와 같으면 코드의 소제목을 쓰고(혼인 상태별 제목 유지), 다르면 받은 소제목을 그대로 쓴다
    const same = got.length === spec.headings.length;
    got.forEach((sec, i) => {
      const h = same ? spec.headings[i] : flat(sec.heading) || spec.headings[i] || "";
      if (insertBefore?.[h]) out.push(...insertBefore[h]);
      out.push(`### ${h}`, ...paragraphs(sec.paragraphs));
    });
  }
  if (spec.evidence && flat(ch.evidence)) out.push(`📜 근거: ${flat(ch.evidence)}`);
  if (spec.advice && flat(ch.advice)) out.push(`✅ 아씨의 한마디: ${flat(ch.advice)}`);
  return out;
}

function daewoonTable(chart: ChartFacts, labels: { index: number; label: string }[]): string[] {
  const rows = chart.daewoon.map((d, i) => {
    const label = flat(labels.find((l) => l.index === i + 1)?.label) || "흐름";
    const el = [...new Set([EL_WORD[stemEl(d.stem)], EL_WORD[branchEl(d.branch)]])].join("·");
    const date = d.startDate ? ymdKo(d.startDate) : `${d.startYear}년 1월 1일`;
    return `- ${d.startAge}세부터 · ${date} · ${d.stem}${d.branch}(${ganjiKo(d.stem, d.branch)}) · ${el} 기운 · ${label}${i === chart.currentDaewoonIndex ? " ◀ 지금" : ""}`;
  });
  return ["**대운 한눈에** (나이는 대운이 시작되는 날 기준 만 나이)", [...rows, `- 다음 대운이 바뀌는 날: ${ymdKo(chart.nextDaewoonDate)}`].join("\n")];
}

function gaewoonTable(chart: ChartFacts): string[] {
  const g = chart.gaewoon;
  return ["**개운 한눈에**", [`- 색: ${g.colors.join("·")}`, `- 방향: ${g.directions.join("·")}`, `- 숫자: ${g.numbers.join("·")}`, `- 계절: ${g.season}`].join("\n")];
}

/** 화면 장 id(SECTION_ORDER) → 마크다운 */
export function renderSections(chart: ChartFacts, c: ReportContent): Record<string, string> {
  const main = chart.yearRoles.main;
  const marital = chart.maritalStatus;
  const noQ = !hasQuestion(chart);
  const title = (id: string) => `## ${sectionTitle(id, main, marital, noQ)}`;
  const out: Record<string, string> = {};
  const join = (parts: string[]) => parts.filter(Boolean).join("\n\n");

  // 첫마디 = 고정 멘트 + 은행 본문 + 다리 문장(AI 글 없음). 다리 문장 바로 다음에 답변 장이 시작된다
  out.intro = join([title("intro"), `${FIXED_LEAD} ${bankEntryOf(chart).body.join(" ")}`, bridgeOf(chart)]);
  for (const spec of chapterSpecs(chart)) {
    const ch = c[spec.key] as ChapterContent;
    if (!ch) continue;
    if (spec.key === "daewoon") {
      out.daewoon = join([title("daewoon"), ...daewoonTable(chart, c.daewoonLabels ?? []), ...chapterBody(spec, ch)]);
    } else if (spec.key === "threeYears") {
      const months = [...(c.months ?? [])].sort((a, b) => a.month - b.month);
      const monthBlock = months.map((m) => `**${main}년 ${m.month}월 · ${m.tag} · ${stars(m.stars)}**\n${flat(m.body)}`);
      // 핵심 달 행동 가이드(열두 달 끝): 라벨 + 목록
      const keyBlock = [...(c.keyMonths ?? [])]
        .sort((a, b) => a.month - b.month)
        .flatMap((k) => [`**${k.month}월 · ${flat(k.keyword)}**`, [`- 꼭 확인할 일: ${flat(k.check)}`, `- 해볼 것: ${flat(k.act)}`, `- 피할 선택: ${flat(k.avoid)}`].join("\n")]);
      const years = (c.twoYears ?? []).map((y) => `- ${y.year}년 · ${flat(y.label).replace(/\s*·\s*/g, " · ")} · ${stars(y.stars)}`);
      out.threeYears = join([
        title("threeYears"),
        ...chapterBody(spec, ch, {
          "두 해 한눈에": ["### 신년 열두 달", ...monthBlock, ...(keyBlock.length ? ["### 핵심 달 행동 가이드", ...keyBlock] : [])],
        }).flatMap((line) => (line === "### 두 해 한눈에" && years.length ? [line, "**두 해 한눈에 보기**", years.join("\n")] : [line])),
      ]);
    } else if (spec.key === "gaewoon") {
      out.gaewoon = join([title("gaewoon"), ...gaewoonTable(chart), ...chapterBody(spec, ch)]);
    } else if (spec.key === "answer") {
      const q = chart.question?.trim();
      out.answer = join([title("answer"), q ? `「${flat(q)}」` : "", flat(c.answerOpening), ...chapterBody(spec, ch)]);
    } else {
      out[spec.key] = join([title(spec.key), ...chapterBody(spec, ch)]);
    }
  }
  out.futureLetters = join([title("futureLetters"), ...paragraphs(c.futureLetter?.paragraphs)]);
  // 화면 순서에 없는 키는 두지 않는다
  return Object.fromEntries(SECTION_ORDER.filter((id) => out[id]).map((id) => [id, out[id]]));
}

export function coreOf(chart: ChartFacts, c: ReportContent): ReportCore {
  const main = chart.yearRoles.main;
  return {
    oneLine: flat(c.oneLine),
    keywords: (c.keywords ?? []).map(flat).filter(Boolean).slice(0, 3),
    months: [...(c.months ?? [])]
      .sort((a, b) => a.month - b.month)
      .map((m) => ({ ym: `${main}-${String(m.month).padStart(2, "0")}`, score: Math.max(1, Math.min(5, Math.round(m.stars || 1))), tag: m.tag })),
  };
}
