import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { FIELD_IDS, fieldScoresOf, pickTopFields, type FieldCtx } from "../src/lib/saju/analysis/fields.ts";
import type { LuckEffect, Rel } from "../src/lib/saju/analysis/types.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { yongshinReasonPlain } from "../src/lib/saju/gaewoon.ts";
import { buildFixedCoreMonths, daewoonChangeYms, isCandidateTag, peakMoneyYmFor, planQuestionTimingForChart } from "../src/lib/saju/month-scores.ts";
import { buildTimingPlan, FUTURE_CHAPTER_CAP, FUTURE_MIN_MENTIONS, ageInYear } from "../src/lib/report/timing-plan.ts";

/* 합성 명식 — 실제 인물과 무관한 임의의 생일 */
const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1988,
  month: 9,
  day: 12,
  hour: 14,
  minute: 0,
  concern: "방향",
  question: null,
  maritalStatus: "unknown",
  asOf: "2026-12-01T12:00:00+09:00",
};
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "M", year: 1979, month: 2, day: 20, hour: 6 },
  { ...BASE, year: 1995, month: 12, day: 3, hour: null, minute: null },
  { ...BASE, gender: "M", year: 2001, month: 7, day: 29, hour: 22 },
  { ...BASE, year: 1972, month: 4, day: 8, hour: 11 },
];
const Q = ["돈을 모을 수 있을까?", "이직해도 될까?", "연애는 언제 할까?", "결혼은 언제 할까?", "몸이 걱정돼", null];

/* ---------- 분야 점수 단위 테스트(손으로 만든 운) ---------- */
const pos = (slot: string, group: string | null) => ({ slot, group }) as never;
function fc(over: Partial<FieldCtx> = {}): FieldCtx {
  return {
    gender: "F",
    weak: true,
    married: false,
    positions: [pos("yearBranch", "재성"), pos("monthBranch", "관성"), pos("dayBranch", "인성"), pos("hourBranch", "식상")],
    spouseGroup: "관성",
    childGroup: "식상",
    hasGroup: () => true,
    ...over,
  };
}
const eff = (o: Partial<LuckEffect> = {}): LuckEffect => ({
  id: "seun:2028",
  src: "seun",
  stem: "壬",
  branch: "子",
  stemGod: "비견",
  branchGod: "비견",
  stemTier: 0,
  branchTier: 0,
  relations: [],
  palaces: [],
  sinsal: [],
  raw: 9,
  volatility: 0,
  moving: false,
  reasons: [],
  ...o,
});
const rel = (kind: Rel["kind"], slots: string[]): Rel =>
  ({ kind, chars: [], items: slots.map((s) => ({ slot: s, src: s.replace(/Stem|Branch/, "") as never, char: "x", type: s.endsWith("Stem") ? "stem" : "branch" })), complete: true, bodyUse: true }) as Rel;
const sc = (f: FieldCtx, e: LuckEffect) => fieldScoresOf(f, e);

