/**
 * 리포트 화면의 장·소제목 구조(코드가 정한다). JSON 스키마와 화면 변환이 같은 표를 쓴다.
 * 혼인 상태·나이·질문 유무에 따라 장 제목(saju/preview.ts의 sectionTitle)과 일부 소제목이 바뀐다.
 */
import type { ChartFacts } from "../saju/compute";

type ChapterKey = "myeongsik" | "daewoon" | "threeYears" | "money" | "career" | "love" | "marriage" | "health" | "people" | "gaewoon" | "answer";

export type ChapterSpec = {
  key: ChapterKey;
  /** 고정 소제목(화면에 ### 로 나온다) */
  headings: string[];
  /** "한 줄로 보면" 소제목을 맨 앞에 둔다 */
  oneLine: boolean;
  /** 📜 근거 줄 */
  evidence: boolean;
  /** ✅ 아씨의 한마디 줄 */
  advice: boolean;
  /** 이 장이 맡는 내용(스키마 설명으로 AI에 전달) */
  guide: string;
  /** 장 전체 목표 글자 수(공백 포함, 대략) */
  chars: number;
};

export const INTRO_CHARS = 1000;
export const LETTER_CHARS = 950;

function loveHeadings(chart: ChartFacts): string[] {
  switch (chart.maritalStatus) {
    case "married":
      return ["부부 사이의 설렘", "설렘을 되찾는 방법", "서로 멀어지는 해와 달", "함께할 일", "네 명식만의 포인트"];
    case "divorced":
      return ["끌리는 사람", "새 인연을 만나는 방식", "연애할 때의 패턴", "인연이 들어오는 시기", "네 명식만의 포인트"];
    case "widowed":
      return ["끌리는 사람", "마음을 나누는 방식", "연애할 때의 패턴", "마음 기댈 곳이 생기는 시기", "네 명식만의 포인트"];
    default:
      return ["끌리는 사람", "만나는 방식", "연애할 때의 패턴", "인연이 들어오는 시기", "네 명식만의 포인트"];
  }
}

function marriageHeadings(chart: ChartFacts): string[] {
  const child = chart.age >= 50 ? "자녀·아랫세대와의 인연" : "자녀";
  const st = chart.maritalStatus;
  if (st === "married") return ["부부 관계의 모습", "갈등 주의 해", "가정 재정과 살림", child, "가족 관계", "네 명식만의 포인트"];
  if (st === "divorced" || st === "widowed")
    return ["함께할 사람의 모습", "새 동반자와 가까워질 수 있는 해", "함께하는 생활을 생각해 볼 해", "함께하는 생활의 방식", child, "가족 관계와 집·살림", "네 명식만의 포인트"];
  if (st === "unknown")
    return ["함께할 사람의 모습", "관계가 깊어지는 해", "함께하는 생활을 생각해 볼 해", "함께하는 생활의 방식", child, "가족 관계와 집·살림", "네 명식만의 포인트"];
  return ["배우자의 모습", "결혼 상대를 만나는 해", "결혼으로 이어지는 해", "결혼 후 생활", child, "가족 관계와 집·살림", "네 명식만의 포인트"];
}

export function hasQuestion(chart: Pick<ChartFacts, "question">): boolean {
  return Boolean(chart.question && chart.question.trim());
}

/** 장 순서 = 화면 순서(첫마디·편지는 별도) */
export function chapterSpecs(chart: ChartFacts): ChapterSpec[] {
  const q = hasQuestion(chart);
  return [
    { key: "myeongsik", oneLine: true, evidence: true, advice: true, chars: 4400, headings: ["너의 중심 글자", "기운의 균형", "겉과 속", "강점", "약점과 주의", "앞으로의 과제"], guide: "타고난 기질: 일간·월령·격·오행 분포·강약·용신·십신·지장간·지지 관계·신살로 이 사람의 성향을 푼다." },
    { key: "daewoon", oneLine: true, evidence: true, advice: true, chars: 2800, headings: ["평생 흐름 지도", "지금 지나는 구간", "지나온 전환점", "앞으로의 흐름", "네 명식만의 포인트"], guide: "10년 단위 대운 흐름. labels에는 대운표의 번호마다 짧은 이름(예: '기반을 다지는 구간')을 단다." },
    { key: "threeYears", oneLine: true, evidence: true, advice: true, chars: 4300, headings: ["복기 한 해", "신년 한 해", "두 해 한눈에"], guide: "복기 해를 돌아보고 신년 한 해를 푼다. months에는 신년 1~12월 모두를 달 이름·별점(1~5)·본문(2~3문장)으로 쓴다. twoYears에는 복기 해와 신년 각각의 짧은 라벨과 별점." },
    { key: "money", oneLine: true, evidence: true, advice: true, chars: 2150, headings: ["돈을 버는 방식", "돈이 되는 해와 달", "기회가 오는 모습", "돈이 새는 길", "네 명식만의 포인트"], guide: "재물운." },
    { key: "career", oneLine: true, evidence: true, advice: true, chars: 2350, headings: ["전체 흐름", "기회와 강점", "주의할 점", "움직이는 시기", "네 명식만의 포인트"], guide: "직업·성취운." },
    { key: "love", oneLine: true, evidence: true, advice: true, chars: 2400, headings: loveHeadings(chart), guide: "연애·애정운(혼인 상태에 맞춰)." },
    { key: "marriage", oneLine: true, evidence: true, advice: true, chars: 2700, headings: marriageHeadings(chart), guide: "결혼·가정운(혼인 상태와 자녀 입력에 맞춰)." },
    { key: "health", oneLine: true, evidence: true, advice: true, chars: 1950, headings: ["전체 흐름", "기회와 강점", "주의할 점", "움직이는 시기", "네 명식만의 포인트"], guide: "건강운: 컨디션과 관리 시기. 앞으로의 질병·수술·사고 예언, 병원·치료를 대신하거나 말리는 말은 쓰지 않는다." },
    { key: "people", oneLine: true, evidence: false, advice: true, chars: 1600, headings: ["사람과 인연의 흐름", "시기와 할 일"], guide: "인간관계." },
    { key: "gaewoon", oneLine: true, evidence: true, advice: true, chars: 1200, headings: ["색·방향·습관", "일상에서 지키는 법"], guide: "개운법: 표의 개운 색·방향·숫자·계절을 생활 습관으로 푼다." },
    {
      key: "answer",
      oneLine: false,
      evidence: true,
      advice: true,
      chars: 1700,
      headings: [q ? "질문에 대한 답" : "올해 짚어 줄 한 가지"],
      guide: q
        ? "고객 질문에 대한 답. opening은 질문 상황을 쉬운 말로 짚는 1~2문장. 답에는 구체적인 해와 달을 낸다."
        : "질문이 없으니 고른 고민 분야에서 신년에 짚어 줄 한 가지. opening은 고민 분야를 짚는 1~2문장.",
    },
  ];
}
