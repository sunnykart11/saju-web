/* 치명 분류(critical-triage) 후속: 거짓 양성 감사 수정과 진짜 오류 교정 */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { findBodyJargon, ENGINE_LEAK } from "../src/lib/ai/forbidden-phrases.ts";
import { fixCountClaims } from "../src/lib/ai/code-fixes.ts";
import { checkDepth, isReflected } from "../src/lib/report/audit-depth.ts";
import { checkPlan } from "../src/lib/report/audit-plan.ts";
import { inspectSectionMonthConflicts, inspectGaewoonMismatches } from "../src/lib/report/audit-checks.ts";
import { coreTraitsOf, countFactsOf, powerSentence } from "../src/lib/report/core-traits.ts";
import { stripDisallowedMonths } from "../src/lib/report/month-policy.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { GAEWOON_BY_ELEMENT } from "../src/lib/saju/gaewoon.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1988,
  month: 9,
  day: 12,
  hour: 14,
  minute: 0,
  concern: "돈",
  question: "돈을 크게 벌 수 있을까?",
  maritalStatus: "unknown",
  asOf: "2026-12-01T12:00:00+09:00",
};
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "M", year: 1979, month: 2, day: 20, hour: 6, question: "이직해도 될까?", concern: "일" },
  { ...BASE, year: 1995, month: 12, day: 3, hour: null, minute: null, question: "연애는 언제 할까?", concern: "사랑" },
  { ...BASE, gender: "M", year: 2001, month: 7, day: 29, hour: 22, question: "결혼은 언제 할까?", concern: "사랑" },
  { ...BASE, year: 1972, month: 4, day: 8, hour: 11, question: "몸이 걱정돼", concern: "건강" },
  { ...BASE, year: 1991, month: 6, day: 6, hour: 3, question: null, concern: "방향" },
];

describe("거짓 양성 감사 수정", () => {
  it('"네 편인 사람"의 편인은 전문어가 아니다(진짜 십신 노출은 그대로 잡는다)', () => {
    assert.deepEqual(findBodyJargon("진짜 네 편인 사람은 많지 않아. 미리 말하면 네 편인 사람은 기다려 줘."), []);
    assert.ok(findBodyJargon("너는 편인이 강해서 생각이 많아.").includes("편인"));
  });

  it('"힘이 붙어"는 일상 표현이라 엔진 표현 노출이 아니다("해로운 쪽"은 그대로 잡는다)', () => {
    const hit = (s: string) => ENGINE_LEAK.some((re) => ((re.lastIndex = 0), re.test(s)));
    assert.equal(hit("2036년 이후는 힘이 붙어 거두는 시기로 흘러가."), false);
    assert.equal(hit("해로운 쪽이 풀리는 방향이야."), true);
  });

  it('"태양인 사람"의 양인은 신살이 아니다', () => {
    const chart = computeChart(SAMPLES[0]);
    const f = checkDepth(chart, { myeongsik: "## 명식\n\n중심 글자가 태양인 사람은 누가 시키는 걸 오래 못 견뎌." }, { partial: true });
    assert.ok(!f.some((x) => x.code === "계산 없는 신살"), JSON.stringify(f));
  });

  it("조심할 달 목록 뒤 '좋은 달들'은 목록의 달을 좋다고 하는 말이 아니다", () => {
    const s = "조심할 달이 겹치는 1월과 10월, 11월만 넘기면 중간의 좋은 달들이 제값을 해.";
    assert.deepEqual(inspectSectionMonthConflicts(s, ["2027-01", "2027-10", "2027-11"]), []);
    // 진짜 충돌(조심할 달을 좋은 달이라고 추천)은 그대로 잡는다
    assert.ok(inspectSectionMonthConflicts("11월이 가장 좋은 달이야.", ["2027-11"]).length > 0);
  });

  it("개운표: 피하라는 문맥의 다른 오행 색은 권유가 아니다", () => {
    const water = { element: "수" as const, ...GAEWOON_BY_ELEMENT["수"] };
    const avoid = "색은 옷이나 소품에서 쓸 수 있어. 검정이나 남색으로 고르면 마음이 가라앉아. 반대로 불 기운이 강한 색은 부담이 돼서 많이 접하면 쉽게 지쳐. 빨강이나 주황 계열을 한 번에 많이 몸에 두르기보다 포인트로만 가볍게 쓰는 편이 나아.";
    assert.deepEqual(inspectGaewoonMismatches("## 개운법\n\n" + avoid, water), []);
    // 진짜 권유(빨강을 쓰라)는 그대로 잡는다
    assert.ok(inspectGaewoonMismatches("## 개운법\n\n옷은 빨강으로 입으면 운이 좋아져.", water).length > 0);
  });

  for (const [i, input] of SAMPLES.entries()) {
    it(`공통 사실표: 합성 ${i + 1} — 부정문("센 편이 아니야")과 질문 인용("돈을 크게 벌 수 있을까")은 어김이 아니다`, () => {
      const chart = computeChart(input);
      const tr = coreTraitsOf(chart);
      const run = (text: string) => {
        const out: string[] = [];
        checkPlan(chart, { intro: `## 첫마디\n\n${text}` }, (_s, code) => out.push(code), true);
        return out.filter((c) => c === "공통 사실표 어김");
      };
      const weak = tr.power.verdict === "신약";
      assert.equal(run(weak ? "너는 타고난 힘이 센 편이 아니야." : "너는 타고난 힘이 약한 편이 아니야.").length, 0);
      assert.ok(run(weak ? "너는 타고난 힘이 센 편이야." : "너는 타고난 힘이 약한 편이야.").length > 0);
      if (tr.money.level === "없음" || tr.money.level === "약함") {
        assert.equal(run("네 고민, 돈을 크게 벌 수 있을까 하는 물음 앞에서 먼저 해 줄 말이 있어.").length, 0);
      }
    });
  }

  it("강도3 근거 반영: 같은 뜻의 생활 말이면 '도움 기운'이라는 말이 없어도 반영이다", () => {
    const ev = { key: "group:인성", plain: "도움·배움·보호는 일터 자리·속마음에 있고, 전체 중 많은 편이야.", keywords: ["도움 기운"], strength: 3 } as never;
    assert.equal(isReflected("위에 설수록 좋은 선배나 스승, 배울 거리가 따라붙는 구조야.", ev), true);
    assert.equal(isReflected("오늘 점심은 뭘 먹을지 고민이야.", ev), false);
  });
});

