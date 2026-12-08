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
        ? "고객 질문에 대한 답. 첫 문단 첫 문장에서 결론(아씨가 무게를 두는 쪽)부터 말한다. 그다음 명리 근거 → 지금 할 구체 행동 → 결정 기준(무엇이 확인되면 어느 쪽으로 갈지) 순서로 쓴다. 고르는 질문(남을지·떠날지, 할지·말지)이면 '지금대로 간다면'(장점·바꿀 것·언제까지 확인할 조건)과 '움직인다면'(준비·먼저 확인할 것·실행을 검토할 시기)을 견준 뒤 아씨가 어느 쪽에 무게를 두는지 분명히 말한다. 뼈대의 답 해·달을 내고 그때 할 일을 쓴다. 투자·대출·사직·큰 계약처럼 큰 결정은 운만으로 정하지 않고, 확인할 핵심 조건과 다음 행동을 분명히 준다."
        : "고른 고민 분야에서 신년에 짚어 줄 한 가지. 첫 문장에서 결론부터 말하고 명리 근거 → 지금 할 구체 행동 → 판단 기준 순서로 쓴다. 뼈대의 답 해·달을 내고 그때 할 일을 쓴다. opening은 고민 분야를 바로 짚는 1~2문장. 질문이 없었다는 말은 하지 않는다.",
    },
    { key: "myeongsik", part: "A", oneLine: true, evidence: true, advice: true, chars: 3880, headings: ["너의 중심 글자", "기운의 균형", "겉과 속", "강점", "약점과 주의", "앞으로의 과제"], guide: "타고난 기질의 원인과 속마음: 일간·월령·격·오행 분포·강약·용신·십신·지장간·지지 관계·신살로 이 사람이 왜 그렇게 행동하는지 설명한다. '겉과 속'은 남들이 보는 모습 → 실제 속마음 → 왜 다른지(명식 근거) → 그 차이가 일상·관계에서 만드는 오해 순서로 장면을 들어 쓴다. 강점만 칭찬하지 말고, 본인이 인정하기 싫을 약점까지 직설로 짚고 그 대가를 장면 하나로 보여 준다(예: 약속 시간·돈 계산·말다툼할 때). 용신의 뜻은 이 장에서만 설명한다." },
    { key: "daewoon", part: "A", oneLine: true, evidence: true, advice: true, chars: 2450, headings: ["평생 흐름 지도", "지금 지나는 구간", "지나온 전환점", "앞으로의 흐름", "네 명식만의 포인트"], guide: "10년 단위 대운 흐름(대운 이름은 뼈대를 따른다). 구간마다 '이 10년은 ~하는 때야'처럼 결론부터 쓴다. 지나온 구간은 그 나이대 생활 장면(학업·일·가족·이사 등, 입력 상태에 맞게)으로 흐름을 단정해 말하되 실제로 있었던 일은 만들지 않고 '그때를 떠올려 봐'처럼 묻는다. 지금 구간과 앞으로의 구간은 그 10년에 준비할 일과 해야 할 선택을 분명히 시킨다." },
    { key: "threeYears", part: "B", oneLine: true, evidence: true, advice: true, chars: 3750, headings: ["복기 한 해", "신년 한 해", "두 해 한눈에"], guide: "복기 해를 돌아보고 신년 한 해를 푼다. 복기 한 해는 표에서 근거가 뚜렷한 달 2~3개(잘 안 풀린 달과 잘 풀린 달)를 골라 그 달 기운이 일·관계·돈에서 어떤 압박이나 기회로 드러나는지 날카롭게 쓰고, 실제 일은 '그때 무슨 일이 있었는지 떠올려 봐'처럼 묻는다(병·사고·이별·해고를 있었던 일로 쓰지 않는다). 신년 한 해는 결론부터: 어느 달에 움직이고 어느 달에 지킬지 분명히 가른다. 열두 달 본문은 monthBodies에 달마다 2~3문장이고, 첫 문장은 그달의 결론 한마디(예: 이 달은 움직여 / 사람보다 계약을 먼저 확인해 / 새는 돈부터 막아)다. 달마다 다른 행동을 준다(달 이름·별점은 뼈대). 핵심 달은 keyMonths에 따로 정리하고 본문에서 되풀이하지 않는다." },
    { key: "money", part: "B", oneLine: true, evidence: true, advice: true, chars: 1880, headings: ["돈을 버는 방식", "돈이 되는 해와 달", "기회가 오는 모습", "돈이 새는 길", "네 명식만의 포인트"], guide: "재물운: 돈을 벌고 쓰는 습관을 단정해서 말하고 따라 할 행동을 시킨다(예: 고정비부터 확인해, 새 계약은 손에 남는 금액을 계산해, 말로만 한 약속에 돈을 걸지 마). 맞는 투자 방식(꾸준히 쌓기, 나눠 담기, 오래 묶어 두기, 일·기술에 투자하기 등)과 안 맞는 방식(짧은 단타, 빌려서 하는 투자 등)을 명식 근거와 함께 쓴다. 특정 종목·코인·상품 이름, 수익률·가격 예측, 대출·투자를 하라는 지시는 쓰지 않는다." },
    { key: "career", part: "B", oneLine: true, evidence: true, advice: true, chars: 2060, headings: ["전체 흐름", "기회와 강점", "주의할 점", "움직이는 시기", "네 명식만의 포인트"], guide: "직업·성취운: 일하는 방식과 진로 판단. 명식(오행·십신·격)에 맞는 직종·일하는 방식을 6~8개 든다(분야 이름 + 왜 맞는지 한마디). 일에서 되풀이되는 문제를 직설로 짚고 지금 할 일을 구체적으로 시킨다(예: 지금까지 한 일을 네 이름이 붙은 결과물로 정리해). 직업 상태에 맞춘다: 직장인은 지금 자리에서 살리는 법과 조직·독립의 득실, 구직·이직은 노릴 분야와 준비, 프리랜서·사업은 일감·거래처·단가 관리, 쉬는 중·은퇴·살림·학생은 부업·배움·봉사·취미 쪽. 사직은 운만 보고 시키지 않는다." },
    ...(married
      ? []
      : [{ key: "love" as const, part: "C" as const, oneLine: true, evidence: true, advice: true, chars: 2100, headings: loveHeadings(chart), guide: "연애·애정운(혼인 상태·연애 상태에 맞춰): 호감과 가까워지는 방식. 끌리는 사람을 눈에 그려지게 쓴다(인상·분위기, 말투, 성격, 나를 대하는 방식). 마음을 주지 말아야 할 유형은 한 문장으로 단호하게. 이 사람이 연애에서 되풀이하는 패턴, 관계가 틀어지는 대표 장면, 고쳐야 할 습관을 직설로 쓰고 올해 인연을 대하는 태도를 시킨다(예: 호감이 생기면 상대가 알아채길 기다리지 말고 말해). 연애를 원하지 않거나 쉬는 중이면 새 만남을 재촉하지 않는다. 성별은 단정하지 않는다(그 사람·상대)." }]),
    married
      ? { key: "marriage", part: "C", oneLine: true, evidence: true, advice: true, chars: 2680, headings: marriageHeadings(chart), guide: "부부·가정운(기혼): 부부 사이와 가정을 한 장에서 푼다(자녀 입력에 맞춰). 배우자와 부딪히는 생활 장면 하나와 그 원인이 되는 이 사람의 습관을 직설로, 사이가 좋아지는 장면과 할 일을 분명히 쓴다. 새 인연을 만나라는 조언은 쓰지 않는다. 배우자 성별은 단정하지 않는다." }
      : { key: "marriage", part: "C", oneLine: true, evidence: true, advice: true, chars: 2360, headings: marriageHeadings(chart), guide: "결혼·가정운(혼인 상태와 자녀 입력에 맞춰): 동반자와 가족생활. 어떤 동반자와 생활이 맞는지, 함께 살 때 부딪힐 이 사람의 습관, 가족 관계에서 할 일을 분명히 쓴다. 이혼·사별이면 지난 혼인을 캐묻거나 탓하지 않는다." },
    { key: "health", part: "C", oneLine: true, evidence: true, advice: true, chars: 1710, headings: ["전체 흐름", "기회와 강점", "주의할 점", "움직이는 시기", "네 명식만의 포인트"], guide: "건강운: 전통 명리의 오행 상징으로 컨디션 흐름과 관리 시기를 말하고, 생활 관리는 분명히 시킨다(예: 밤 12시 전에 누워, 끼니를 거르지 마). 몸은 잠·피로·열·소화 같은 컨디션으로 쓰고 병명·장기 이름은 쓰지 않는다. 신약·오행 부족을 체력 부족이나 병으로 잇지 않는다. 앞으로의 질병·수술·사고 예언, 병원·치료를 대신하거나 말리는 말은 쓰지 않는다. 컨디션이 무너지는 생활 장면과 회복되는 습관을 장면으로 쓴다." },
    { key: "people", part: "C", oneLine: true, evidence: false, advice: true, chars: 1400, headings: ["사람과 인연의 흐름", "시기와 할 일"], guide: "인간관계(친구·동료·사회): 잘 맞는 사람과 거리를 둘 사람을 행동 장면으로 단호하게 쓰고, 이 사람이 관계를 망치는 순간(예: 아무 말 없이 마음을 닫을 때)을 직설로 짚은 뒤 할 일을 시킨다. 연애·가족 이야기는 쓰지 않는다." },
    { key: "gaewoon", part: "C", oneLine: true, evidence: true, advice: true, chars: 1050, headings: ["색·방향·습관", "일상에서 지키는 법"], guide: "개운법: 표의 개운 색·방향·숫자·계절은 전통 명리의 상징이다. 상징의 뜻과 실천 루틴을 나눠 쓰고, 하루 일과 속 루틴(아침·출근길·잠들기 전)으로 따라 할 수 있게 쓴다. 효과를 장담하지 않는다. 숫자를 비밀번호·계좌·통장 번호에 넣으라는 말은 쓰지 않는다." },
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
