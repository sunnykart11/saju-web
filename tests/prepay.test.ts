import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildPrePay, elementLineOf } from "../src/lib/saju/pre-pay.ts";
import { bankEntryOf } from "../src/lib/saju/first-words-bank.ts";
import { sectionOrderOf } from "../src/lib/report-v2/outline.ts";
import { hookCards } from "../src/lib/saju/hook-cards.ts";
import { inputHash } from "../src/lib/prepay-cache.ts";
import { CHAPTER_TEASERS, eligibleTeasers, slotCount, type TeaserCtx, type Marital } from "../src/config/chapter-teasers.ts";
import { TeaserText } from "../src/components/TeaserText.tsx";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { isMetricEvent, isMetricMode, metricKey } from "../src/lib/metrics.ts";

const base: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1990, month: 5, day: 5, hour: 10, minute: 0, concern: "돈", question: null, maritalStatus: "single", asOf: "2026-12-04T03:00:00.000Z" };
const cases: ComputeInput[] = [
  base,
  { ...base, year: 1975, gender: "M", maritalStatus: "married", question: "올해 이직해도 될까?" },
  { ...base, year: 1962, hour: null, minute: null, maritalStatus: "unknown", concern: "건강" },
  { ...base, year: 2001, month: 11, day: 20, concern: "사랑" },
];

