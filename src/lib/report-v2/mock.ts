/**
 * MOCK_AI=1: AI를 부르지 않고 스키마 모양의 가짜 뼈대·본문을 만든다(문장은 자리 표시용). 화면·메일·PDF 흐름 확인용.
 */
import type { ChartFacts } from "../saju/compute";
import { assemble } from "./assemble";
import { chapterSpecs, type PartId } from "./outline";
import { MONTH_LABELS, type ChapterContent, type PartA, type PartB, type PartC, type ReportContent, type Skeleton } from "./types";

/** 운영 배포(Vercel production)에서는 MOCK_AI가 켜져 있어도 가짜 리포트를 만들지 않는다(유료 리포트에 MOCK이 섞이지 않게) */
export function isMockAi(env: Record<string, string | undefined> = process.env): boolean {
  return env.MOCK_AI === "1" && env.VERCEL_ENV !== "production";
}

export function mockSkeleton(chart: ChartFacts): Skeleton {
  const main = chart.yearRoles.main;
  return {
    oneLine: `[MOCK] ${chart.ilju}일주의 한 줄`,
    keywords: ["[MOCK]단어1", "[MOCK]단어2", "[MOCK]단어3"],
    traits: ["[MOCK] 성향 1", "[MOCK] 성향 2", "[MOCK] 성향 3"],
    chapterMessages: chapterSpecs(chart).map((s) => ({ chapter: s.key, message: `[MOCK] ${s.key} 메시지`, basis: `[MOCK] ${s.key} 근거` })),
    months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, tag: MONTH_LABELS[i % 4], stars: (i % 5) + 1, tone: (["좋음", "보통", "보통", "조심"] as const)[i % 4] })),
    twoYears: [
      { year: chart.yearRoles.review, label: "[MOCK] 정리 · 다지기", stars: 3 },
      { year: main, label: "[MOCK] 일 열림 · 돈 조심", stars: 4 },
    ],
    daewoonLabels: chart.daewoon.map((_, i) => ({ index: i + 1, label: `[MOCK] ${i + 1}번 구간` })),
    fieldMonths: (["돈", "일", "연애", "건강"] as const).map((field) => ({ field, good: [5], caution: [9] })),
    answerWhen: { year: main, months: [5], note: "[MOCK] 답 요지" },
  };
}

export function mockPart(chart: ChartFacts, part: PartId): PartA | PartB | PartC {
  const main = chart.yearRoles.main;
  const chapter = (key: string, headings: string[]): ChapterContent => ({
    oneLine: `[MOCK] ${key} 장의 결론 한 문장이야.`,
    sections: (headings.length ? headings : [""]).map((h) => ({ heading: h, paragraphs: [`[MOCK] ${h || key}에 대한 풀이 문단이야. 표의 값만 써서 이 장에서만 하는 이야기를 해.`, `[MOCK] ${h || key}의 두 번째 문단이야.`] })),
    evidence: `[MOCK] ${chart.pillars.day.stem}${chart.pillars.day.branch} 일주와 월령 ${chart.pillars.month.branch}`,
    advice: `[MOCK] ${key} 장의 한마디야.`,
  });
  const out: Record<string, unknown> = {};
  for (const s of chapterSpecs(chart).filter((x) => x.part === part)) out[s.key] = chapter(s.key, s.headings);
  if (part === "A") out.answerOpening = "[MOCK] 다리 문장에 이어 질문 상황을 짚는 문장이야.";
  if (part === "B") {
    out.monthBodies = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, body: `[MOCK] ${main}년 ${i + 1}월 풀이야.` }));
    out.keyMonths = [3, 8, 11].map((month) => ({ month, keyword: `[MOCK] ${month}월 키워드`, check: "[MOCK] 확인할 일", act: "[MOCK] 해볼 것", avoid: "[MOCK] 피할 선택" }));
  }
  if (part === "C") out.futureLetter = { paragraphs: [`[MOCK] ${main}년 12월 31일의 내가 쓰는 편지야.`, "[MOCK] 두 번째 문단이야."] };
  return out as PartA | PartB | PartC;
}

export function mockReportContent(chart: ChartFacts): ReportContent {
  return assemble(mockSkeleton(chart), mockPart(chart, "A") as PartA, mockPart(chart, "B") as PartB, mockPart(chart, "C") as PartC);
}
