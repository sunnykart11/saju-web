import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeChart } from "../src/lib/saju/analysis/index.ts";
import { assignMonthTags } from "../src/lib/saju/analysis/month-tags.ts";
import { findParticleMismatches, particleBase, withCopula, withJosa } from "../src/lib/saju/analysis/josa.ts";
import { findRelations, judgeRel } from "../src/lib/saju/analysis/relations.ts";
import { monthGanzhi } from "../src/lib/saju/analysis/tables.ts";
import type { AnalysisInput, Item } from "../src/lib/saju/analysis/types.ts";

type P = [string, string];
function chart(y: P, m: P, d: P, h: P | null, gender: "M" | "F" = "F", extra: Partial<AnalysisInput> = {}): AnalysisInput {
  return {
    gender,
    pillars: {
      year: { stem: y[0], branch: y[1] },
      month: { stem: m[0], branch: m[1] },
      day: { stem: d[0], branch: d[1] },
      hour: h ? { stem: h[0], branch: h[1] } : null,
    },
    reviewYear: 2026,
    mainYear: 2027,
    ...extra,
  };
}
const SAMPLE = chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"], "F", {
  birthYear: 1994,
  currentDaewoonIndex: 2,
  daewoon: [
    { stem: "癸", branch: "酉", startYear: 2003, startAge: 8 },
    { stem: "壬", branch: "申", startYear: 2013, startAge: 18 },
    { stem: "辛", branch: "未", startYear: 2023, startAge: 28 },
    { stem: "庚", branch: "午", startYear: 2033, startAge: 38 },
  ],
});
const A = analyzeChart(SAMPLE);
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);

describe("조사", () => {
  it("괄호·따옴표 설명은 걷고 본말 받침으로 고른다", () => {
    assert.equal(particleBase("나와 같은 힘(내 편이자 경쟁자)"), "나와 같은 힘");
    assert.equal(withJosa("나와 같은 힘(내 편이자 경쟁자)", "은"), "나와 같은 힘(내 편이자 경쟁자)은");
    assert.equal(withJosa("'꾸준히 쌓는 돈'", "이"), "'꾸준히 쌓는 돈'이");
    assert.equal(withJosa("'안정적으로 받는 도움'", "과"), "'안정적으로 받는 도움'과");
    assert.equal(withJosa("대운", "과"), "대운과");
    assert.equal(withCopula("쇠"), "쇠야");
    assert.equal(withCopula("물"), "물이야");
  });
  it("엔진이 만든 모든 문장에 어긋난 조사가 없다", () => {
    const bad: string[] = [];
    for (const e of Object.values(A.evidenceIndex)) for (const m of findParticleMismatches(e.plain)) bad.push(`${e.key}: ${m}`);
    assert.deepEqual(bad, []);
  });
  it("알려진 깨진 표기가 없다", () => {
    for (const e of Object.values(A.evidenceIndex)) {
      for (const w of ["쇠이야", "대운와", "대운이 ", "힘(내 편이자 경쟁자)는"]) assert.ok(!e.plain.includes(w) || w === "대운이 ", `${e.key}: ${w}`);
    }
  });
});

describe("대운 문구", () => {
  it("지금 지나는 대운만 그렇게 부르고 나머지는 그 대운", () => {
    const texts = A.daeun.map((d) => A.evidenceIndex[`daeun:${d.index}`].plain);
    texts.forEach((t, i) => {
      if (i === 2) assert.ok(!t.includes("그 대운"));
      else assert.ok(!t.includes("지금 지나는 대운"), `${i}: ${t}`);
    });
  });
  it("대운은 앞 8개까지만", () => {
    const many = analyzeChart({ ...SAMPLE, daewoon: Array.from({ length: 10 }, (_, i) => ({ stem: "癸", branch: "酉", startYear: 2003 + i * 10 })) });
    assert.equal(many.daeun.length, 8);
  });
});

describe("희기 판정", () => {
  const it2 = (slot: string, char: string, type: "stem" | "branch", src: "year" | "month" | "day" | "hour"): Item => ({ slot, src, char, type });
  it("용신 쪽 글자가 기신 쪽을 누르는 충은 이로움(상관패인)", () => {
    const rel = findRelations([it2("monthStem", "甲", "stem", "month"), it2("hourStem", "庚", "stem", "hour")]).find((r) => r.kind === "천간충")!;
    const tier = A.strength.yongshin.tier;
    const j = judgeRel(rel, { dayStem: "癸", tier });
    assert.equal(j.verdict, "이로움");
    assert.equal(j.tag, "식상패인");
    assert.deepEqual(j.good, ["hourStem"]);
    assert.deepEqual(j.bad, ["monthStem"]);
  });
  it("반대로 기신 쪽이 용신 쪽을 치면 해로움", () => {
    const rel = findRelations([it2("monthStem", "甲", "stem", "month"), it2("hourStem", "庚", "stem", "hour")]).find((r) => r.kind === "천간충")!;
    const flipped: Record<string, number> = { 목: 2, 화: 0, 토: 0, 금: -2, 수: 0 };
    assert.equal(judgeRel(rel, { dayStem: "癸", tier: flipped as never }).verdict, "해로움");
  });
  it("인간관계 장에 엇갈림 해석이 없다(상관패인으로 읽힌다)", () => {
    const keys = A.chapterPlan.people.map((k) => A.evidenceIndex[k]);
    for (const e of keys) assert.ok(!e.plain.includes("엇갈리기 쉬워"), e.key);
  });
});

