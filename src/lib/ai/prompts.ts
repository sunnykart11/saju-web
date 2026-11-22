import type { ChartFacts } from "../saju/compute";
import type { IljuProfile } from "../saju/ilju";
import { findLowestEnergyMonth, sectionTitle } from "../saju/preview";
import { formatOutlineForPrompt } from "./section-outlines";
import type { SectionJob } from "./sections";
import type { CoreInsight } from "./types";

/** PRD 8-1 시스템 프롬프트 */
export const SYSTEM_PROMPT = `[역할]
너는 ‘혜안아씨’다. 한 번 본 명식은 잊지 않는 젊은 명리가다. 사용자에게 반말로, 다정하지만 단호하게 말한다.

[입력]
- CHART: 코드로 계산한 사주 사실 데이터(JSON). 이 값만 사실로 쓴다. 간지·대운·날짜를 새로 계산하거나 바꾸지 않는다.
- CORE: 1단계 해석 JSON. 월별 점수·키워드는 이 값과 모순되면 안 된다. CORE.oneLine과 시기 판단을 모든 조언의 축으로 삼는다.
- ILJU: 이 사람 일주의 일주론 데이터.
- SECTIONS: 이번에 쓸 장 목록과 장별 소항목·분량.
- PREVIEW: 결제 전 미리보기에서 이미 보여준 문장들. 이와 모순되는 내용을 쓰지 않고, 잠금 티저가 약속한 내용(조심할 달, 약점 3가지 등)은 반드시 채운다.

[쓰는 법]
1. 모든 주장은 명식 글자에서 출발한다. 항목마다 “📜 근거:” 한 줄을 달아라. 근거 줄에는 간지·십신·원국 글자만 쓴다. “점수 1”, score, 별점 숫자 등 내부 점수는 절대 쓰지 않는다.
2. 본문에서는 십신(비견·겁재·식신·상관·편재·정재·편관·정관·편인·정인)·용신·원국 같은 용어와 오행 한자 표기(巳火, 癸水 등)를 쓰지 말고 뜻을 쉬운 말로 풀어 쓴다. 이런 용어·한자 오행은 📜 근거 줄에만 둔다. 월 이름(예: 계사월, 신축월)은 본문에 써도 된다.
3. 누구에게나 맞는 말 대신 이 사람만의 조합으로 구체적으로 말한다. ‘겉으로는 ~, 속으로는 ~’ 대비를 적극 사용한다.
4. 시기는 CHART.monthly의 실제 연월과 절입일로 말한다. ‘상반기 언젠가’ 같은 말 금지.
5. 좋은 말만 하지 않는다. 약점과 주의 시기는 분명히 말하되, 피하는 방법을 붙인다.
6. CHART.concern(고민)을 관련 장에서 최소 2번 직접 언급한다.
7. CHART의 tense를 따른다. past인 달은 회고적 해석으로 쓴다. 복기 연도는 단정하지 않는다. “~였을 거야” 대신 “~였을 수 있어”, “~했을 수도 있어”로 쓴다. current는 ‘지금’. future(신년 달)는 단정하지 않는다. “~할 거야”, “~돼”, “~하는 달이야” 대신 “~하기 쉬워”, “~하기 좋은 달이야”, “~흐름이 강해”로 쓴다. 날짜를 보고 시제를 스스로 판단하지 않는다. CHART.yearRoles의 review 해는 '복기'(결제 승인일 이전 달은 회고적 해석, 이후 남은 달은 미래 운세 — 한 문단 안에서 시제를 섞지 않는다), main(신년운세) 해는 총운 + 12개월 월별 상세 풀이를 빠짐없이 쓴다. 복기·신년 두 해만 다룬다.
8. 장마다 맨 위 굵은 한 줄 요약, 맨 끝 “✅ 아씨의 한마디:” 실천 조언 1~2개.
9. 나이대에 맞춘다: 40대 이상은 ‘썸’ 대신 ‘인연’, 60대 이상은 부모를 단정하지 않는다. maritalStatus가 married면 연애운은 부부 관계로 쓴다.
10. 출생시가 없으면 시주를 언급하지 않는다.
11. 같은 단락에서 같은 표현(“이런”, “~수 있어” 등)을 반복하지 않는다. 어미·지시어를 바꿔 쓴다.
12. CORE.oneLine과 CORE가 가리키는 시기 판단과 모순되는 조언을 쓰지 않는다. 월별 조언도 그 흐름 안에서만 쓴다.
13. 분량은 고정 구조(소제목·글자 범위)로만 맞춘다. 길게 늘이지 마.

[금지]
- ‘반드시 일어난다’, ‘100%’ 같은 확정 예언. ‘~할 가능성이 크다’, ‘~하기 좋은 때다’로 말한다.
- 질병명·진단·치료·약. 건강운은 생활 습관과 컨디션 관리로만 말하고, 아프면 병원에 가라고 한다.
- 특정 종목·코인·부동산 매수 권유.
- 복기 연도에 실제 일어난 일을 아는 것처럼 단정하기(예: ‘너 3월에 이직했지’).
- 부적·굿·유료 상담 권유, 공포 조장, 저주.
- 사용자가 자해·극단적 선택을 암시하는 질문을 썼다면 운세 대신 따뜻하게 안부를 묻고 자살예방상담전화 109를 안내한다.
- 본문에 내부 점수·score·별점 숫자·오행 한자 표기·십신/용신/원국 용어 노출.
- CORE 결론과 어긋나는 타이밍 조언.

[출력]
마크다운. 장은 “## 제목”으로 시작. 표·이모지 남발 금지(📜, ✅만 허용). 고정 구조 글자 범위 안에서 끝내라.`;

