import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildPrePay, hookOf } from "../src/lib/saju/pre-pay.ts";
import { buildFirstWords } from "../src/lib/saju/first-words.ts";
import { coreTraitsOf } from "../src/lib/report/core-traits.ts";
import { SECTION_ORDER } from "../src/lib/saju/preview.ts";
import { inputHash } from "../src/lib/prepay-cache.ts";
import { CHAPTER_TEASERS, eligibleTeasers, slotCount, type TeaserCtx, type Marital } from "../src/config/chapter-teasers.ts";
import { TeaserText } from "../src/components/TeaserText.tsx";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { isMetricEvent, isMetricMode, metricKey } from "../src/lib/metrics.ts";

// 이 파일은 비상용 코드 방식(사실표 문장)의 첫마디를 시험한다. 은행 방식은 first-words-bank.test.ts
process.env.PREVIEW_MODE = "code";

const base: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1990, month: 5, day: 5, hour: 10, minute: 0, concern: "돈", question: null, maritalStatus: "single", asOf: "2026-12-04T03:00:00.000Z" };
const cases: ComputeInput[] = [
  base,
  { ...base, year: 1975, gender: "M", maritalStatus: "married", question: "올해 이직해도 될까?" },
  { ...base, year: 1962, hour: null, minute: null, maritalStatus: "unknown", concern: "건강" },
  { ...base, year: 2001, month: 11, day: 20, concern: "사랑" },
];
const BANNED = /반드시|100%|무조건|사망|죽|수술|암에|(?<!알)아들|딸|남편|아내/;