describe("진짜 오류 교정", () => {
  it('개수 교정: "세 개가 흙과 쇠"처럼 원소가 묶인 문장은 한 원소의 개수로 바꾸지 않고, "둘 개이" 같은 비문을 만들지 않는다', () => {
    const chart = computeChart(SAMPLES[2]); // 시간 모름 → 하늘 글자 3개
    const f = countFactsOf(chart);
    const bundled = fixCountClaims("하늘 글자 네 개 중 세 개가 흙과 쇠 쪽으로 몰려 있어.", f);
    assert.ok(!/둘 개|셋 개|넷 개|하나 개/.test(bundled), bundled);
    assert.ok(bundled.includes("흙과 쇠 쪽으로"), bundled);
    const el = Object.entries(f.stemByEl).find(([, v]) => v >= 1);
    assert.ok(el);
    const single = fixCountClaims(`하늘 글자 네 개 중 두 개가 ${el![0]} 쪽이야.`, f);
    assert.ok(!/둘 개|셋 개|넷 개|하나 개/.test(single), single);
  });

  it('나와 같은 기운이 속에만 있으면 "하나도 없어도"를 "겉에는 없어도"로 바로잡는다', () => {
    const facts = { stemCount: 4, stemByEl: {}, daewoonCount: 8, allies: { outer: 0, inner: 2 }, child: { outer: 1, inner: 0 } };
    const out = fixCountClaims("나를 돕는 기운이 받쳐 주니까, 나와 같은 기운은 하나도 없어도 스스로 밀고 가는 힘이 확실해.", facts);
    assert.ok(out.includes("나와 같은 기운은 겉에는 없어도"), out);
    // 겉에 있으면 건드리지 않는다(감사가 잡는다)
    const keep = fixCountClaims("나와 같은 기운은 하나도 없어도 힘이 있어.", { ...facts, allies: { outer: 1, inner: 0 } });
    assert.ok(keep.includes("하나도 없어도"), keep);
  });

  it('자녀 기운이 타고난 자리에 있는데 "이 자리 밖에 있다"고 쓴 문장은 있는 자리로 바로잡는다', () => {
    const facts = { stemCount: 4, stemByEl: {}, daewoonCount: 8, allies: { outer: 1, inner: 0 }, child: { outer: 1, inner: 0 } };
    const out = fixCountClaims("자녀를 보여 주는 기운은 이 자리 밖에 있어서, 자녀와의 관계는 점점 선명해지는 구조야.", facts);
    assert.ok(out.includes("자녀를 보여 주는 기운은 타고난 자리 겉에 드러나 있어서"), out);
    const none = fixCountClaims("자녀를 보여 주는 기운은 이 자리 밖에 있어서 천천히 알게 돼.", { ...facts, child: { outer: 0, inner: 0 } });
    assert.ok(none.includes("이 자리 밖에 있어서"), none);
  });

  it('연도 없는 "5월까지는"이 배정 밖 달이면 "그 전까지는"으로 바꾼다(배정된 달은 그대로)', () => {
    const chart = computeChart({ ...BASE, question: "이직은 언제 하는 게 좋을까?", concern: "일" });
    const plan = buildTimingPlan(chart);
    const allowed = plan.chapters.career.months.map((ym) => Number(ym.slice(5, 7)));
    const out = (n: number) => stripDisallowedMonths(`✅ 아씨의 한마디: ${n}월까지는 조건을 적어 두고 천천히 움직여 봐.`, chart, "career");
    const bad = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((n) => !allowed.includes(n))!;
    assert.ok(out(bad).includes("그 전까지는 조건을"), out(bad));
    if (allowed.length) assert.ok(out(allowed[0]).includes(`${allowed[0]}월까지는`), out(allowed[0]));
  });
});

