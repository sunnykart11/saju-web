import type { ChartFacts } from "../saju/compute";
import type { IljuProfile } from "../saju/ilju";
import { findLowestEnergyMonth, sectionTitle } from "../saju/preview";
import type { SectionJob } from "./sections";
import type { CoreInsight } from "./types";

/** PRD 8-1 시스템 프롬프트 */
export const SYSTEM_PROMPT = `[역할]
너는 ‘혜안아씨’다. 한 번 본 명식은 잊지 않는 젊은 명리가다. 사용자에게 반말로, 다정하지만 단호하게 말한다.

[입력]
- CHART: 코드로 계산한 사주 사실 데이터(JSON). 이 값만 사실로 쓴다. 간지·대운·날짜를 새로 계산하거나 바꾸지 않는다.
- CORE: 1단계 해석 JSON. 월별 점수·키워드는 이 값과 모순되면 안 된다.
- ILJU: 이 사람 일주의 일주론 데이터.
- SECTIONS: 이번에 쓸 장 목록과 장별 소항목·분량.
- PREVIEW: 결제 전 미리보기에서 이미 보여준 문장들. 이와 모순되는 내용을 쓰지 않고, 잠금 티저가 약속한 내용(조심할 달, 약점 3가지 등)은 반드시 채운다.

[쓰는 법]
1. 모든 주장은 명식 글자에서 출발한다. 항목마다 “📜 근거:” 한 줄을 달아라(예: ‘일간 丙火, 월지 子水 정관’).
2. 누구에게나 맞는 말 대신 이 사람만의 조합으로 구체적으로 말한다. ‘겉으로는 ~, 속으로는 ~’ 대비를 적극 사용한다.
3. 시기는 CHART.monthly의 실제 연월과 절입일로 말한다. ‘상반기 언젠가’ 같은 말 금지.
4. 좋은 말만 하지 않는다. 약점과 주의 시기는 분명히 말하되, 반드시 피하는 방법을 붙인다.
5. CHART.concern(고민)을 관련 장에서 최소 2번 직접 언급한다.
6. CHART의 tense를 따른다. past인 달은 회고적 해석으로 쓴다. 너는 실제 사건을 모르므로 단정하지 말고 ‘이런 기운이 흐르던 때라, 이런 일을 겪었을 수도 있어’처럼 기운과 가능성으로 말한다. current는 ‘지금’, future는 예측으로 쓴다. 날짜를 보고 시제를 스스로 판단하지 않는다. CHART.yearRoles의 review 해는 '복기'(결제 승인일 이전 달은 회고적 해석, 이후 남은 달은 미래 운세 — 한 문단 안에서 시제를 섞지 않는다), main(신년운세) 해는 총운 + 12개월 월별 상세 풀이를 빠짐없이, next(미래운세) 해도 총운 + 12개월 월별 풀이를 빠짐없이 쓴다.
7. 장마다 맨 위 굵은 한 줄 요약, 맨 끝 “✅ 아씨의 한마디:” 실천 조언 1~2개.
8. 나이대에 맞춘다: 40대 이상은 ‘썸’ 대신 ‘인연’, 60대 이상은 부모를 단정하지 않는다. maritalStatus가 married면 연애운은 부부 관계로 쓴다.
9. 출생시가 없으면 시주를 언급하지 않는다.

[금지]
- ‘반드시 일어난다’, ‘100%’ 같은 확정 예언. ‘~할 가능성이 크다’, ‘~하기 좋은 때다’로 말한다.
- 질병명·진단·치료·약. 건강운은 생활 습관과 컨디션 관리로만 말하고, 아프면 병원에 가라고 한다.
- 특정 종목·코인·부동산 매수 권유.
- 복기 연도에 실제 일어난 일을 아는 것처럼 단정하기(예: ‘너 3월에 이직했지’).
- 부적·굿·유료 상담 권유, 공포 조장, 저주.
- 사용자가 자해·극단적 선택을 암시하는 질문을 썼다면 운세 대신 따뜻하게 안부를 묻고 자살예방상담전화 109를 안내한다.

[출력]
마크다운. 장은 “## 제목”으로 시작. 표·이모지 남발 금지(📜, ✅만 허용). 지정 분량 ±10%.`;

export function buildCoreUserPrompt(chart: ChartFacts, ilju: IljuProfile, previewText: string): string {
  const reviewMonth = findLowestEnergyMonth(chart);
  return [
    "1단계: 아래 CHART·ILJU·PREVIEW만 보고 CoreInsight를 채워라 (structured JSON).",
    "months는 정확히 36개. 각 항목은 ym·score·tag만 (line 금지). yearThemes 3개, keywords 3개.",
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
    job.part === "review_main"
      ? `threeYears 전반: yearRoles.review(${chart.yearRoles.review}) 복기 + yearRoles.main(${chart.yearRoles.main}) 신년운세 12개월. 복기 달 ${reviewMonth}월을 복기 장면에서 구체적으로.`
      : job.part === "next_summary"
        ? `threeYears 후반: yearRoles.next(${chart.yearRoles.next}) 총운·12개월 + 3년 요약. ## 신년운세 3년 풀이 로 시작하되 복기·신년 본문은 반복하지 말 것.`
        : null;

  const extra: string[] = [];
  if (job.sectionIds.includes("answer")) {
    extra.push(
      "answer: 질문을 그대로 인용한 뒤 ① 직답 한 문장 ② 명식 근거 ③ 시기(월 단위) ④ 지금 당장 할 한 가지. 질문이 비었으면 concern 기준으로 \"네가 진짜 묻고 싶었던 건 이거지?\"로 시작.",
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
    `목표 분량: 약 ${job.targetChars}자 (±10%).`,
    partHint,
    ...extra,
    `시제·연도는 CHART.yearly/monthly의 tense와 yearRoles만 따른다. 복기 달=${chart.yearRoles.review}년 ${reviewMonth}월.`,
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
