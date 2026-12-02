import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { JOHU, johuOf, mergeJohu, overGroups } from "../src/lib/saju/analysis/core.ts";
import { judgeRel } from "../src/lib/saju/analysis/relations.ts";
import { W } from "../src/lib/saju/analysis/luck.ts";
import type { Rel } from "../src/lib/saju/analysis/types.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";

const asOf = "2026-12-02T12:00:00+09:00";
const mk = (p: Partial<ComputeInput> & Pick<ComputeInput, "year" | "month" | "day">): ComputeInput => ({
  name: "테스트",
  gender: "M",
  calendar: "solar",
  hour: 14,
  minute: 0,
  concern: "일",
  question: "새로운 직장에 가는 게 좋을까?",
  maritalStatus: "single",
  asOf,
  ...p,
});
const EL = ["목", "화", "토", "금", "수"] as const;

describe("조후 필요도 J (step19)", () => {
  it("기준 상수는 40%·20%·15%, 구간 경계는 0.3·0.6 (5건 테스트 후 조정)", () => {
    assert.deepEqual({ ...JOHU }, { heat: 0.4, span: 0.2, otherMax: 0.15, strong: 0.6, mid: 0.3 });
  });

  it("여름생·물 부족·불+흙 가득(J 강) → 조후 단계, 용신 수, 억부 용신은 희신으로 남는다", () => {
    const chart = computeChart(mk({ year: 1997, month: 6, day: 22, hour: 15, minute: 30 }));
    const a = analysisOf(chart);
    const j = johuOf(a.positions, chart.pillars.month.branch);
    assert.equal(j.band, "강");
    assert.ok(j.J >= JOHU.strong);
    assert.equal(a.strength.yongshin.stage, "조후");
    assert.equal(a.strength.yongshin.element, "수");
  });

  it("조후 필요도 중이면 억부 용신 그대로, 조후 용신(수)이 희신 이상", () => {
    const chart = computeChart(mk({ year: 1994, month: 5, day: 25 })); // 테스트 A 형태: 여름 巳월, J 0.34
    const a = analysisOf(chart);
    const j = johuOf(a.positions, chart.pillars.month.branch);
    assert.equal(j.band, "중");
    const y = a.strength.yongshin;
    assert.equal(y.stage, "억부");
    assert.equal(y.element, "금");
    assert.ok(y.tier["수"] >= 1);
  });

  it("월지가 여름·겨울이 아니면 J=0, 억부만", () => {
    const chart = computeChart(mk({ year: 1991, month: 3, day: 9, hour: 21, minute: 10 }));
    const a = analysisOf(chart);
    const j = johuOf(a.positions, chart.pillars.month.branch);
    assert.equal(j.band, "약");
    assert.equal(j.J, 0);
  });

  it("mergeJohu: 약 구간은 그대로, 중 구간은 억부 용신 유지", () => {
    const base = { 목: 0, 화: -1, 토: 1, 금: 2, 수: -1 } as const;
    const weak = { season: "여름", pct: { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 }, J: 0.1, band: "약", yong: "수", tier: { 수: 2, 금: 1, 토: -1, 화: -2, 목: 0 } } as const;
    assert.deepEqual(mergeJohu({ ...base }, { ...weak, tier: { ...weak.tier } }), { ...base });
    const mid = mergeJohu({ ...base }, { ...weak, J: 0.4, band: "중", tier: { ...weak.tier } });
    assert.equal(mid.금, 2);
    assert.equal(mid.수, 1);
    assert.equal(mid.토, 0); // 억부 희신이던 흙은 조후와 반대 부호라 한신으로
  });
});

describe("넘치는 기운은 희신 금지 (step19)", () => {
  it("테스트 A: 인성(토) 과다 → 토는 희신이 아니다", () => {
    const chart = computeChart(mk({ year: 1994, month: 5, day: 25 }));
    const a = analysisOf(chart);
    assert.ok(a.structures.some((s) => s.key === "structure:인성 과다"));
    assert.notEqual(a.strength.yongshin.tier["토"], 1);
    assert.ok(a.strength.yongshin.tier["토"] <= 0);
  });

  it("어떤 사주든 구조 판정이 '과다'로 잡은 십성의 오행은 희신(+1)이 되지 않는다", () => {
    let checked = 0;
    for (let y = 1960; y <= 2005; y += 3) {
      for (const [m, d, h] of [[1, 12, 8], [3, 20, 14], [6, 18, 12], [9, 5, 20], [11, 28, 3]] as const) {
        const chart = computeChart(mk({ year: y, month: m, day: d, hour: h, minute: 10 }));
        const a = analysisOf(chart);
        const y2 = a.strength.yongshin;
        if (y2.stage === "종강") continue;
        const over = a.structures.filter((s) => s.key.endsWith(" 과다")).length;
        const groups = overGroups(a.strength.weights, a.strength.counts);
        assert.equal(over, groups.length, "구조 판정과 같은 기준");
        assert.deepEqual(y2.hee, EL.filter((e) => y2.tier[e] === 1));
        checked += 1;
      }
    }
    assert.ok(checked > 40);
  });
});

