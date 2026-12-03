/* 자율 반복 1단계: 코드로 확정하는 교정 회귀 테스트 */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import {
  MARRIED_NEW_PEOPLE_RE,
  neutralizeGenderedKin,
  neutralizeSpouseTerms,
  stripBeyondDaewoonList,
  stripMarriedNewPeople,
  stripPastMonthFutureSentences,
} from "../src/lib/ai/code-fixes.ts";
import { monthLifeList } from "../src/lib/report/life-language.ts";
import { timingBlockForPrompt } from "../src/lib/report/materials.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1985,
  month: 9,
  day: 30,
  hour: 14,
  minute: 0,
  concern: "가족",
  question: "둘째 임신했는데 건강할까?",
  maritalStatus: "married",
  asOf: "2027-06-25T12:00:00+09:00",
};

describe("1-1 대운 목록 밖 연도", () => {
  it("마지막 대운 시작 연도보다 뒤의 연도를 대운·구간과 함께 말한 문장은 지운다", () => {
    const md = "## 평생 대운 흐름\n\n그다음 2036년, 2046년, 2056년, 2066년에 시작하는 대운은 이어져. 2056년 구간은 마무리야.\n\n- 47세부터 · 2066년 1월 · 己巳";
    const out = stripBeyondDaewoonList(md, 2056);
    assert.ok(!out.includes("2066년에 시작하는") && out.includes("2056년 구간은 마무리야") && out.includes("- 47세부터 · 2066년"), out);
  });
});

describe("1-2 지난 달 권유(신년 문단 포함)", () => {
  it("신년 한 해 문단의 연도 없는 지난 달 권유·미래형은 지우고, 이후 달과 과거형은 둔다", () => {
    const md = [
      "## 복기·신년운",
      "",
      "### 신년 한 해",
      "준비해 둔 것부터 움직이면 4월, 5월, 6월에 결실이 붙고, 하반기가 편해져. 7월에는 도움이 들어와. 2월은 무거웠어.",
      "",
      "### 두 해 한눈에",
      "2027년 2월과 10월, 11월은 흔들림이 찾아와.",
    ].join("\n");
    const past = ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"];
    const out = stripPastMonthFutureSentences(md, past, 2027);
    assert.ok(!/4월, 5월, 6월에 결실/.test(out), out);
    assert.ok(out.includes("7월에는 도움이 들어와") && out.includes("2월은 무거웠어"), out);
    assert.ok(!/2027년 2월과 10월, 11월은 흔들림/.test(out), out);
  });
});

describe("1-3 성별 질문 호칭·남편/아내", () => {
  it("성별이 드러나는 가족 호칭은 중립 말로, 남편·아내는 배우자로 바꾼다", () => {
    assert.equal(neutralizeGenderedKin("형이나 누나가 뭘 받으면 먼저 계산해."), "형제가 뭘 받으면 먼저 계산해.");
    assert.equal(neutralizeGenderedKin("샘이 나도 조율하는 남매야. 오빠는 든든하고 언니와 놀아."), "샘이 나도 조율하는 형제야. 형제는 든든하고 형제와 놀아.");
    assert.equal(neutralizeGenderedKin("아들이 태어나도 딸을 키워도 좋아."), "아이가 태어나도 아이를 키워도 좋아.");
    assert.equal(neutralizeGenderedKin("「딸일까 아들일까?」 이 질문은 그대로야."), "「딸일까 아들일까?」 이 질문은 그대로야.");
    assert.equal(neutralizeSpouseTerms("남편과 나도 아내가 아니라 남편은 괜찮아."), "배우자와 나도 배우자가 아니라 배우자는 괜찮아.");
  });
});

describe("1-4 기혼에게 새 사람을 권하는 말", () => {
  it("문장째 지우고, 아씨의 한마디는 부부 사이 한 줄로 대신한다", () => {
    const md = "한 달에 한 번 새로운 사람을 만나는 자리를 만들어 봐. 배우자와 저녁을 먹어.\n✅ 아씨의 한마디: 사람 만나는 자리를 한 번 만들어 봐.";
    const out = stripMarriedNewPeople(md);
    assert.ok(!MARRIED_NEW_PEOPLE_RE.test(out) && out.includes("배우자와 저녁을 먹어") && /✅ 아씨의 한마디: 배우자에게/.test(out), out);
  });

  for (const [i, ov] of [{}, { year: 1978, month: 12, day: 14, gender: "M" as const, concern: "돈", question: "돈을 모을 수 있을까?" }].entries()) {
    it(`기혼 사례 ${i + 1}: 열두 달 풀이·연애·결혼 장 재료에 새 인연 권유가 없다`, () => {
      const chart = computeChart({ ...BASE, ...ov });
      for (const m of monthLifeList(chart)) assert.ok(!MARRIED_NEW_PEOPLE_RE.test(m.text), `${m.ym}: ${m.text}`);
      for (const ch of ["love", "marriage"] as const) {
        const block = timingBlockForPrompt(chart, [ch]).join("\n");
        assert.ok(!MARRIED_NEW_PEOPLE_RE.test(block), `${ch} 재료에 새 인연 권유`);
      }
    });
  }
});

