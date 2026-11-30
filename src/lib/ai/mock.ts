import { mainYearMonthYms } from "../report/facts";
import type { ThreeYearsData } from "../report/three-years";
import type { ChartFacts } from "../saju/compute";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { withJosa } from "../saju/analysis/josa";
import { GROUP_SHORT, groupOfGod } from "../saju/analysis/tables";
import { NO_ADVICE_SECTION_IDS, NO_EVIDENCE_SECTION_IDS } from "../report/briefs";
import { firstSentences, materialsForJob } from "../report/materials";
import { buildFixedCoreMonths } from "../saju/month-scores";
import { findLowestEnergyMonth, sectionTitle } from "../saju/preview";
import { sectionMarker } from "./section-markers";
import type { SectionJob } from "./sections";
import type { CoreInsight } from "./types";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 장별 1~3초 지연 (jobId 해시로 결정적). MOCK_AI_FAST=1 이면 즉시. */
export function mockDelayMs(seed: string): number {
  if (process.env.MOCK_AI_FAST === "1" || process.env.MOCK_AI_FAST === "true") return 0;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return 1000 + (h % 2001);
}

function clampScore(n: number): 1 | 2 | 3 | 4 | 5 {
  return Math.max(1, Math.min(5, Math.round(n))) as 1 | 2 | 3 | 4 | 5;
}

export async function mockCoreInsight(chart: ChartFacts): Promise<CoreInsight> {
  await sleep(mockDelayMs(`core:${chart.ilju}`));
  const months = buildFixedCoreMonths(chart);

  const peak = [...months].sort((a, b) => b.score - a.score || a.ym.localeCompare(b.ym))[0];
  const caution = months.filter((m) => m.tag === "주의").map((m) => m.ym);

  return {
    oneLine: `${chart.ilju} 일주의 너, ${chart.concern} 고민이 사주에 그대로 드러나.`,
    keywords: [chart.ilju, chart.dayMaster.element, chart.concern],
    strength:
      chart.missingElements.length >= 2
        ? "weak"
        : chart.excessElements.length >= 2
          ? "strong"
          : "balanced",
    usefulElement: chart.usefulElement,
    yearThemes: chart.yearly.map((y, i) => ({
      year: y.year,
      keyword: i === 0 ? "정리와 복기" : "자리 잡기",
      score: clampScore(3 + (i % 3)),
    })),
    months,
    peakMoneyYm: peak?.ym ?? months[0]?.ym ?? `${chart.yearRoles.main}-03`,
    cautionYms: caution,
    questionTiming: `${chart.concern} 최적 ${chart.yearRoles.main}년 4월 전후, 차선 6~7월, 8월 결정 금지`,
    luckyColor: chart.gaewoon.colors[0] ?? "남색",
    luckyNumber: chart.gaewoon.numbers[0] ?? 1,
    luckyDirection: chart.gaewoon.directions[0] ?? "북쪽",
  };
}

export async function mockThreeYearsDelay(chart: ChartFacts): Promise<void> {
  await sleep(mockDelayMs(`section:threeYears:${chart.ilju}`));
}