describe("결제 직전 화면 데이터", () => {
  for (const [i, c] of cases.entries()) {
    it(`후킹(은행 한 줄)·오행·열두 달(달만, 잠금)·장 카드·후킹 카드 (${i})`, () => {
      const chart = computeChart(c);
      const p = buildPrePay(chart);
      assert.equal(p.hook, bankEntryOf(chart).hook);
      assert.equal(p.elements.reduce((n, e) => n + e.n, 0), chart.birthTimeKnown ? 8 : 6);
      assert.equal(p.elementLine, elementLineOf(chart));
      assert.deepEqual(p.months, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      assert.equal(p.chapters.length, sectionOrderOf(chart).length, "기혼은 연애 장이 합쳐져 12장");
      assert.deepEqual(p.hookCards, hookCards(chart));
      assert.ok(p.hookCards.every((t) => !/\d{1,2}월/.test(t) || /\d{4}년 \d{1,2}월 \d{1,2}일/.test(t)), "고민 달은 [월]로만");
    });
  }
  it("오행 줄: 가장 많은 오행과 없는 오행을 엔진 개수로 말한다", () => {
    const chart = computeChart(base);
    const line = elementLineOf(chart);
    const names: Record<string, number> = { 나무: chart.elementCount.wood, 불: chart.elementCount.fire, 흙: chart.elementCount.earth, 쇠: chart.elementCount.metal, 물: chart.elementCount.water };
    const max = Math.max(...Object.values(names));
    for (const [k, v] of Object.entries(names)) if (v === max) assert.ok(line.includes(k), `${k} ${line}`);
  });
});

describe("입력 해시·측정", () => {
  it("asOf가 달라도 같은 입력은 같은 해시, 입력이 바뀌면 다른 해시", () => {
    const a = { name: "가", year: 1990, asOf: "2026-12-04T00:00:00Z" };
    assert.equal(inputHash(a), inputHash({ ...a, asOf: "2026-12-05T00:00:00Z" }));
    assert.notEqual(inputHash(a), inputHash({ ...a, year: 1991 }));
    assert.equal(inputHash({ year: 1990, name: "가" }), inputHash({ name: "가", year: 1990 }));
  });
  it("측정 이벤트는 허용된 이름·mode만 받는다", () => {
    for (const e of ["preview_view", "chapters_scroll", "pay_click", "pay_complete"]) assert.ok(isMetricEvent(e));
    assert.ok(!isMetricEvent("name"));
    assert.ok(isMetricMode("code") && isMetricMode("ai") && !isMetricMode("x"));
    assert.match(metricKey(new Date("2026-12-04T03:00:00Z")), /^metric:2026-12-04$/);
  });
});

const ctx0: TeaserCtx = { reviewYear: 2026, mainYear: 2027, concern: "돈", marital: "single", hasQuestion: false, ageBand: "30s" };
const MARITALS: Marital[] = ["single", "married", "divorced", "widowed", "unknown"];
const CONFIRM = /반드시|100%|무조건|만나게 돼|결혼하게|임신|출산|(?<!알)아들|딸|남편|아내|처가|사망|죽|수술|암에|병에 걸|사고가/;

describe("장별 맛보기 문장", () => {
  it("장마다 후보 3개 이상, 가림 자리 2개 이하, 확정·건강 예측 표현 없음", () => {
    for (const [id, list] of Object.entries(CHAPTER_TEASERS)) {
      assert.ok(list.length >= 3, `${id} 후보 ${list.length}`);
      for (const t of list) {
        assert.ok(slotCount(t.text) <= 2, t.id);
        assert.doesNotMatch(t.text, CONFIRM, t.id);
        assert.doesNotMatch(t.text, /신혼|양가|결혼식|혼수/, t.id);
      }
    }
  });
  it("신년·달을 미리 판정하는 말이 없다(리포트에서 AI가 정한다)", () => {
    for (const list of Object.values(CHAPTER_TEASERS)) for (const t of list) {
      assert.doesNotMatch(t.text, /열두 달 표|좋은 달|조심할 달|열리는 흐름|열리는 해|조심하며 다지는/, t.id);
      for (const k of Object.keys(t.when ?? {})) assert.ok(["marital", "question", "age"].includes(k), `${t.id}: 조건 ${k}`);
    }
  });
  it("혼인 상태 5종·질문 유무·나이대 조합 어디서도 후보가 비지 않고 조건에 어긋난 후보가 없다", () => {
    for (const marital of MARITALS) for (const hasQuestion of [true, false]) for (const ageBand of ["u30", "30s", "40s", "50s", "60p"] as const) {
      const c: TeaserCtx = { ...ctx0, marital, hasQuestion, ageBand };
      for (const id of Object.keys(CHAPTER_TEASERS)) {
        const el = eligibleTeasers(id, c);
        assert.ok(el.length >= 1, `${id} ${marital} 후보 없음`);
        for (const t of el) {
          if (/물어본|네 질문/.test(t.text)) assert.ok(hasQuestion);
          if (/\{concern\}/.test(t.text)) assert.ok(!hasQuestion);
          if (/부부|배우자/.test(t.text)) assert.equal(marital, "married");
          if (/새 동반자|새로운 동반자/.test(t.text)) assert.ok(marital === "divorced" || marital === "widowed");
          if (/소중한 사람을 보낸/.test(t.text)) assert.equal(marital, "widowed");
          if (/예전 관계/.test(t.text)) assert.equal(marital, "divorced");
        }
      }
    }
  });
  it("가림 칩 안에는 실제 값이 없다(■만)", () => {
    for (const list of Object.values(CHAPTER_TEASERS)) for (const t of list) {
      const html = renderToStaticMarkup(createElement(TeaserText, { text: t.text, accent: "#fff" }));
      assert.doesNotMatch(html, /\[(월|연도|분야|핵심 단어)\]/);
      assert.equal((html.match(/■/g) ?? []).length > 0, slotCount(t.text) > 0);
    }
  });
  it("같은 입력이면 같은 문장, 입력이 다르면 대체로 다른 문장", () => {
    const chart = computeChart(base);
    const a = buildPrePay(chart, "seed-A").chapters.map((c) => c.teaser);
    assert.deepEqual(a, buildPrePay(chart, "seed-A").chapters.map((c) => c.teaser));
    const sets = new Set<string>();
    for (let i = 0; i < 20; i++) sets.add(buildPrePay(chart, `seed-${i}`).chapters.map((c) => c.teaser).join("|"));
    assert.ok(sets.size >= 10, `서로 다른 조합 ${sets.size}/20`);
  });
});

describe("결제 직전 질문 카드(2026-12-25): 마지막 질문 + 엔진 사실, 달은 가림", () => {
  it("사실 문장: 횟수는 엔진 값, 몇 월인지는 없음, '전체 풀이에서'로 끝난다", async () => {
    const { chatCardOf } = await import("../src/lib/saju/pre-pay.ts");
    const { hookFacts } = await import("../src/lib/saju/hook-cards.ts");
    for (const c of cases) {
      const chart = computeChart({ ...c, question: "그 사람이 먼저 연락 올까?" });
      const lines = chatCardOf(chart);
      assert.ok(lines.length >= 1 && lines.length <= 3);
      assert.match(lines[lines.length - 1], /전체 풀이에서 바로 짚어 줄게\.$/);
      const joined = lines.join(" ");
      assert.ok(!/\d{1,2}월/.test(joined), "몇 월인지는 말하지 않는다");
      assert.ok(!joined.includes(chart.question ?? "질문"), "질문 원문은 서버 값에 넣지 않는다(화면이 붙인다)");
      const f = hookFacts(chart);
      if (f.concernMonths) assert.ok(joined.includes(`움직이는 달이 ${f.concernMonths.months.length}번`), "횟수는 엔진 값 그대로");
      assert.deepEqual(buildPrePay(chart).chatCard, lines);
    }
  });

  it("화면: 카드가 아씨의 말(후킹 한 줄) 위에 있고, 질문이 없으면 고른 고민을 보여 준다", async () => {
    const fs = await import("node:fs");
    const prepay = fs.readFileSync("src/components/PrePayScreen.tsx", "utf8");
    assert.ok(prepay.indexOf('data-testid="chat-card"') < prepay.indexOf('data-testid="hook-line"'));
    assert.match(prepay, /lastQuestion \? \(picked \? "전에 네가 물은 것" : "방금 네가 물은 것"\) : "네가 고른 고민"/);
    assert.match(prepay, /CONCERN_WORD\[concernOf\(requestBody\)\]/);
  });
});
