/**
 * 결제 직전 화면의 장 소개 문구. 장 제목은 sectionTitle()이 정한다(혼인 상태·질문 여부 반영).
 * 여기에는 "무엇을 알려 주는 장인지" 두 줄 소개만 둔다. 고객별 맛보기 문장·가림 자리·조건은 `chapter-teasers.ts`가 맡는다.
 * 해는 '올해·내년' 대신 {reviewYear}·{mainYear}로 적는다(신년이 1~6월에는 올해, 7~12월에는 내년이라 글자로 박으면 해가 바뀔 때 틀린다).
 */
import type { ReportYears } from "@/lib/years";

type ChapterGuide = { what: string; whatNoQuestion?: string };

export const CHAPTER_GUIDE: Record<string, ChapterGuide> = {
  intro: { what: "아씨가 네 사주를 처음 보고 건네는 첫마디와 핵심 한 줄이야. 위 첫마디가 그 앞부분이야." },
  myeongsik: { what: "여덟 글자가 뜻하는 타고난 성향·신살(도화·역마·화개 등)·강점·약점과 앞으로의 과제를 쉬운 말로 풀어." },
  daewoon: { what: "10년 단위 큰 흐름(대운)을 나이별로 쭉 보여 주고, 지금이 어느 구간인지 짚어." },
  threeYears: { what: "{reviewYear}년을 돌아보고 {mainYear}년의 분야별 흐름과 열두 달을 풀어서, 두 해를 한눈에 비교해." },
  money: { what: "돈이 들어오는 길, 새는 길, {mainYear}년 재물 흐름이 좋은 달과 조심할 달." },
  career: { what: "맞는 일의 결, 성취가 붙는 시기, 직업에서 조심할 점." },
  love: { what: "사람을 대하는 방식과 인연의 흐름, {mainYear}년에 마음이 움직이는 달." },
  marriage: { what: "함께 사는 삶에서 중요한 기준과 가정의 흐름, {mainYear}년 달별 표식." },
  health: { what: "컨디션이 오르내리는 결과 관리하기 좋은 시기(건강 예언이 아니라 생활 리듬 풀이야)." },
  people: { what: "귀인이 되는 사람, 부딪히기 쉬운 관계, 사람 때문에 지치지 않는 법." },
  gaewoon: { what: "운을 북돋는 색·방향·계절·습관. 오늘부터 할 수 있는 작은 것들로." },
  answer: { what: "네가 적은 질문 하나에, 해와 달을 짚어 구체적으로 답해.", whatNoQuestion: "고른 고민 분야에서 {mainYear}년에 꼭 짚어 둘 한 가지를, 해와 달을 짚어 구체적으로 알려 줘." },
  futureLetters: { what: "그해 마지막 날의 내가 지금의 나에게 보내는 편지. 한 해를 마무리한 마음으로 써." },
};

/** 결제 직전 화면 장 카드가 쓰는 보기 값(서버가 만들어 내려 준다). teaser는 가림 자리([월] 등)만 있는 문장 */
export type ChapterCardData = { id: string; what: string; teaser: string };

export function chapterWhat(id: string, hasQuestion: boolean, years: ReportYears): string | null {
  const g = CHAPTER_GUIDE[id];
  if (!g) return null;
  const text = !hasQuestion && g.whatNoQuestion ? g.whatNoQuestion : g.what;
  return text.replaceAll("{reviewYear}", String(years.review)).replaceAll("{mainYear}", String(years.main));
}

/** 결제 후 받는 것(장 말고) */
export const DELIVERABLES = [
  { key: "months", title: "열두 달 운세 표", what: "달마다 기운의 방향·별점·한 줄 조언" },
  { key: "letter", title: "미래의 나에게서 온 편지", what: "한 해의 마지막 날에서 건너오는 편지" },
  { key: "wallpaper", title: "1년 배경화면 달력", what: "폰 잠금화면에 두는 열두 달 이미지" },
  { key: "ics", title: "캘린더 일정 파일", what: "좋은 달·조심할 달을 내 캘린더에 한 번에 추가(.ics)" },
  { key: "keep", title: "30일 열람", what: "메일 링크로 30일 동안 다시 열어 볼 수 있어" },
] as const;