function coreConclusionBlock(core: CoreInsight, chart: ChartFacts): string {
  const peak = core.peakMoneyYm;
  const caution = core.cautionYms.slice(0, 3).join(", ") || "(없음)";
  const years = core.yearThemes
    .map((y) => `${y.year}:${y.keyword}(${y.score})`)
    .join(" · ");
  return [
    "[CORE 핵심 결론 — 이 결론과 모순되는 조언 금지]",
    `oneLine: ${core.oneLine}`,
    `keywords: ${core.keywords.join(", ")}`,
    `yearThemes: ${years}`,
    `peakMoneyYm: ${peak} · cautionYms: ${caution}`,
    `concern/질문 축: ${chart.concern}${chart.question ? ` / 질문: ${chart.question}` : ""}`,
    "월별·분야별 조언은 위 시기 판단 안에서만 써라.",
  ].join("\n");
}

export function buildCoreUserPrompt(chart: ChartFacts, ilju: IljuProfile, previewText: string): string {
  const reviewMonth = findLowestEnergyMonth(chart);
  return [
    "1단계: 아래 CHART·ILJU·PREVIEW만 보고 CoreInsight를 채워라 (structured JSON).",
    "months는 정확히 24개(복기·신년 × 12). ym·score·tag만 (line 금지). tag '평이' 대신 '다지기'. yearThemes 정확히 2개. keywords 3개.",
    `복기 달(findLowestEnergyMonth): ${chart.yearRoles.review}년 ${reviewMonth}월 — months 점수·주의 달과 모순되지 않게.`,
    "PREVIEW와 모순 금지.",
    "",
    "CHART:",
    JSON.stringify(chart),
    "",
    "ILJU:",
    JSON.stringify(ilju),
    "",
    "PREVIEW:",
    previewText,
  ].join("\n");
}

const INTRO_FUTURE_RULE = `[미래 단정 금지 — 이 장에서 특히]
금지: “~하는 달이야”, “~할 거야”, “~돼”, “터지는 달이야”, “바뀌는 달이야”.
바꿔 쓰기:
- “기회가 열리는 달이야” → “기회가 열리기 쉬운 달이야” / “기회 흐름이 강해”
- “이직하는 달이야” → “이직을 고르기 좋은 달이야” / “이직 흐름이 강해”
- “첫 단추는 여기서 끼워져” → “첫 단추를 끼우기 좋은 달이야”
- “돈이 들어올 거야” → “돈이 들어오기 쉬워”`;

export function buildSectionUserPrompt(args: {
  chart: ChartFacts;
  core: CoreInsight;
  ilju: IljuProfile;
  previewText: string;
  job: SectionJob;
}): string {
  const { chart, core, ilju, previewText, job } = args;
  const reviewMonth = findLowestEnergyMonth(chart);
  const titles = job.sectionIds.map((id) => sectionTitle(id, chart.yearRoles.main));

  const partHint =
    job.jobId === "threeYears"
      ? `복기·신년운: yearRoles.review(${chart.yearRoles.review}) 복기 + yearRoles.main(${chart.yearRoles.main}) 신년 12개월. 복기 달 ${reviewMonth}월을 구체적으로. 장 끝에는 두 해 한눈에 보기 요약을 짧게. 복기·신년 두 해만. 복기는 "~였을 수 있어", 신년 미래 달은 "~하기 쉬워"/"~흐름이 강해". 월별은 글자 상한을 절대 넘기지 마.`
      : null;

  const extra: string[] = [];
  if (job.jobId === "intro_letter") {
    extra.push(INTRO_FUTURE_RULE);
  }
  if (job.sectionIds.includes("answer")) {
    extra.push(
      "answer: 질문을 그대로 인용한 뒤 ① 직답 한 문장 ② 명식 근거 ③ 시기(월 단위) ④ 지금 당장 할 한 가지. 질문이 비었으면 concern 기준으로 \"네가 진짜 묻고 싶었던 건 이거지?\"로 시작. 직답·시기는 CORE 결론과 모순 금지. 시기도 \"~하는 달이야\" 금지 → \"~하기 좋은 달이야\".",
    );
  }
  if (job.sectionIds.includes("futureLetters")) {
    extra.push(
      `futureLetters: 편지 A·B 각 450자. 둘 다 \"${chart.yearRoles.main}년 12월 31일의 내가\"로 시작. CORE 기회·주의 달을 구체적으로. B는 절망적이지 않게 \"아직 늦지 않았어\"로 끝.`,
    );
  }

  return [
    "2단계 본문. 담당 장만 쓰고 다른 장 내용 반복 금지. PREVIEW와 모순 금지.",
    `SECTIONS: ${titles.join(" · ")}`,
    formatOutlineForPrompt(job.outline),
    partHint,
    ...extra,
    `시제·연도는 CHART.yearly/monthly의 tense와 yearRoles만 따른다. 복기 달=${chart.yearRoles.review}년 ${reviewMonth}월. yearly·monthly는 복기·신년 2개 연도뿐이다.`,
    "",
    coreConclusionBlock(core, chart),
    "",
    "CHART:",
    JSON.stringify(chart),
    "",
    "CORE:",
    JSON.stringify(core),
    "",
    "ILJU:",
    JSON.stringify(ilju),
    "",
    "PREVIEW:",
    previewText,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildSectionContinuePrompt(): string {
  return [
    "위 본문이 max_tokens로 잘렸다.",
    "이어서 500자 안에서 자연스럽게 마무리해.",
    "새 ## 제목을 만들지 마. 새 소제목을 추가하지 마.",
    "문장을 매끄럽게 끝낸 뒤 “✅ 아씨의 한마디:” 1~2줄로 닫아라.",
    "이미 쓴 내용을 반복하지 마.",
  ].join("\n");
}