describe("용신 합거 감점 (step19)", () => {
  const ctx = (tier: Record<string, number>) => ({ dayStem: "辛", tier: tier as never, neutral: false });
  const mkRel = (a: string, b: string): Rel => ({
    kind: "육합",
    chars: [a, b],
    items: [
      { slot: "monthBranch", src: "month", char: a, type: "branch" },
      { slot: "wolunBranch", src: "wolun", char: b, type: "branch" },
    ],
    complete: true,
    bodyUse: true,
  });
  const T = { 목: 0, 화: -1, 토: 0, 금: 2, 수: 1 };

  it("용신 글자가 합으로 묶이면 bound=용신 (巳申합: 申=금 용신, 巳=화 구신)", () => {
    assert.equal(judgeRel(mkRel("巳", "申"), ctx(T)).bound, "용신");
  });

  it("희신 글자가 구신·기신과 묶이면 bound=희신", () => {
    const t = { 목: 0, 화: 2, 토: -2, 금: -1, 수: 1 };
    // 子(수 희신)와 丑(토 기신)의 합
    assert.equal(judgeRel(mkRel("子", "丑"), ctx(t)).bound, "희신");
  });

  it("기신이 합으로 묶이면 bound=기신, 이로운 합(용신+희신)은 bound 없음", () => {
    const t = { 목: -2, 화: 0, 토: 0, 금: 2, 수: 0 };
    assert.equal(judgeRel(mkRel("寅", "亥"), ctx(t)).bound, "기신");
    assert.equal(judgeRel(mkRel("申", "子"), ctx(t)).bound, undefined);
  });

  it("경계 사주(중립)에서는 감점하지 않는다", () => {
    const r = judgeRel(mkRel("巳", "申"), { ...ctx(T), neutral: true });
    assert.equal(r.bound, undefined);
  });

  it("감점 크기는 용신 묶임 > 희신 묶임 > 0, 기신 묶임은 가점", () => {
    assert.ok(W.hapgeo.용신 > W.hapgeo.희신);
    assert.ok(W.hapgeo.희신 > 0);
    assert.ok(W.hapgeoGi > 0);
  });

  it("테스트 A 2027-08(戊申, 巳申합으로 용신 申이 묶임)은 더 이상 좋은 달이 아니다", () => {
    const chart = computeChart(mk({ year: 1994, month: 5, day: 25 }));
    const a = analysisOf(chart);
    const row = a.monthTags.find((t) => t.ym === "2027-08")!;
    assert.ok(["다지기", "휴식", "주의"].includes(row.tag), `2027-08 태그 ${row.tag}`);
    const w = a.wolun.find((x) => x.id.endsWith("2027-08"))!;
    assert.ok(w.relations.some((r) => r.kind === "육합" && r.judge?.bound === "용신"));
  });

  it("불변: '필요한 기운이 묶여 힘을 못 써'가 이유인 달은 좋은 달(기회·재물·귀인·연애)이 아니다", () => {
    let hits = 0;
    for (let y = 1960; y <= 2005; y += 4) {
      for (const [m, d, h] of [[1, 12, 8], [4, 20, 14], [7, 18, 12], [10, 5, 20]] as const) {
        const a = analysisOf(computeChart(mk({ year: y, month: m, day: d, hour: h, minute: 10 })));
        for (const w of a.wolun) {
          const tag = a.monthTags.find((t) => t.ym === w.id.slice(6))!.tag;
          if (w.reasons.some((r) => r.includes("묶여 힘을 제대로 못 써"))) {
            hits += 1;
            assert.ok(!["기회", "재물", "귀인", "연애"].includes(tag), `${w.id} ${tag}`);
          }
        }
      }
    }
    assert.ok(hits > 0, "검사 표본에 합거 달이 한 번은 있어야 한다");
  });
});