describe("분야별 점수 (2-2)", () => {
  it("일곱 분야가 모두 0~10 안에 있다", () => {
    const s = sc(fc(), eff({ stemGod: "정재", branchGod: "정관" }));
    for (const id of FIELD_IDS) assert.ok(s[id].score >= 0 && s[id].score <= 10, id);
    assert.equal(FIELD_IDS.length, 7);
  });
  it("돈: 재성 운이 점수를 올리고, 신약이면 비겁·인성이 함께 올 때 가점(감당력)", () => {
    const none = sc(fc(), eff()).money.score;
    const star = sc(fc(), eff({ stemGod: "정재", branchGod: "겁재" }));
    const bear = sc(fc(), eff({ stemGod: "정재", branchGod: "정인" }));
    const lone = sc(fc(), eff({ stemGod: "정재", branchGod: "정관" }));
    assert.ok(star.money.score > none);
    assert.ok(bear.money.flags.includes("감당력"));
    assert.ok(bear.money.score > lone.money.score);
    assert.ok(lone.money.flags.includes("감당 부담"));
    // 신강이면 감당력 가점이 없다
    assert.ok(!sc(fc({ weak: false }), eff({ stemGod: "정재", branchGod: "정인" })).money.flags.includes("감당력"));
  });
  it("돈: 식상생재가 활성이면 표시와 가점, 재성 자리 충은 '변동'", () => {
    const flow = sc(fc(), eff({ stemGod: "식신", branchGod: "비견" }));
    assert.ok(flow.money.flags.includes("식상생재"));
    assert.ok(!sc(fc({ hasGroup: (g) => g !== "재성" }), eff({ stemGod: "식신", branchGod: "비견" })).money.flags.includes("식상생재"));
    const clash = sc(fc(), eff({ relations: [rel("육충", ["yearBranch", "seunBranch"])] }));
    assert.ok(clash.money.flags.includes("변동"));
  });
  it("인연: 여성은 정관>편관, 남성은 정재>편재, 일간과 합하는 정관(정재)이 최우선", () => {
    const f = fc();
    const a = sc(f, eff({ stemGod: "정관" })).bond.score;
    const b = sc(f, eff({ stemGod: "편관" })).bond.score;
    const c = sc(f, eff({ stemGod: "정재" })).bond.score;
    assert.ok(a > b && b > c);
    const hap = sc(f, eff({ stemGod: "정관", relations: [rel("천간합", ["dayStem", "seunStem"])] })).bond.score;
    assert.ok(hap > a);
    const m = fc({ gender: "M", spouseGroup: "재성", childGroup: "관성" });
    assert.ok(sc(m, eff({ stemGod: "정재" })).bond.score > sc(m, eff({ stemGod: "편재" })).bond.score);
    assert.ok(sc(m, eff({ stemGod: "편재" })).bond.score > sc(m, eff({ stemGod: "정관" })).bond.score);
    // 일지 합·도화
    const dayHap = sc(f, eff({ relations: [rel("육합", ["dayBranch", "seunBranch"])] })).bond.score;
    assert.ok(dayHap > sc(f, eff()).bond.score);
    const dochwa = sc(f, eff({ sinsal: [{ name: "도화", basis: "일지", target: "x" }] })).bond.score;
    assert.ok(dochwa > sc(f, eff()).bond.score);
  });
  it("결혼: 일지 합 가점, 배우자 별 충이면 감점, 일지 충은 기혼이면 '갈등 주의'·미혼이면 '변동'", () => {
    const base = sc(fc(), eff()).marriage.score;
    assert.ok(sc(fc(), eff({ relations: [rel("육합", ["dayBranch", "seunBranch"])] })).marriage.score > base);
    // 배우자 별(관성)이 앉은 monthBranch를 치면 '배우자 별에 충 없음' 가점이 사라진다
    assert.ok(sc(fc(), eff({ relations: [rel("육충", ["monthBranch", "seunBranch"])] })).marriage.score < base);
    const dayClash = [rel("육충", ["dayBranch", "seunBranch"])];
    assert.ok(sc(fc({ married: true }), eff({ relations: dayClash })).marriage.flags.includes("갈등 주의"));
    assert.ok(sc(fc({ married: false }), eff({ relations: dayClash })).marriage.flags.includes("변동"));
    assert.ok(!sc(fc({ married: false }), eff({ relations: dayClash })).marriage.flags.includes("갈등 주의"));
  });
  it("자녀: 여성은 식상, 남성은 관성, 시주 합 가점", () => {
    assert.ok(sc(fc(), eff({ stemGod: "식신" })).child.score > sc(fc(), eff({ stemGod: "정관" })).child.score);
    const m = fc({ gender: "M", spouseGroup: "재성", childGroup: "관성" });
    assert.ok(sc(m, eff({ stemGod: "정관" })).child.score > sc(m, eff({ stemGod: "식신" })).child.score);
    assert.ok(sc(fc(), eff({ relations: [rel("육합", ["hourBranch", "seunBranch"])] })).child.score > sc(fc(), eff()).child.score);
  });
  it("건강: 일지 충·삼형·기신 과다는 점수를 낮춘다", () => {
    const ok = sc(fc(), eff()).health.score;
    assert.ok(sc(fc(), eff({ relations: [rel("육충", ["dayBranch", "seunBranch"])] })).health.score < ok);
    assert.ok(sc(fc(), eff({ relations: [rel("삼형", ["dayBranch", "seunBranch"])] })).health.score < ok);
    assert.ok(sc(fc(), eff({ stemTier: -2, branchTier: -1 })).health.score < ok);
  });
  it("사람: 비겁·천을귀인·년월주 합이 가점", () => {
    const base = sc(fc(), eff({ stemGod: "정관", branchGod: "정관" })).people.score;
    assert.ok(sc(fc(), eff({ stemGod: "비견", branchGod: "겁재" })).people.score > base);
    assert.ok(sc(fc(), eff({ sinsal: [{ name: "천을귀인", basis: "일간", target: "x" }] })).people.score > sc(fc(), eff()).people.score);
    assert.ok(sc(fc(), eff({ relations: [rel("육합", ["monthBranch", "seunBranch"])] })).people.score > sc(fc(), eff()).people.score);
  });
  it("대표 분야는 1~2개이고 둘째는 6.5점 이상일 때만", () => {
    const s = sc(fc(), eff({ stemGod: "정재", branchGod: "정인" }));
    const top = pickTopFields(s);
    assert.ok(top.length >= 1 && top.length <= 2);
    if (top.length === 2) assert.ok(s[top[1]].score >= 6.5);
  });
});