/** MOCK: threeYears JSON 자리 (제목·달 이름·별점·근거는 코드가 조립). 문장은 엔진 근거를 뜻만 풀어 쓴다 */
export function mockThreeYearsData(chart: ChartFacts): ThreeYearsData {
  const seenPairs = new Set<string>();
  let frameCounter = 0;
  const a = analysisOf(chart);
  const seunPlain = (year: number) => firstSentences(a.evidenceIndex[`seun:${year}`]?.plain ?? "", 2).replace(/^\d{4}년은 /, "");
  const worst = [...a.monthTags].filter((t) => t.ym.startsWith(`${chart.yearRoles.review}-`)).sort((x, y) => y.rank - x.rank)[0];
  const worstEffect = a.wolun.find((w) => w.id === `wolun:${worst?.ym}`);
  const part = (text: string, evidence: string) => ({
    text: text || "이 시기는 큰 부딪힘 없이 흘러가는 흐름이야.",
    evidence,
    advice: "큰 결정은 좋은 달에 몰아서 하고, 움직임이 큰 달에는 일정을 느슨하게 잡아.",
  });
  const gz = (y: number) => a.seun.find((s) => s.id === `seun:${y}`);
  const ev = (y: number) => {
    const s = gz(y);
    return s ? `${s.stem}${s.branch}년 기운이 타고난 명식과 만나는 자리가 이 흐름의 바탕이야` : "이 해의 기운이 이 흐름의 바탕이야";
  };
  return {
    oneLine: `${chart.yearRoles.review}년은 정리, ${chart.yearRoles.main}년은 자리를 잡는 해야.`,
    review: part(`${chart.yearRoles.review}년은 ${seunPlain(chart.yearRoles.review)}`, ev(chart.yearRoles.review)),
    reviewHeavy: part(
      worstEffect ? `${chart.yearRoles.review}년 ${Number(worst.ym.slice(5, 7))}월은 ${firstSentences(worstEffect.reasons[0] ?? "", 2)}` : "",
      ev(chart.yearRoles.review),
    ),
    main: part(`${chart.yearRoles.main}년은 ${seunPlain(chart.yearRoles.main)}`, ev(chart.yearRoles.main)),
    months: mainYearMonthYms(chart).map((ym) => {
      const pairKey = (() => { const x = a.wolun.find((q) => q.id === `wolun:${ym}`); return x ? `${x.stemGod}/${x.branchGod}` : ym; })();
      const seenBefore = seenPairs.has(pairKey);
      seenPairs.add(pairKey);
      const w = a.wolun.find((x) => x.id === `wolun:${ym}`);
      const tagWord = ((t) => (t === "기회" || t === "재물" ? "힘을 받는 달" : t === "다지기" ? "차분히 다지는 달" : t === "휴식" ? "숨을 고르는 달" : "살펴 가야 하는 달"))(a.monthTags.find((x) => x.ym === ym)?.tag ?? "다지기");
      const sg = w ? GROUP_SHORT[groupOfGod(w.stemGod)] : "";
      const bg = w ? GROUP_SHORT[groupOfGod(w.branchGod)] : "";
      const mo1 = Number(ym.slice(5, 7));
      const monthWord = ["", "새해 첫 달의 얼어붙은 공기 속에서", "이른 봄바람이 부는 사이에", "새싹이 올라오는 무렵에", "꽃이 피고 지는 철에", "초여름 햇살이 드는 때에", "장마를 앞둔 한여름 문턱에", "무더위가 깊은 때에", "더위가 꺾이기 시작하는 때에", "하늘이 높아지는 가을 문턱에", "단풍이 물드는 철에", "찬 바람이 도는 초겨울에", "한 해를 접는 마지막 달에"][mo1];
      const frames = [`${monthWord} ${tagWord}이라 ${sg}이 앞서고 ${bg}이 받쳐 줘`];
      const flow = w ? frames[frameCounter++ % frames.length] : "큰 부딪힘 없이 흘러가는 흐름이야";
      const mo = Number(ym.slice(5, 7));
      const god = w ? withJosa(GROUP_SHORT[groupOfGod(w.branchGod)], "을") : "생활 흐름을";
      const seconds = ["새 계획은 작게 시작해 봐.", "연락을 먼저 건네 보는 게 좋아.", "정리해 둔 서류를 다시 살펴봐.", "몸을 풀어 주는 일정을 넣어 둬.", "미뤄 둔 약속을 하나 잡아 봐.", "큰 지출은 한 번 더 확인해.", "쉬는 날을 먼저 정해 두면 좋아.", "배우는 시간을 조금 늘려 봐.", "집 안을 한 번 정돈해 봐.", "중요한 말은 글로 남겨 둬.", "한 해 마무리를 천천히 시작해 봐.", "고마운 사람에게 안부를 전해 봐."];
      const second = `${god} 챙기며 ${seconds[(mo - 1) % seconds.length]}`;
      return { ym, text: `${w?.moving ? "움직임이 큰 달이야. " : ""}${seenBefore ? `앞선 달과 비슷한 결이지만 ${Number(ym.slice(5, 7))}월 몫의 일은 따로 챙겨야 해` : flow}. ${second}` };
    }),
    monthsAdvice: "큰 결정은 좋은 달에 몰아서 해.",
    summary: part(`두 해를 이어 보면 ${chart.yearRoles.review}년의 정리가 ${chart.yearRoles.main}년의 자리 잡기로 이어져.`, `${chart.yearRoles.main}년 기운이 이 흐름의 바탕이야`),
  };
}

