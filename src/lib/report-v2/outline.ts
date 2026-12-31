/**
 * 리포트 순서표와 장·소제목 구조(코드가 정한다). 리포트 화면·결제 전 구성 보기·PDF·메일·JSON 스키마가 모두 이 표를 쓴다.
 * 혼인 상태·나이·질문 유무에 따라 장 제목과 일부 소제목이 바뀐다.
 * 생성은 뼈대 1회 + 본문 3개(A·B·C) 동시 호출이고, 장마다 어느 본문 호출이 맡는지(part)도 여기서 정한다.
 */
import type { ChartFacts } from "../saju/compute";

/** 화면 순서: 첫마디 → 답변 장 → 명식풀이 → 대운 → 복기·신년 → 재물 → 직업 → 연애 → 결혼 → 건강 → 인간관계 → 개운 → 편지 */
export const SECTION_ORDER = [
  "intro",
  "answer",
  "myeongsik",
  "daewoon",
  "threeYears",
  "money",
  "career",
  "love",
  "marriage",
  "health",
  "people",
  "gaewoon",
  "futureLetters",
] as const;

const SECTION_TITLES: Record<string, string> = {
  intro: "혜안아씨의 첫마디",
  answer: "아씨에게 물은 한 가지",
  myeongsik: "사주명식풀이",
  daewoon: "평생 대운 흐름",
  threeYears: "복기·신년운",
  money: "재물운",
  career: "직업·성취운",
  love: "연애운",
  marriage: "결혼·가정운",
  health: "건강운",
  people: "인간관계",
  gaewoon: "개운법",
  futureLetters: "{main}년 12월 31일의 나에게서 온 편지",
};

/** 이 사람의 화면 순서: 기혼이면 연애 장이 결혼 장("부부·가정운")에 합쳐져 빠진다 */
export function sectionOrderOf(chart: Pick<ChartFacts, "maritalStatus">): string[] {
  return SECTION_ORDER.filter((id) => !(id === "love" && chart.maritalStatus === "married"));
}

/** 기혼이면 바뀌는 장 제목 */
const SECTION_TITLES_MARRIED: Record<string, string> = { love: "부부 애정운", marriage: "부부·가정운" };

/** 이혼·사별은 새 동반자 관점, 선택 안 함은 어느 상태도 가정하지 않는 중립 제목. 미혼은 기본 제목 */
const SECTION_TITLES_BY_STATUS: Record<string, Record<string, string>> = {
  divorced: { love: "새 인연운", marriage: "새 동반자·가정운" },
  widowed: { love: "마음 기댈 인연운", marriage: "함께하는 삶·가정운" },
  unknown: { love: "관계·애정운", marriage: "동반자·가정운" },
};

/** 질문이 없을 때의 답변 장 제목(질문을 한 적이 없으니 "물은"이라 하지 않는다) */
const ANSWER_TITLE_NO_QUESTION = "아씨가 짚어 주는 {main}년의 한 가지";

/** marital: boolean(기혼 여부) 또는 혼인 상태 문자열 */
export function sectionTitle(id: string, mainYear: number, marital: boolean | string = false, noQuestion = false): string {
  if (id === "answer" && noQuestion) return ANSWER_TITLE_NO_QUESTION.replaceAll("{main}", String(mainYear));
  const status = marital === true ? "married" : marital === false ? "single" : marital;
  const raw = (status === "married" ? SECTION_TITLES_MARRIED[id] : SECTION_TITLES_BY_STATUS[status]?.[id]) ?? SECTION_TITLES[id] ?? id;
  return raw.replaceAll("{main}", String(mainYear));
}

export type ChapterKey = "answer" | "myeongsik" | "daewoon" | "threeYears" | "money" | "career" | "love" | "marriage" | "health" | "people" | "gaewoon";

/** 본문 호출 셋. 편지(futureLetter)는 C가 쓴다 */
export type PartId = "A" | "B" | "C";