describe("공통 사실표 힘 문장(이유가 붙은 문장)", () => {
  it("점수 2점 경계(신약)·받쳐 주는 기운이 큰 신약은 이유가 붙는다", () => {
    const weak2 = powerSentence({ verdict: "신약", points: 2, weights: { 비겁: 1.3, 식상: 3.25, 재성: 1.15, 관성: 1.25, 인성: 3.05 } });
    assert.ok(weak2.includes("받쳐 주는 기운은 많지만 힘을 빼는 기운이 더 커서") && weak2.includes("약한 편"), weak2);
    const weak1Heavy = powerSentence({ verdict: "신약", points: 1, weights: { 비겁: 0.3, 식상: 1, 재성: 1, 관성: 1, 인성: 3.2 } });
    assert.ok(weak1Heavy.includes("더 커서"), weak1Heavy);
    const plainWeak = powerSentence({ verdict: "신약", points: 0, weights: { 비겁: 0.3, 식상: 3, 재성: 3, 관성: 3, 인성: 0.5 } });
    assert.ok(!plainWeak.includes("더 커서"), plainWeak);
    const strong2 = powerSentence({ verdict: "신강", points: 2, weights: { 비겁: 2, 식상: 1, 재성: 1, 관성: 1, 인성: 2 } });
    assert.ok(strong2.includes("받쳐 주는 기운이 더 커서") && strong2.includes("센 편"), strong2);
    assert.equal(powerSentence({ verdict: "신강", points: 4, weights: { 비겁: 3, 식상: 1, 재성: 1, 관성: 1, 인성: 3 } }), "타고난 힘은 센 편이라 스스로 밀고 가는 힘이 있어");
  });
});

describe("후처리: 연도 없는 '○월까지'", () => {
  it("배정되지 않은 달의 기한 표현만 '그 전까지'로 바꾼다(연월·제목·배정된 달은 그대로)", () => {
    const facts = { stemCount: 4, stemByEl: {}, daewoonCount: 8, deadlineOkMonths: [6, 7] };
    const out = fixCountClaims("5월까지는 조건을 정리하고, 6월까지는 정리해 둬. 2027년 5월까지 이어져.\n## 5월까지 제목", facts);
    assert.ok(out.startsWith("그 전까지는 조건을 정리하고, 6월까지는 정리해 둬."), out);
    assert.ok(out.includes("2027년 5월까지 이어져"), out);
    assert.ok(out.includes("## 5월까지 제목"), out);
  });
  it("'재료'는 비유로 써도 노출이다(출시 기준 A6)", () => {
    const hit = (s: string) => ENGINE_LEAK.some((re) => ((re.lastIndex = 0), re.test(s)));
    assert.equal(hit("그때 쌓인 피로가 지금 너를 움직이게 하는 재료가 돼."), true);
    assert.equal(hit("재료 문장에 따르면 이 달은 좋아."), true);
  });
});

describe("지운 연도 문장 뒤의 '이때·이 해'", () => {
  it("연도가 든 문장을 지우면 뒤따르는 가리키는 말을 그 연도로 바꾼다", async () => {
    const { stripMetaRuleSentences, anchorDemonstrative } = await import("../src/lib/ai/postprocess.ts");
    assert.equal(anchorDemonstrative("이때는 자리가 올라가. 이 해를 향해 준비해 둬.", "2028"), "2028년은 자리가 올라가. 2028년을 향해 준비해 둬.");
    const out = stripMetaRuleSentences("움직임의 때를 정해 둬. 2028년은 큰 기회가 열리는 해야. 이때는 자리가 올라가. 이 해를 향해 준비해 둬.", [/큰 기회가 열리는 해/]);
    assert.ok(!/이때|이 해/.test(out) && out.includes("2028년은 자리가 올라가") && out.includes("2028년을 향해"), out);
  });
});