describe("해마다·달마다 점수가 엔진에 붙는다 (2-2·2-3)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    it(`합성 명식 ${i + 1}: 복기·신년 + 이후 3년, 해마다 대표 분야와 판정`, () => {
      const chart = computeChart(input);
      const a = analysisOf(chart);
      const { review, main } = chart.yearRoles;
      assert.deepEqual(a.years.map((y) => y.year), [review, main, main + 1, main + 2, main + 3]);
      for (const y of a.years) {
        assert.ok(y.top.length >= 1 && y.top.length <= 2, String(y.year));
        assert.ok(["기회", "주의", "보통"].includes(y.verdict));
      }
      assert.equal(a.monthFields.length, 24);
      for (const m of a.monthFields) for (const id of FIELD_IDS) assert.ok(m.scores[id].score >= 0 && m.scores[id].score <= 10);
    });
  }
  it("결혼 여부는 엔진 입력의 married로 들어가고, 선택 안 함은 미혼 경로", () => {
    const single = analysisOf(computeChart({ ...BASE, maritalStatus: "single" }));
    const unknown = analysisOf(computeChart({ ...BASE, maritalStatus: "unknown" }));
    const married = analysisOf(computeChart({ ...BASE, maritalStatus: "married" }));
    assert.equal(single.input.married, false);
    assert.equal(unknown.input.married, false);
    assert.equal(married.input.married, true);
    assert.deepEqual(unknown.years.map((y) => y.scores.marriage.score), single.years.map((y) => y.scores.marriage.score));
  });
});

describe("질문 시기·재물 정점 후보는 좋은 달·다지기 달만 (2-3)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    for (const q of Q) {
      it(`합성 ${i + 1} · ${q ?? "질문 없음"}`, () => {
        const chart = computeChart({ ...input, question: q, concern: q ? "방향" : "방향" });
        const months = buildFixedCoreMonths(chart);
        const plan = planQuestionTimingForChart(chart, months, daewoonChangeYms(chart));
        for (const ym of [plan.best, ...plan.second].filter((x): x is string => !!x)) {
          const tag = months.find((m) => m.ym === ym)!.tag;
          assert.ok(isCandidateTag(tag), `${ym} ${tag}`);
        }
        const peak = peakMoneyYmFor(chart, months);
        if (peak) assert.ok(isCandidateTag(months.find((m) => m.ym === peak)!.tag), `peak ${peak}`);
      });
    }
  }
});