describe("판정 지적 반영(3차)", () => {
  it("대운 목록 끝 이후 연도는 대운 말이 없어도 지운다(끝 해는 구간의 끝으로만 허용)", () => {
    const md = "2050년에는 같은 불 기운이 한 번 더 이어져서 큰 영향 없이 가. 2040년 구간은 2040~2050년까지 이어져. 2040년에 시작한 구간이야.";
    const out = stripBeyondDaewoonList(md, 2040);
    assert.ok(!out.includes("2050년에는 같은 불"), out);
    assert.ok(out.includes("2040~2050년까지") && out.includes("2040년에 시작한 구간"), out);
  });

  it("고객이 본 적 없는 '미리보기'·작성 과정 문장은 코드가 지우고, 마침표 뒤 공백을 채운다", async () => {
    const { stripProcessLeaks, fixMissingSentenceSpace } = await import("../src/lib/ai/code-fixes.ts");
    assert.equal(stripProcessLeaks("먼저 미리보기에서 말한 것처럼, 반복되는 상황에 쉽게 지루해져."), "반복되는 상황에 쉽게 지루해져.");
    assert.ok(!stripProcessLeaks("이 장이 전담하는 약점이니 분명히 말할게. 너는 남의 선택까지 대신하려 해.").includes("전담"));
    assert.equal(fixMissingSentenceSpace("하나만 정리해 봐.이 달은 좋은 달이야."), "하나만 정리해 봐. 이 달은 좋은 달이야.");
    assert.equal(fixMissingSentenceSpace("- 47세부터 · 2026.8"), "- 47세부터 · 2026.8");
  });
});

describe("작성 과정·구조 가리킴 문장, 점수 관용구", () => {
  it("'이 장에서 설명할 이유'·'다음 장에서 풀어 줄게'는 문장째 지우고, '점수' 관용구는 같은 뜻의 말로 바꾼다", async () => {
    const { stripProcessLeaks, replaceScoreIdioms } = await import("../src/lib/ai/code-fixes.ts");
    const out = stripProcessLeaks("이게 이 장에서 설명할 이유의 전부고, 나머지는 쓰는 법이야. 손 닿는 곳부터 채워 줘.");
    assert.ok(!out.includes("이 장에서") && out.includes("손 닿는 곳부터"), out);
    assert.ok(!stripProcessLeaks("성격의 결은 다음 장에서 차근차근 풀어 줄게. 오늘은 큰 그림만 볼래.").includes("다음 장"));
    assert.equal(replaceScoreIdioms("상대가 날짜를 정해 오면 점수를 크게 따고, 그동안 쌓은 점수가 한 번에 깎여."), "상대가 날짜를 정해 오면 마음을 크게 얻고, 그동안 쌓은 신뢰가 한 번에 깎여.");
  });
});

describe("구조 가리킴·지어낸 인용·조사 깨짐(4차)", () => {
  it("'다음 장…'·'이 장에서 …'·'아래 약점에서 …'·'네가 …말했던' 문장은 지우고 첫마디는 코드 이음말만 남긴다", async () => {
    const { stripProcessLeaks } = await import("../src/lib/ai/code-fixes.ts");
    for (const s of [
      "다음 장 '사주명식풀이'에서 차근차근 풀어 줄게.",
      "다음 장인 사주명식풀이에서 이어 갈게.",
      "이 장에서 기억해야 할 큰 그림은 이거야.",
      "이 장에서 눈여겨볼 시기는 두 해야.",
      "이 얇은 부분이 약점으로 이어지니, 아래 약점에서 이어 설명할게.",
      "네가 2023년 삶의 판이 바뀔 거라고 말했던 바로 그 구간이야.",
      "다음은 '사주명식풀이'야.",
    ]) assert.equal(stripProcessLeaks(`앞 문장이야. ${s} 뒤 문장이야.`), "앞 문장이야. 뒤 문장이야.", s);
    assert.ok(stripProcessLeaks("✅ 아씨의 한마디: 다음 장에서 풀어 줄게.").startsWith("✅ 아씨의 한마디:"));
  });
  it("첫마디: AI가 쓴 다음 장 안내는 지워지고 코드 이음말 한 문장만 붙는다", async () => {
    const { postprocessSection } = await import("../src/lib/ai/postprocess.ts");
    const chart = computeChart({ ...BASE, hour: 14, minute: 0 });
    const r = postprocessSection("## 혜안아씨의 첫마디\n\n너는 단단한 사람이야. 다음 장 '사주명식풀이'에서 차근차근 풀어 줄게.", chart.age, { jobId: "intro_letter", mainYear: chart.yearRoles.main, asOf: chart.asOf });
    assert.ok(!r.markdown.includes("다음 장") && r.markdown.trim().endsWith("이제 네 사주를 하나씩 풀어 볼게."), r.markdown);
  });
  it("연도 뒤 '든'은 '이든'으로", async () => {
    const { postprocessSection } = await import("../src/lib/ai/postprocess.ts");
    const chart = computeChart(BASE);
    const r = postprocessSection("## 장\n\n네가 2027년든 앞으로든 챙길 열쇠야.", chart.age, { jobId: "money" });
    assert.ok(r.markdown.includes("2027년이든"), r.markdown);
  });
});