describe("거리 가중과 복합 근거", () => {
  it("떨어진 자리(월-시)는 붙은 자리보다 강도가 한 단계 낮다", () => {
    const near = analyzeChart(chart(["甲", "子"], ["庚", "午"], ["癸", "巳"], ["丁", "卯"])); // 년-월 지지 충(붙음)
    const far = analyzeChart(chart(["甲", "子"], ["乙", "巳"], ["癸", "丑"], ["丁", "午"])); // 년-시 지지 충(떨어짐)
    const s = (a: typeof near, kind: string) => a.relations.evidence.find((e) => e.key.startsWith(`rel:${kind}`))!.strength;
    assert.ok(s(near, "육충") > s(far, "육충"));
  });
  it("같은 두 글자의 합+형(巳申)은 복합 근거 하나, 결혼 주재료·연애/건강 보조", () => {
    const composite = A.relations.evidence.filter((e) => e.key.startsWith("rel:합형"));
    assert.equal(composite.length, 1);
    assert.deepEqual(composite[0].chapters.slice(0, 1), ["marriage"]);
    assert.deepEqual(composite[0].assist, ["love", "health"]);
    assert.ok(composite[0].plain.includes("끌림과 마찰"));
    assert.ok(!A.relations.evidence.some((e) => e.key.startsWith("rel:육합") || e.key.startsWith("rel:형(일부)")));
    assert.ok(A.assistPlan.love.includes(composite[0].key));
    assert.ok(!A.chapterPlan.love.includes(composite[0].key));
  });
});

describe("같은 기둥이 두 번", () => {
  it("년주=월주면 궁위·사회 문장을 합치고 독립 근거를 만든다", () => {
    assert.ok(A.evidenceIndex["samepillar:year+month"]);
    assert.ok(A.evidenceIndex["palace:year+month"]);
    assert.ok(!A.evidenceIndex["palace:year"] && !A.evidenceIndex["palace:month"]);
    assert.ok(A.evidenceIndex["social:year+month"]);
    assert.match(A.evidenceIndex["samepillar:year+month"].plain, /어릴 때 몸에 밴 성향이 사회생활까지 그대로 이어져/);
  });
});

describe("장 배정 한도", () => {
  it("한 근거를 주재료로 쓰는 장은 첫마디까지 포함해 최대 2개", () => {
    const count: Record<string, number> = {};
    for (const keys of Object.values(A.chapterPlan)) for (const k of keys) count[k] = (count[k] ?? 0) + 1;
    for (const [k, n] of Object.entries(count)) assert.ok(n <= 2, `${k}: ${n}개 장`);
  });
  it("첫마디는 근거 3개 + 과거 연도 1개", () => {
    assert.equal(A.chapterPlan.intro.length, 4);
    assert.ok(A.chapterPlan.intro.some((k) => k.startsWith("past:")));
  });
});

describe("쉬운 말 층: 반복 문장", () => {
  const all = Object.values(A.evidenceIndex).flatMap((e) => sentences(e.plain));
  it("같은 문장이 사주 하나 안에서 3번 넘게 나오지 않는다", () => {
    const n = new Map<string, number>();
    for (const s of all) n.set(s, (n.get(s) ?? 0) + 1);
    const over = [...n].filter(([, c]) => c > 3);
    assert.deepEqual(over, []);
  });
  it("관계 근거는 두 글자의 십신 이름(쉬운 말)과 궁위를 모두 담는다", () => {
    const e = A.evidenceIndex[Object.keys(A.evidenceIndex).find((k) => k.startsWith("rel:합형"))!];
    assert.match(e.plain, /속마음 자리의 '꾸준히 쌓는 돈'/);
    assert.match(e.plain, /말년 자리의 '안정적으로 받는 도움'/);
    assert.match(e.plain, /현실 문제와 기대/);
  });
});