describe("시기 배정표 (2-4)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    for (const q of Q) {
      for (const ms of ["single", "married"] as const) {
        it(`합성 ${i + 1} · ${q ?? "질문 없음"} · ${ms}`, () => {
          const chart = computeChart({ ...input, question: q, maritalStatus: ms });
          const plan = buildTimingPlan(chart);
          const main = chart.yearRoles.main;
          // 달 허용 장: 질문이 없으면 복기·신년 + 연애·결혼만
          const monthChapters = Object.entries(plan.chapters).filter(([, v]) => v.months.length > 0).map(([k]) => k);
          const allowed = new Set(["threeYears", "love", "marriage", ...(q ? ["answer", "futureLetters", plan.questionChapter ?? "answer"] : [])]);
          for (const c of monthChapters) assert.ok(allowed.has(c), `${c}에 달이 배정됨`);
          // 편지는 질문 시기 달만, 최대 3
          assert.ok(plan.chapters.futureLetters.months.length <= 3);
          for (const m of plan.chapters.futureLetters.months) assert.ok(plan.questionMonths.includes(m));
          // 연애·결혼 장은 최대 2개, 서로·질문 달과 겹치지 않는다(자기 질문 장은 질문 달 사용)
          const love = plan.chapters.love.months;
          const marriage = plan.chapters.marriage.months;
          assert.ok(love.length <= 2 && marriage.length <= 2);
          assert.equal(love.filter((m) => marriage.includes(m)).length, 0, "연애·결혼 달 중복");
          if (plan.questionChapter !== "love") assert.equal(love.filter((m) => plan.questionMonths.includes(m)).length, 0, "연애 달이 질문 달과 중복");
          if (plan.questionChapter !== "marriage") assert.equal(marriage.filter((m) => plan.questionMonths.includes(m)).length, 0, "결혼 달이 질문 달과 중복");
          // 연애·결혼 장의 달은 신년의 좋은 달·다지기 달
          const months = buildFixedCoreMonths(chart);
          for (const ym of [...love, ...marriage, ...plan.questionMonths]) {
            assert.ok(ym.startsWith(`${main}-`));
            assert.ok(isCandidateTag(months.find((m) => m.ym === ym)!.tag));
          }
          // 질문 분야 장이 아닌 장(내 분야)에는 달이 없다
          for (const c of ["intro", "myeongsik", "daewoon", "health", "money", "career", "people", "gaewoon"] as const) {
            if (c === plan.questionChapter) continue;
            assert.equal(plan.chapters[c].months.length, 0, c);
          }
          // 미래 연도: 장마다 ≤2, 같은 해 ≤3개 장, 전체 ≥6회, 세 해 모두 ≥1
          const future = [main + 1, main + 2, main + 3];
          for (const c of ["money", "career", "love", "marriage", "health", "people"] as const) {
            const ys = plan.chapters[c].futureYears;
            assert.ok(ys.length <= (c === "marriage" && ms === "single" ? 3 : 2), c);
            for (const y of ys) assert.ok(future.includes(y));
          }
          for (const y of future) {
            assert.ok(plan.futureCount[y] <= FUTURE_CHAPTER_CAP, `${y}: ${plan.futureCount[y]}`);
          }
          assert.ok(plan.futureMentions >= 3 && plan.futureMentions <= FUTURE_MIN_MENTIONS + 6, String(plan.futureMentions));
          // 질문 장(answer)은 신호가 약해도 구체적인 답을 내므로 제외한다
          for (const [k, c] of Object.entries(plan.chapters)) if (k !== "answer") for (const p of Object.values(c.futureNotes ?? {})) assert.notEqual(p, "steady");
          // 결혼 여부 분기
          if (ms === "married") {
            assert.equal(plan.marriage.meetYears.length, 0);
            assert.equal(plan.marriage.marryYears.length, 0);
          } else {
            assert.equal(plan.marriage.meetYears.length, 1);
            assert.equal(plan.marriage.marryYears.length, 1);
            assert.equal(plan.marriage.cautionYears.length, 0);
          }
          assert.ok(plan.marriage.childYears.length <= 1);
          for (const y of plan.marriage.childYears) {
            const fut = analysisOf(chart).years.filter((r) => r.year > main);
            assert.ok(y > main && fut.every((r) => r.scores.child.score <= fut.find((x) => x.year === y)!.scores.child.score), "자녀 해는 2028~2030 중 자녀 점수 1위(기준 점수 미달이어도 짚는다)");
          }
          // 편지: 신년 다음 해 대표 분야 1~2개
          assert.equal(plan.letter.year, main + 1);
          assert.ok(plan.letter.fields.length >= 1 && plan.letter.fields.length <= 2);
        });
      }
    }
  }
  it("나이는 코드가 만 나이로 계산한다", () => {
    const chart = computeChart(BASE);
    const starts = new Set(chart.daewoon.map((d) => Number((d.startDate ?? `${d.startYear}`).slice(0, 4))));
    for (const y of [2026, 2030, 2020]) if (!starts.has(y)) assert.equal(ageInYear(chart, y), chart.age + (y - 2026));
    // 대운이 시작되는 해는 대운 목록과 같은 나이
    for (const d of chart.daewoon) assert.equal(ageInYear(chart, Number((d.startDate ?? `${d.startYear}`).slice(0, 4))), d.startAge);
  });
});

describe("개운 이유 (2-6)", () => {
  it("용신 이유는 내 힘의 균형에서 시작하고, 용신 기운이 약하다고 말하지 않는다", () => {
    const weak = yongshinReasonPlain({ stage: "억부", element: "금", strength: "신약", group: "인성" });
    assert.equal(weak, "내 힘이 약해서, 나를 받쳐 주고 채워 줄 쇠 기운이 필요해.");
    assert.ok(!/쇠가 약/.test(weak));
    assert.ok(/내 힘이 넘쳐서/.test(yongshinReasonPlain({ stage: "억부", element: "화", strength: "신강", group: "식상" })));
    assert.ok(/계절/.test(yongshinReasonPlain({ stage: "조후", element: "수", strength: "신약", group: null })));
    assert.ok(/한쪽으로 크게 쏠려/.test(yongshinReasonPlain({ stage: "종강", element: "목", strength: "신강", group: null })));
  });
  it("엔진이 만든 개운 근거와 chart.usefulElementReason이 같은 문장을 쓴다", () => {
    const chart = computeChart(BASE);
    const ev = analysisOf(chart).evidenceIndex["yongshin"];
    assert.equal(ev.plain, chart.usefulElementReason.plainReason);
    assert.ok(!/가장 필요한 기운은/.test(ev.plain));
  });
});