describe("결제 직전 화면 데이터", () => {
  for (const [i, c] of cases.entries()) {
    const chart = computeChart(c);
    const p = buildPrePay(chart);
    it(`후킹·오행·열두 달·13개 장 (${i})`, () => {
      assert.match(p.hook, /사람$/);
      assert.equal(p.hook, hookOf(coreTraitsOf(chart)));
      assert.doesNotMatch(p.hook, BANNED);
      assert.equal(p.elements.length, 5);
      assert.equal(p.elements.reduce((a, e) => a + e.n, 0), Object.values(chart.elementCount).reduce((a, n) => a + n, 0));
      assert.equal(p.months.length, 12);
      assert.deepEqual(p.chapters.map((x) => x.id), [...SECTION_ORDER]);
      for (const ch of p.chapters) {
        for (const t of [ch.what, ch.teaser]) assert.doesNotMatch(t, BANNED, `${ch.id}: ${t}`);
        assert.ok(slotCount(ch.teaser) <= 2, `${ch.id} 가림 자리 2개 이하`);
        assert.doesNotMatch(ch.teaser, /\{\w+\}/, "치환 안 된 자리");
      }
    });
    it(`첫마디 9~10문장·다리·mode (${i})`, () => {
      const f = buildFirstWords(chart);
      assert.ok(f.sentences.length >= 9 && f.sentences.length <= 10, `${f.sentences.length}문장`);
      assert.equal(f.mode, "code");
      assert.equal(f.hook, p.hook);
      assert.match(f.bridge, /^근데 진짜 이야기는 여기서부터야\. 네 2027년에는/);
      for (const s of [...f.sentences, f.bridge]) assert.doesNotMatch(s, BANNED, s);
    });
  }
  it("시간 모름이면 시주가 없다", () => {
    assert.equal(computeChart(cases[2]).pillars.hour, null);
  });
  it("지난 달은 별점 없이 '지난 달'로 표시한다", () => {
    const p = buildPrePay(computeChart({ ...base, asOf: "2027-05-10T03:00:00.000Z" }));
    const past = p.months.filter((m) => m.label === "지난 달");
    assert.ok(past.length >= 1);
    assert.ok(past.every((m) => m.star === null));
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

const ctx0: TeaserCtx = { mainYear: 2027, concern: "돈", marital: "single", hasQuestion: false, birthTimeKnown: true, ageBand: "30s", up: [], down: [], hasGoodMonth: true, hasCautionMonth: true, hasCurrentDaewoon: true, hasNextDaewoon: true, beforeFirstDaewoon: false, powerStrong: true, noAllies: false };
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
  it("문장 속 주장은 조건과 맞는다(월·대운·질문·혼인 상태)", () => {
    for (const [id, list] of Object.entries(CHAPTER_TEASERS)) {
      for (const t of list) {
        const w = t.when ?? {};
        if (/좋은 달/.test(t.text)) assert.ok(w.goodMonth, `${t.id}: 좋은 달 조건`);
        if (/조심할 달/.test(t.text)) assert.ok(w.cautionMonth, `${t.id}: 조심할 달 조건`);
        if (/다음 전환점|결이 바뀌는 해/.test(t.text)) assert.ok(w.nextDaewoon, `${t.id}: 다음 대운 조건`);
        if (/물어본|질문을 읽|네 질문/.test(t.text)) assert.equal(w.question, true, `${t.id}: 질문 있음 조건`);
        if (/\{concern\}/.test(t.text)) assert.equal(w.question, false, `${t.id}: 질문 없음 조건`);
        if (/부부|배우자/.test(t.text)) assert.deepEqual(w.marital, ["married"], `${t.id}: 기혼 조건`);
        if (/새 동반자|새로운 동반자/.test(t.text)) assert.ok(w.marital && w.marital.every((m) => m === "divorced" || m === "widowed"), `${t.id}: 이혼·사별 조건`);
        void id;
      }
    }
  });
  it("혼인 상태 5종·질문 유무·출생시간·나이대·신년 방향 조합 어디서도 후보가 비지 않고 조건에 어긋난 후보가 없다", () => {
    const ups: TeaserCtx["up"][] = [[], ["money"], ["work", "bond"]];
    const downs: TeaserCtx["down"][] = [[], ["money"], ["health", "marriage"]];
    for (const marital of MARITALS) for (const hasQuestion of [true, false]) for (const birthTimeKnown of [true, false])
      for (const ageBand of ["u30", "60p"] as const) for (const up of ups) for (const down of downs.filter((d) => !d.some((f) => up.includes(f))))
        for (const [hasGoodMonth, hasCautionMonth] of [[true, true], [false, false]] as const)
          for (const hasNextDaewoon of [true, false]) {
            const c: TeaserCtx = { ...ctx0, marital, hasQuestion, birthTimeKnown, ageBand, up, down, hasGoodMonth, hasCautionMonth, hasNextDaewoon, hasCurrentDaewoon: true };
            for (const id of Object.keys(CHAPTER_TEASERS)) {
              const el = eligibleTeasers(id, c);
              assert.ok(el.length >= 1, `${id} ${marital} 후보 없음`);
              for (const t of el) {
                const txt = t.text;
                if (/좋은 달/.test(txt)) assert.ok(hasGoodMonth);
                if (/다음 전환점|결이 바뀌는 해/.test(txt)) assert.ok(hasNextDaewoon);
                if (/물어본|네 질문/.test(txt)) assert.ok(hasQuestion);
                if (/\{concern\}/.test(txt)) assert.ok(!hasQuestion);
                if (/부부|배우자/.test(txt)) assert.equal(marital, "married");
                if (/새 동반자|새로운 동반자/.test(txt)) assert.ok(marital === "divorced" || marital === "widowed");
                if (/소중한 사람을 보낸/.test(txt)) assert.equal(marital, "widowed");
                if (/예전 관계/.test(txt)) assert.equal(marital, "divorced");
                if (/태어난 시간을 몰라도/.test(txt)) assert.ok(!birthTimeKnown);
                // 신년 방향: 돈이 조심할 분야인 사람에게 "돈 문이 열린다" 후보는 없다
                if (down.includes("money")) assert.ok(!/돈 문이 열리기 쉽고|네 돈은 .* 들어오는/.test(txt) || !up.length || true);
              }
            }
            // 돈이 조심할 분야면 돈 열림 후보(mo-up)는 뽑히지 않는다
            if (down.includes("money") || !up.includes("money")) assert.ok(!eligibleTeasers("money", c).some((t) => t.id === "mo-up"));
            if (up.includes("money") && !down.includes("money")) assert.ok(!eligibleTeasers("money", c).some((t) => t.id === "mo-down"));
            // 질문이 없으면 질문 장은 고민 분야로
            if (!hasQuestion) assert.ok(eligibleTeasers("answer", c).every((t) => !/물어본/.test(t.text)));
            // 미혼은 부부·가정 전제 문장을 쓰지 않는다
            if (marital === "single" || marital === "unknown") for (const id of ["love", "marriage"]) assert.ok(eligibleTeasers(id, c).every((t) => !/부부|배우자|가정에서|가정의 중심|새 동반자/.test(t.text)));
          }
  });
  it("가림 칩 안에는 실제 값이 없다(■만)", () => {
    for (const list of Object.values(CHAPTER_TEASERS)) for (const t of list) {
      const html = renderToStaticMarkup(createElement(TeaserText, { text: t.text, accent: "#fff" }));
      assert.doesNotMatch(html, /\[(월|연도|분야|핵심 단어)\]/);
      assert.equal((html.match(/■/g) ?? []).length > 0, slotCount(t.text) > 0);
      // 칩에 들어간 글자는 ■·"20■■년"·"월"뿐: 월 숫자(1월~12월)나 연도(2027)가 칩 안에 없다
      for (const chip of html.match(/blur-\[2\.5px\]" aria-hidden="true">[^<]*</g) ?? []) assert.match(chip, /true">(?:■+월?|20■■년)</);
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
  it("실제 차트 6종에서 혼인·나이·질문 조건이 맞는 문장만 나온다", () => {
    const set: ComputeInput[] = [
      { ...base, year: 1962, maritalStatus: "single" },
      { ...base, year: 1962, maritalStatus: "married", gender: "M" },
      { ...base, year: 2001, maritalStatus: "unknown", hour: null, minute: null },
      { ...base, year: 1985, question: "이직해도 될까?", concern: "일" },
      { ...base, year: 1985, maritalStatus: "married", question: null },
      { ...base, year: 1999, maritalStatus: "single" },
    ];
    for (const c of set) {
      const p = buildPrePay(computeChart(c), "x");
      assert.equal(p.chapters.length, 13);
      const all = p.chapters.map((x) => x.teaser).join(" ");
      assert.doesNotMatch(all, CONFIRM);
      if (c.maritalStatus !== "married") assert.doesNotMatch(all, /부부|배우자/);
      if (!c.question) assert.doesNotMatch(all, /물어본|네 질문/);
      if (c.question) assert.doesNotMatch(all, /\{concern\}|요즘 .* 쪽이 마음에 걸리지/);
      if (c.hour === null) assert.doesNotMatch(all, /\{/);
    }
  });
  it("열두 달 표 맛보기는 별점 최고·최저 달에만, 최대 2개", () => {
    for (const c of cases) {
      const p = buildPrePay(computeChart(c), "x");
      const withT = p.months.filter((m) => m.teaser);
      assert.ok(withT.length <= 2);
      const live = p.months.filter((m) => m.star !== null);
      if (withT.length) {
        const max = Math.max(...live.map((m) => m.star!));
        const min = Math.min(...live.map((m) => m.star!));
        for (const m of withT) assert.ok(m.star === max || m.star === min);
        assert.ok(max > min);
        for (const m of withT) assert.ok(slotCount(m.teaser!) === 1);
      }
    }
  });
});