describe("건강: 오행", () => {
  it("겉 글자 동률을 처리하고 지장간 가중 기준 가장 약한 기운을 주재료로 쓴다", () => {
    const ov = A.evidenceIndex["element:overview"];
    assert.match(ov.plain, /나무·흙·쇠 기운이 2글자씩으로 가장 많아/);
    assert.ok(!ov.plain.includes("나무 기운이 가장 많고"));
    const weakest = Object.keys(A.evidenceIndex).filter((k) => k.startsWith("element:weakest:"));
    assert.deepEqual(weakest, ["element:weakest:수"]);
    assert.equal(A.evidenceIndex[weakest[0]].chapters[0], "health");
    assert.equal(A.evidenceIndex[weakest[0]].strength, 3);
  });
});

describe("세운·월운도 부분 형을 본다", () => {
  it("2027 丁未(未↔원국 戌)에 형이 나온다", () => {
    const w = A.wolun.find((x) => x.id === "wolun:2027-07")!;
    assert.equal(`${w.stem}${w.branch}`, "丁未");
    assert.ok(w.relations.some((r) => r.kind === "형(일부)"));
  });
  it("대운 교체가 아닌 세운에서도 같은 판정 함수를 쓴다", () => {
    const y = A.seun.find((x) => x.id === "seun:2021")!; // 辛丑: 丑↔원국 戌
    assert.ok(y.relations.some((r) => r.kind === "형(일부)"));
  });
});

describe("과거 연도: 동점과 나이", () => {
  it("동점이면 가장 센 단일 신호가 먼저(삼형 완성 4 > 월지 충 3)", () => {
    const rank = A.pastScan.map((s) => s.year);
    const s22 = A.pastScan.find((s) => s.year === 2022)!;
    const s24 = A.pastScan.find((s) => s.year === 2024)!;
    assert.equal(s22.score, s24.score);
    assert.ok(s22.maxSignal > s24.maxSignal);
    assert.ok(rank.indexOf(2022) < rank.indexOf(2024));
  });
  it("만 22세 미만 해는 일→학업·진로, 돈→집안 형편 말을 쓴다", () => {
    const young = A.pastYears.find((e) => e.key === "past:2012");
    assert.ok(young, "2012가 뽑힌다");
    assert.match(young!.plain, /학업이나 진로/);
    assert.ok(!young!.plain.includes("일·직장"));
    const adult = A.pastYears.find((e) => e.key === "past:2024")!;
    assert.match(adult.plain, /일·직장/);
  });
});

describe("월운: 변동 강도와 상대 순위 달 이름", () => {
  it("월건 계산이 월운 입력과 같다(2026-01 己丑, 2026-02 庚寅)", () => {
    assert.deepEqual(monthGanzhi(2026, 1), { stem: "己", branch: "丑" });
    assert.deepEqual(monthGanzhi(2026, 2), { stem: "庚", branch: "寅" });
  });
  it("일지 충·삼형 완성 달은 움직임 큰 달이고 별점이 3을 넘지 않는다", () => {
    const moving = A.monthTags.filter((t) => t.moving);
    assert.ok(moving.length >= 2);
    for (const t of moving) assert.ok(t.star <= 3, `${t.ym}: ${t.star}`);
    const nov = A.monthTags.find((t) => t.ym === "2027-11")!; // 辛亥: 일지 충
    assert.ok(nov.moving && nov.star <= 3);
    const feb = A.monthTags.find((t) => t.ym === "2026-02")!; // 庚寅: 삼형 완성
    assert.ok(feb.moving);
    assert.ok(feb.tag !== "휴식" || feb.star <= 3);
  });
  it("달 이름은 24개월 상대 순위(좋은 25·다지기 25·쉬어 30·조심 20%), 상한이 우선", () => {
    const base = A.monthTags;
    assert.equal(base.length, 24);
    const label = (t: string) => (["기회", "재물", "귀인", "연애"].includes(t) ? "좋은" : t === "다지기" ? "다지기" : t === "휴식" ? "쉬어" : "조심");
    const c: Record<string, number> = {};
    for (const t of base) c[label(t.tag)] = (c[label(t.tag)] ?? 0) + 1;
    const capped = base.filter((t) => t.capped).length;
    assert.equal((c["좋은"] ?? 0) + capped, 6);
    assert.equal((c["다지기"] ?? 0) - capped, 6);
    assert.equal(c["쉬어"], 7);
    assert.equal(c["조심"], 5);
  });
  it("assignMonthTags: 같은 점수면 조용한 달이 먼저", () => {
    const rows = assignMonthTags([
      { ym: "2027-01", raw: 9, volatility: 4, moving: true },
      { ym: "2027-02", raw: 9, volatility: 0, moving: false },
      { ym: "2027-03", raw: 5, volatility: 0, moving: false },
      { ym: "2027-04", raw: 4, volatility: 0, moving: false },
    ]);
    assert.equal(rows[1].rank, 1);
    assert.equal(rows[0].rank, 2);
  });
  it("신약이어도 쉬어 가는 달이 30%를 넘지 않는다", () => {
    const rest = A.monthTags.filter((t) => t.tag === "휴식").length;
    assert.ok(rest <= 8);
  });
});