const MOCK_ADVICE = "✅ 아씨의 한마디: 조급해하지 말고, 네 템포로 한 가지만 골라 실행해.";

/** 근거 한 개를 문단으로: 뜻은 그대로, 문장 앞에 짧은 연결어를 붙인다(MOCK 전용) */
function mockParagraph(plain: string, i: number, chapter = ""): string {
  const leads = ["", "특히 ", "여기서 눈여겨볼 건 ", "이어서 보면 "];
  const sents = plain.split(/(?<=[.!?])\s+/);
  return sents.map((x, k) => (k === 0 && /^\d{4}년/.test(x) ? (chapter && chapter !== "intro" ? x.replace("무렵", "즈음") : x) : k === 0 ? `${leads[i % leads.length]}${x}` : x)).join(" ");
}

export async function mockSectionMarkdown(chart: ChartFacts, job: SectionJob): Promise<string> {
  await sleep(mockDelayMs(`section:${job.jobId}:${chart.ilju}`));
  const parts: string[] = [];

  if (job.jobId === "threeYears") {
    const month = findLowestEnergyMonth(chart);
    const title = sectionTitle("threeYears", chart.yearRoles.main);
    parts.push(`## ${title}`, "", `**${chart.yearRoles.review}년 복기 — ${chart.yearRoles.review}년 ${month}월이 가장 기운이 낮았을 수 있어.**`, "");
    const d = mockThreeYearsData(chart);
    parts.push(d.review.text, "", d.main.text, "", "### 두 해 한눈에", "", d.summary.text);
    return parts.join("\n").trim();
  }

  const mats = materialsForJob(chart, job.jobId);
  for (const id of job.sectionIds) {
    let pastShown = false;
    let items = mats.find((m) => m.chapter === id)?.items ?? [];
    if (id === "futureLetters") items = items.slice(-1);
    // 대운 장: 비슷한 대운 문장이 줄줄이 나오면 모의 본문이 단조로워져, 지금 대운 하나만 쓴다
    if (id === "daewoon") items = items.filter((e) => !e.key.startsWith("daeun:") || Number(e.key.slice(6)) === chart.currentDaewoonIndex);
    const title = sectionTitle(id, chart.yearRoles.main);
    if (job.sectionIds.length > 1) parts.push(sectionMarker(id));
    parts.push(`## ${title}`, "");
    if (id === "answer" && chart.question) parts.push(`「${chart.question}」`, "");
    const headings = job.outline.items.filter((it) => !it.sectionId || it.sectionId === id).map((it) => it.heading);
    if (job.jobId === "intro_letter" || headings.length === 0) {
      parts.push(items.map((e, i) => mockParagraph(firstSentences(e.plain, e.kind === "pastYear" || id === "futureLetters" ? 1 : 3), i, id)).join("\n\n"), "");
    } else {
      const body = headings.filter((h) => h !== "한 줄로 보면");
      headings.forEach((h) => {
        parts.push(`### ${h}`, "");
        if (h === "한 줄로 보면") {
          parts.push(`${chart.concern} 고민에 닿는 길은 아래 근거들이 차례로 보여 줘.`, "");
          return;
        }
        const k = body.indexOf(h);
        const mine = items.filter((e, i) => {
          if (i % Math.max(1, body.length) !== k) return false;
          if (e.kind !== "pastYear") return true;
          if (pastShown) return false; // 같은 장에 과거 연도 문장이 비슷하게 겹치지 않게 하나만
          pastShown = true;
          return true;
        });
        const picked = mine.length ? mine : items.slice(0, 1);
        parts.push(picked.map((e, i) => mockParagraph(firstSentences(e.plain, e.kind === "pastYear" || id === "futureLetters" ? 1 : 3), i, id)).join("\n\n") || "이 항목은 근거가 적어 짧게 짚고 넘어가.", "");
        if (!NO_EVIDENCE_SECTION_IDS.has(id) && picked[0]?.chars) parts.push(`📜 근거: ${picked[0].chars.join("·")}가 만나는 자리야.`, "");
      });
    }
    if (!NO_ADVICE_SECTION_IDS.has(id)) parts.push(MOCK_ADVICE, "");
  }
  return parts.join("\n").trim();
}

export function isMockAi(): boolean {
  return process.env.MOCK_AI === "1" || process.env.MOCK_AI === "true";
}