export type ChapterSpec = {
  key: ChapterKey;
  part: PartId;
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

/** 편지 목표 글자 수 */
export const LETTER_CHARS = 840;

/** 연애 장에서 "관계를 망치는 습관"을 짚는 혼인 상태(미혼·이혼·사별) */
const LOVE_HABIT_STATUSES = new Set<string>(["single", "divorced", "widowed"]);

function loveHeadings(chart: ChartFacts): string[] {
  switch (chart.maritalStatus) {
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
  // 기혼은 연애·결혼 장을 "부부·가정운" 한 장으로 합친다
  if (st === "married") return ["부부 사이의 온도", "서로 멀어지는 달과 가까워지는 달", "가정 재정과 살림", child, "가족 관계", "네 명식만의 포인트"];
  if (st === "divorced" || st === "widowed")
    return ["함께할 사람의 모습", "새 동반자와 가까워질 수 있는 해", "함께하는 생활을 생각해 볼 해", "함께하는 생활의 방식", child, "가족 관계와 집·살림", "네 명식만의 포인트"];
  if (st === "unknown")
    return ["함께할 사람의 모습", "관계가 깊어지는 해", "함께하는 생활을 생각해 볼 해", "함께하는 생활의 방식", child, "가족 관계와 집·살림", "네 명식만의 포인트"];
  return ["배우자의 모습", "결혼 상대를 만나는 해", "결혼으로 이어지는 해", "결혼 후 생활", child, "가족 관계와 집·살림", "네 명식만의 포인트"];
}

export function hasQuestion(chart: Pick<ChartFacts, "question">): boolean {
  return Boolean(chart.question && chart.question.trim());
}

/** 장 구조(화면 순서). 첫마디는 코드가 붙이는 글(문장 은행 + 다리)이라 AI 장이 아니고, 편지는 C가 따로 쓴다 */
export function chapterSpecs(chart: ChartFacts): ChapterSpec[] {
  const q = hasQuestion(chart);
  const married = chart.maritalStatus === "married";
  // 장마다 맡는 생활 장면 종류를 다르게 정한다(장끼리 같은 장면이 되풀이되지 않게). 분량은 2026-12-08에 약 25% 늘림
  return [
    {
      key: "answer",
      part: "A",
      oneLine: false,
      evidence: true,
      advice: true,
      chars: 1500,
      // 질문이 없으면 장 제목("…짚어 주는 한 가지")과 겹치는 소제목을 두지 않는다
      headings: q ? ["질문에 대한 답"] : [],
      guide: q
        ? "첫머리(answerOpening) 한 문장에서 질문 상황을 짚으며 결론(무엇을 하면 되는지)을 말하고, 본문 첫 문장에서 그때(해·달)를 말한다. 그다음 명식 근거 → 할 일 → 판단 기준 순서로 쓴다. 고객 질문에 대한 답. 결제 전 화면에 보인 사실(고민 달 목록)이 있으면 그 달이 실제 몇 월인지 밝혀서 쓴다. 답에는 정해진 답 해·달을 내고, 그 해·달마다 그때 실제로 벌어질 만한 장면 하나를 쓴다(예: 누가 먼저 연락을 해 오는 달, 회의에서 네 의견이 채택되는 달)."
        : "첫머리(answerOpening) 한 문장에서 고민 분야를 짚으며 결론(무엇을 하면 되는지)을 말하고, 본문 첫 문장에서 그때(해·달)를 말한다. 그다음 명식 근거 → 할 일 → 판단 기준 순서로 쓴다. 고른 고민 분야에서 신년에 짚어 줄 한 가지. 정해진 답 해·달을 내고, 그 해·달마다 그때 실제로 벌어질 만한 장면 하나를 쓴다(예: 누가 먼저 연락을 해 오는 달, 회의에서 네 의견이 채택되는 달). 질문이 없었다는 말은 하지 않는다.",
    },
    { key: "myeongsik", part: "A", oneLine: true, evidence: true, advice: true, chars: 4430, headings: ["너의 중심 글자", "기운의 균형", "겉과 속", "타고난 신살", "강점", "약점과 주의", "앞으로의 과제"], guide: `타고난 기질: 일간·월령·격·오행 분포·강약·용신·십신·지장간·지지 관계·신살로 이 사람의 성향을 푼다. 강점·약점마다 일상 장면 하나를 쓴다(예: 약속 시간·돈 계산·말다툼할 때 이 사람이 보이는 행동). 겉과 속은 남들이 보는 모습 → 실제 속마음 → 그 차이 때문에 생기는 오해 장면 순서로 쓴다. 타고난 신살은 [신살] 목록의 신살마다 어느 자리의 어떤 글자가 무슨 신살인지 밝히고(예: 일지의 卯가 도화), 그 기운이 일상에서 드러나는 장면 하나로 푼다(도화의 예: 어딜 가든 사람들 사이에서 돋보이고, 조용한 가게에 들어가면 갑자기 손님이 몰리는 일을 자주 겪어). 예시 장면은 그대로 쓰지 않고 이 사람의 성향에 맞게 새로 만든다. 도화·역마·화개가 [신살] 목록에 하나도 없으면 없다고 한 문장 쓰고, 대운·세운 표의 '신살 글자'에서 그중 하나가 가장 먼저 들어오는 시기를 연도로 말한다(예: ${chart.yearRoles.main}년 6월. 올해·내년이라고 쓰지 않는다). 본문에 목록·표라는 말은 쓰지 않는다.` },
    { key: "daewoon", part: "A", oneLine: true, evidence: true, advice: true, chars: 2450, headings: ["평생 흐름 지도", "지금 지나는 구간", "지나온 전환점", "앞으로의 흐름", "네 명식만의 포인트"], guide: "10년 단위 대운 흐름(대운 이름은 뼈대를 따른다). 지나온 구간과 지금 구간을 그 나이대의 생활 장면(학업·일·가족·이사 등, 입력 상태에 맞게)으로 쓴다. 지나온 구간은 '~했을 수 있어' 조건형으로 쓴다." },
    { key: "threeYears", part: "B", oneLine: true, evidence: true, advice: true, chars: 3750, headings: ["복기 한 해", "신년 한 해", "두 해 한눈에"], guide: "복기 해를 돌아보고 신년 한 해를 푼다. 복기 한 해에서는 명식 근거가 뚜렷한 달 2~3개를 짚고 그 달에 있었을 법한 일을 쉬운 장면으로 쓴다(예: 이 달에 유독 직장이나 오래 알고 지내던 지인과의 갈등으로 스트레스를 받았을 수 있어). 잘 풀린 달도 하나 짚는다. 과거 장면은 '~했을 수 있어' 조건형으로 쓰고, 몸·건강 사건이나 사고·상실·이별은 단정하지 않는다. 신년은 좋은 달·조심할 달마다 그 달에 할 법한 구체 행동이나 장면 하나를 쓴다. 열두 달 본문은 monthBodies에 달마다 2~3문장(달 이름·별점은 이미 정해져 있다). 신년 monthBodies는 결제일과 무관하게 12개 모두 현재시제(~한 달이야·~해)로 쓰고, 그 달의 결론 한마디(움직여·지켜·정리해 등, 달마다 다르게)로 시작한다." },
    { key: "money", part: "B", oneLine: true, evidence: true, advice: true, chars: 1880, headings: ["돈을 버는 방식", "돈이 되는 해와 달", "기회가 오는 모습", "돈이 새는 길", "네 명식만의 포인트"], guide: "재물운. 돈을 대하는 성향과 맞는 투자 방식(꾸준히 쌓기, 나눠 담기, 오래 묶어 두기, 일·기술에 투자하기 등)과 안 맞는 방식(짧은 단타, 빌려서 하는 투자 등)을 명식 근거와 함께 쓴다. 특정 종목·코인·상품 이름, 수익률·가격 예측은 쓰지 않는다. 할 일은 바로 따라 할 수 있는 행동으로 쓴다(예: 고정비부터 확인해 / 경험을 결과물 하나로 정리해)." },
    { key: "career", part: "B", oneLine: true, evidence: true, advice: true, chars: 2060, headings: ["전체 흐름", "기회와 강점", "주의할 점", "움직이는 시기", "네 명식만의 포인트"], guide: "직업·성취운. 명식(오행·십신·격)에 맞는 직종·일하는 방식을 폭넓게 6~8개 든다(분야 이름 + 왜 맞는지 한마디). 직업 상태에 맞춘다: 직장인은 지금 자리에서 살리는 법, 구직·이직은 노릴 분야, 쉬는 중·은퇴·살림은 부업·배움·봉사·취미 쪽. 할 일은 바로 따라 할 수 있는 행동으로 쓴다(예: 고정비부터 확인해 / 경험을 결과물 하나로 정리해)." },
    ...(married
      ? []
      : [{ key: "love" as const, part: "C" as const, oneLine: true, evidence: true, advice: true, chars: 2100, headings: loveHeadings(chart), guide: `연애·애정운(혼인 상태·연애 상태에 맞춰). 어울리는 사람을 눈에 그려지게 쓴다: 인상·분위기, 말투, 성격, 나를 대하는 방식 순서로 한 문단(예: 외모는 조금 차가운 인상에 과묵한 성격이지만 조용히 자기 사람을 잘 챙기는 사람이 너와 어울려). 피하면 좋은 유형도 한 문장. 상대는 '그 사람·상대'로 부르고 상대의 성별은 말하지 않는다.${LOVE_HABIT_STATUSES.has(chart.maritalStatus ?? "unknown") ? " 네가 관계를 망치는 습관 하나를 직설적으로 짚는다." : ""}` }]),
    married
      ? { key: "marriage", part: "C", oneLine: true, evidence: true, advice: true, chars: 2680, headings: marriageHeadings(chart), guide: "부부·가정운(기혼): 부부 사이와 가정을 한 장에서 푼다(자녀 입력에 맞춰). 배우자와 부딪히는 생활 장면 하나, 사이가 좋아지는 장면 하나를 쓴다. 배우자는 '배우자'로 부르고 성별은 말하지 않는다." }
      : { key: "marriage", part: "C", oneLine: true, evidence: true, advice: true, chars: 2360, headings: marriageHeadings(chart), guide: "결혼·가정운(혼인 상태와 자녀 입력에 맞춰). 결혼·배우자 시기는 [기본 정보]의 '결혼·인연 시기를 볼 나이' 구간에 걸친 대운 안에서만 고른다. 세운 표에 없는 해는 연도를 쓰지 말고 대운의 나이 구간(예: 20대 후반)으로 말한다." },
    { key: "health", part: "C", oneLine: true, evidence: true, advice: true, chars: 1710, headings: ["전체 흐름", "기회와 강점", "주의할 점", "움직이는 시기", "네 명식만의 포인트"], guide: "건강운: 몸은 잠·피로·열·소화 같은 컨디션과 관리 시기로 쓰고, 병명·장기 이름은 쓰지 않는다. 앞으로의 질병·수술·사고 예언, 병원·치료를 대신하거나 말리는 말은 쓰지 않는다. 컨디션이 무너지는 생활 장면(늦은 잠, 끼니 거르기 등)과 회복되는 습관을 장면으로 쓴다." },
    { key: "people", part: "C", oneLine: true, evidence: false, advice: true, chars: 1400, headings: ["사람과 인연의 흐름", "시기와 할 일"], guide: "인간관계. 잘 맞는 사람 유형과 거리를 둘 사람 유형을 행동 장면으로 쓴다." },
    { key: "gaewoon", part: "C", oneLine: true, evidence: true, advice: true, chars: 1050, headings: ["색·방향·습관", "일상에서 지키는 법"], guide: "개운법: 표의 개운 색·방향·숫자·계절을 생활 습관으로 푼다. 하루 일과 속에서 하는 장면(아침·출근길·잠들기 전)으로 쓴다. 숫자는 알람 시각·걷는 횟수처럼 생활 루틴에만 쓴다." },
  ];
}

/** 본문 호출별로 맡는 장 이름(부분 지시문의 "다른 부분이 맡는 장" 줄에 쓴다) */
export function partChapters(chart: ChartFacts, part: PartId): string[] {
  const main = chart.yearRoles.main;
  const names = chapterSpecs(chart)
    .filter((s) => s.part === part)
    .map((s) => sectionTitle(s.key, main, chart.maritalStatus, !hasQuestion(chart)));
  return part === "C" ? [...names, sectionTitle("futureLetters", main)] : names;
}
