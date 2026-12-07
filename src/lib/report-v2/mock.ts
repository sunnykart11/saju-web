/**
 * MOCK_AI=1: AI를 부르지 않고 스키마 모양의 가짜 리포트를 만든다(문장은 자리 표시용). 화면·메일·PDF 흐름 확인용.
 */
import type { ChartFacts } from "../saju/compute";
import { chapterSpecs } from "./outline";
import { MONTH_LABELS, type ChapterContent, type ReportContent } from "./types";

export function isMockAi(): boolean {
  return process.env.MOCK_AI === "1";
}

export function mockReportContent(chart: ChartFacts): ReportContent {
  const main = chart.yearRoles.main;
  const chapter = (key: string, headings: string[]): ChapterContent => ({
    oneLine: `[MOCK] ${key} 장의 결론 한 문장이야.`,
    sections: Object.fromEntries(headings.map((h) => [h, [`[MOCK] ${h}에 대한 풀이 문단이야. 표의 값만 써서 이 장에서만 하는 이야기를 해.`, `[MOCK] ${h}의 두 번째 문단이야.`]])),
    evidence: `[MOCK] ${chart.pillars.day.stem}${chart.pillars.day.branch} 일주와 월령 ${chart.pillars.month.branch}`,
    advice: `[MOCK] ${key} 장의 한마디야.`,
  });
  const specs = chapterSpecs(chart);
  const by = (k: string) => specs.find((s) => s.key === k)!;
  const ch = (k: string) => chapter(k, by(k).headings);
  return {
    oneLine: `[MOCK] ${chart.ilju}일주의 한 줄`,
    keywords: ["[MOCK]단어1", "[MOCK]단어2", "[MOCK]단어3"],
    intro: { paragraphs: ["[MOCK] 첫마디 앞부분에 이어지는 문단이야.", "이제 네 사주를 하나씩 풀어 볼게."] },
    myeongsik: ch("myeongsik"),
    daewoon: { ...ch("daewoon"), labels: chart.daewoon.map((_, i) => ({ index: i + 1, label: `[MOCK] ${i + 1}번 구간` })) },
    threeYears: {
      ...ch("threeYears"),
      months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, tag: MONTH_LABELS[i % 4], stars: (i % 5) + 1, body: `[MOCK] ${main}년 ${i + 1}월 풀이야.` })),
      twoYears: [
        { year: chart.yearRoles.review, label: "[MOCK] 정리 · 다지기", stars: 3 },
        { year: main, label: "[MOCK] 일 열림 · 돈 조심", stars: 4 },
      ],
    },
    money: ch("money"),
    career: ch("career"),
    love: ch("love"),
    marriage: ch("marriage"),
    health: ch("health"),
    people: ch("people"),
    gaewoon: ch("gaewoon"),
    answer: { ...ch("answer"), opening: "[MOCK] 질문 상황을 짚는 문장이야." },
    futureLetter: { paragraphs: [`[MOCK] ${main}년 12월 31일의 내가 쓰는 편지야.`, "[MOCK] 두 번째 문단이야."] },
  };
}
