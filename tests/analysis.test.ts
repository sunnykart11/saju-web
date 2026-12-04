import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeChart } from "../src/lib/saju/analysis/index.ts";
import { analyzeGyeok, analyzeStrength, buildPositions } from "../src/lib/saju/analysis/core.ts";
import { findRelations } from "../src/lib/saju/analysis/relations.ts";
import { findSinsal } from "../src/lib/saju/analysis/sinsal.ts";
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

const br = (chars: string): Item[] => [...chars].map((c, i) => ({ slot: `s${i}`, src: (["year", "month", "day", "hour"] as const)[i % 4], char: c, type: "branch" as const }));
const st = (chars: string): Item[] => [...chars].map((c, i) => ({ slot: `t${i}`, src: (["year", "month", "day", "hour"] as const)[i % 4], char: c, type: "stem" as const }));
const kinds = (items: Item[]) => findRelations(items).map((r) => r.kind);

describe("합·충·형 계산", () => {
  it("육충·삼형·상형·자형", () => {
    assert.ok(kinds(br("子午")).includes("육충"));
    assert.ok(kinds(br("寅巳申")).includes("삼형"));
    assert.ok(!kinds(br("寅巳申")).includes("형(일부)"), "삼형이 완성되면 일부 형은 따로 내지 않는다");
    assert.ok(kinds(br("寅巳")).includes("형(일부)"));
    assert.ok(kinds(br("丑戌未")).includes("삼형"));
    assert.ok(kinds(br("子卯")).includes("상형"));
    assert.ok(kinds(br("午午")).includes("자형"));
    assert.ok(!kinds(br("子子")).includes("자형"), "자형은 辰午酉亥만");
  });
  it("육합·삼합·반합·방합", () => {
    assert.ok(kinds(br("子丑")).includes("육합"));
    assert.ok(kinds(br("申子辰")).includes("삼합"));
    assert.ok(kinds(br("申子")).includes("반합"), "생지+왕지");
    assert.ok(kinds(br("子辰")).includes("반합"), "왕지+묘지");
    assert.ok(!kinds(br("申辰")).includes("반합"), "생지+묘지는 반합으로 세지 않는다");
    assert.ok(kinds(br("寅卯辰")).includes("방합"));
    assert.ok(!kinds(br("寅卯")).includes("방합"), "방합은 셋이 모여야");
  });
  it("천간합·천간충", () => {
    assert.ok(kinds(st("甲己")).includes("천간합"));
    assert.ok(kinds(st("甲庚")).includes("천간충"));
    assert.ok(!kinds(st("甲甲")).includes("천간충"));
  });
  it("파·해는 계산하되 본문 미사용 표시", () => {
    const rels = findRelations(br("子酉"));
    assert.equal(rels.find((r) => r.kind === "파")?.bodyUse, false);
    assert.equal(findRelations(br("子未")).find((r) => r.kind === "해")?.bodyUse, false);
  });
  it("자리 기록: 어느 자리끼리인지 남는다", () => {
    const r = findRelations(br("子午")).find((x) => x.kind === "육충")!;
    assert.deepEqual(r.items.map((i) => i.src), ["year", "month"]);
  });
});

describe("신살 기준", () => {
  it("일지 기준과 년지 기준을 모두 계산하고 기준을 기록한다", () => {
    // 일지 午(寅午戌 → 역마 申, 도화 卯, 화개 戌), 년지 亥(亥卯未 → 역마 巳, 도화 子, 화개 未)
    const input = chart(["乙", "亥"], ["己", "卯"], ["丙", "午"], ["甲", "申"]);
    const hits = findSinsal(buildPositions(input));
    const has = (name: string, basis: string) => hits.some((h) => h.name === name && h.basis === basis);
    assert.ok(has("도화", "일지"), "일지 午 → 도화 卯(월지)");
    assert.ok(has("역마", "일지"), "일지 午 → 역마 申(시지)");
    assert.ok(!has("도화", "년지"), "년지 亥 → 도화 子는 없다");
  });
  it("천을귀인·문창귀인은 일간 기준", () => {
    // 일간 甲 → 천을귀인 丑·未, 문창귀인 巳
    const input = chart(["己", "丑"], ["丁", "巳"], ["甲", "子"], ["庚", "午"]);
    const hits = findSinsal(buildPositions(input));
    assert.ok(hits.some((h) => h.name === "천을귀인" && h.basis === "일간" && h.target === "丑"));
    assert.ok(hits.some((h) => h.name === "문창귀인" && h.target === "巳"));
  });
  it("양인은 양간만, 괴강은 일주 기준 · 둘 다 조건부", () => {
    const yangin = findSinsal(buildPositions(chart(["乙", "卯"], ["丁", "亥"], ["甲", "子"], ["丙", "寅"])));
    assert.ok(yangin.some((h) => h.name === "양인" && h.conditional));
    const eum = findSinsal(buildPositions(chart(["乙", "卯"], ["丁", "亥"], ["乙", "亥"], ["丙", "寅"])));
    assert.ok(!eum.some((h) => h.name === "양인"), "음간은 양인을 쓰지 않는다");
    const goegang = findSinsal(buildPositions(chart(["乙", "卯"], ["丁", "亥"], ["庚", "辰"], ["丙", "寅"])));
    assert.ok(goegang.some((h) => h.name === "괴강" && h.basis === "일주"));
  });
  it("백호·공망은 계산하지 않는다", () => {
    const names = new Set(findSinsal(buildPositions(chart(["甲", "辰"], ["丙", "寅"], ["庚", "戌"], ["戊", "子"]))).map((h) => h.name as string));
    assert.ok(!names.has("백호") && !names.has("공망"));
  });
});

describe("강약·격", () => {
  it("득령·득지·득세로 신강/신약을 정한다", () => {
    const strong = analyzeStrength(chart(["甲", "寅"], ["乙", "卯"], ["甲", "寅"], ["甲", "子"]), buildPositions(chart(["甲", "寅"], ["乙", "卯"], ["甲", "寅"], ["甲", "子"])));
    assert.equal(strong.verdict, "신강");
    assert.ok(strong.deukryeong && strong.deukji && strong.points >= 3);
    const weakIn = chart(["庚", "申"], ["辛", "酉"], ["甲", "申"], ["庚", "午"]);
    assert.equal(analyzeStrength(weakIn, buildPositions(weakIn)).verdict, "신약");
  });
  it("용신·희신·기신 등급이 오행마다 붙는다", () => {
    const input = chart(["庚", "申"], ["辛", "酉"], ["甲", "申"], ["庚", "午"]);
    const y = analyzeStrength(input, buildPositions(input)).yongshin;
    assert.equal(y.tier[y.element], 2);
    assert.ok(Object.values(y.tier).includes(-2));
  });
  it("조후: 여름에 불이 많으면 물이 용신", () => {
    const input = chart(["丙", "午"], ["丁", "巳"], ["丙", "申"], ["丙", "午"]);
    const y = analyzeStrength(input, buildPositions(input)).yongshin;
    assert.equal(y.stage, "조후");
    assert.equal(y.element, "수");
  });
  it("격: 투출한 지장간을 우선하고, 없으면 월지 본기", () => {
    // 월지 寅(여기 戊·중기 丙·본기 甲), 일간 戊 → 甲=편관
    const noReveal = chart(["癸", "亥"], ["己", "寅"], ["戊", "午"], null);
    assert.equal(analyzeGyeok(noReveal, buildPositions(noReveal)).name, "편관격");
    // 丙이 천간에 투출 → 중기 丙(편인)이 격
    const reveal = chart(["丙", "子"], ["己", "寅"], ["戊", "午"], null);
    assert.equal(analyzeGyeok(reveal, buildPositions(reveal)).name, "편인격");
    // 월지 본기가 비견이면 건록격
    const rok = chart(["癸", "亥"], ["癸", "子"], ["癸", "丑"], null);
    assert.equal(analyzeGyeok(rok, buildPositions(rok)).name, "건록격");
  });
});

describe("십신 구조", () => {
  const names = (input: AnalysisInput) => analyzeChart(input).structures.map((s) => s.key.replace("structure:", ""));
  it("관살혼잡·식신제살·상관견관", () => {
    // 일간 甲: 庚=편관 辛=정관 丙=식신 丁=상관
    assert.ok(names(chart(["庚", "子"], ["辛", "酉"], ["甲", "午"], ["丙", "寅"])).includes("관살혼잡"));
    assert.ok(names(chart(["庚", "子"], ["辛", "酉"], ["甲", "午"], ["丙", "寅"])).includes("식신제살"));
    assert.ok(names(chart(["丁", "亥"], ["辛", "酉"], ["甲", "子"], null)).includes("상관견관"));
  });
  it("재다신약·비겁쟁재", () => {
    assert.ok(names(chart(["戊", "辰"], ["己", "未"], ["甲", "戌"], ["戊", "辰"])).includes("재다신약"));
    assert.ok(names(chart(["甲", "寅"], ["乙", "卯"], ["甲", "寅"], ["己", "巳"])).includes("비겁쟁재"));
  });
  it("인성 과다, 특정 십신 없음", () => {
    const n = names(chart(["壬", "子"], ["癸", "亥"], ["甲", "子"], ["壬", "酉"]));
    assert.ok(n.includes("인성 과다"));
    assert.ok(n.includes("식상 없음"), "火가 어디에도 없으면 재주 기운 없음");
    assert.ok(n.includes("재성 숨음"), "亥 속 戊만 있으면 돈 기운은 속에만 있다");
  });
  it("관인상생·살인상생은 책임 기운 종류로 가른다", () => {
    // 일간 甲: 辛=정관, 癸=정인
    assert.ok(names(chart(["癸", "亥"], ["辛", "酉"], ["甲", "子"], ["癸", "酉"])).includes("관인상생"));
    // 庚=편관, 壬=편인
    assert.ok(names(chart(["壬", "子"], ["庚", "申"], ["甲", "子"], ["庚", "午"])).includes("살인상생"));
  });
});

describe("모든 근거는 고객이 읽을 수 있는 말", () => {
  const FORBIDDEN = ["비견", "겁재", "식신", "상관", "편재", "정재", "편관", "정관", "편인", "정인", "일간", "용신", "원국", "백호", "공망", "삼형", "삼합", "육합", "반합", "방합", "재다신약", "관인상생", "살인상생", "식상생재", "관살혼잡", "비겁쟁재"];
  const a = analyzeChart(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"], "F", { monthly: [{ ym: "2027-01", stem: "癸", branch: "丑" }] }));
  it("plain에 전문 용어·한자 오행 표기가 없다", () => {
    for (const e of Object.values(a.evidenceIndex)) {
      for (const w of FORBIDDEN) assert.ok(!e.plain.includes(w), `${e.key}: ${w}`);
      assert.ok(!/[木火土金水]/.test(e.plain), `${e.key}: 한자 오행`);
    }
  });
  it("근거 하나를 주재료로 쓰는 장은 최대 2개", () => {
    for (const e of Object.values(a.evidenceIndex)) assert.ok(e.chapters.length >= 1 && e.chapters.length <= 2, e.key);
  });
});

describe("장별 배정", () => {
  it("분야 장마다 다른 장과 겹치지 않는 근거가 3개 이상(시주 모름 포함)", () => {
    const hourKnown = analyzeChart(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"]));
    const noHour = analyzeChart(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], null, "M"));
    for (const a of [hourKnown, noHour]) {
      for (const ch of ["money", "career", "love", "marriage", "health", "people", "gaewoon", "myeongsik"] as const) {
        const own = Object.values(a.evidenceIndex).filter((e) => e.chapters.length === 1 && e.chapters[0] === ch);
        assert.ok(own.length >= 3, `${ch}: 단독 근거 ${own.length}개`);
      }
    }
  });
  it("연애와 결혼은 같은 근거를 주재료로 쓰지 않는다", () => {
    const a = analyzeChart(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"]));
    const love = new Set(a.chapterPlan.love);
    for (const k of a.chapterPlan.marriage) assert.ok(!love.has(k), k);
  });
  it("같은 과거 연도는 최대 2개 장", () => {
    const a = analyzeChart(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"]));
    for (const e of a.pastYears) assert.ok(e.chapters.length <= 2);
  });
});

describe("운의 작용", () => {
  const input = chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"], "F", {
    daewoon: [
      { stem: "癸", branch: "酉", startYear: 2003 },
      { stem: "壬", branch: "申", startYear: 2013 },
      { stem: "辛", branch: "未", startYear: 2023 },
    ],
    monthly: Array.from({ length: 12 }, (_, i) => ({ ym: `2027-${String(i + 1).padStart(2, "0")}`, stem: "甲", branch: "子丑寅卯辰巳午未申酉戌亥"[(i + 2) % 12] })),
  });
  const a = analyzeChart(input);
  it("월운 점수는 3~15 안, 모든 달이 계산된다", () => {
    assert.equal(a.wolun.length, 12);
    for (const w of a.wolun) assert.ok(w.raw >= 3 && w.raw <= 15);
  });
  it("세운은 과거 15년 + 리포트 2년", () => {
    assert.equal(a.seun.length, 15 + 2);
    assert.equal(a.seun[0].id, "seun:2011");
    assert.equal(a.seun.at(-1)!.id, "seun:2027");
  });
  it("대운 전부에 십신·용신 등급·관계가 붙는다", () => {
    assert.equal(a.daeun.length, 3);
    for (const d of a.daeun) assert.ok(d.stemGod && d.branchGod && typeof d.stemTier === "number");
  });
  it("일지를 치는 세운은 일지 충으로 잡힌다", () => {
    const y2019 = a.seun.find((s) => s.id === "seun:2019")!;
    assert.ok(y2019.relations.some((r) => r.kind === "육충" && r.items.some((i) => i.slot === "dayBranch")));
    assert.ok(y2019.palaces.includes("day"));
  });
});

/**
 * 과거 연도 회귀 테스트 — 8글자와 성별만 쓴다. 이름·생년월일·그해 일어난 일은 적지 않는다.
 * 확인하는 것은 연도 순위뿐이다.
 */
describe("과거 연도 스캔 순위", () => {
  const a = analyzeChart(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"], "F"));
  it("2019·2022·2024가 상위 3위 안에 든다", () => {
    const top3 = a.pastScan.slice(0, 3).map((s) => s.year);
    for (const y of [2019, 2022, 2024]) assert.ok(top3.includes(y), `상위 3위: ${top3.join(",")}`);
  });
  it("창은 복기 연도 바로 앞 15년이다", () => {
    const years = a.pastScan.map((s) => s.year);
    assert.equal(Math.min(...years), 2011);
    assert.equal(Math.max(...years), 2025);
  });
  it("최소 4점 이상만 뽑고 최대 4개, 첫 해에만 첫마디 배정", () => {
    assert.ok(a.pastYears.length <= 4);
    assert.ok(a.pastYears.length >= 2);
    for (const e of a.pastYears) {
      assert.match(e.plain, /무렵.*있었다면, 그건 그해 흐름이/);
      assert.ok(!/몸을 돌봐|건강|아팠|앓/.test(e.plain), e.plain);
    }
    assert.ok(a.pastYears[0].chapters.includes("intro"));
    for (const e of a.pastYears.slice(1)) assert.ok(!e.chapters.includes("intro"));
  });
  it("점수 규칙: 일지 충은 4점, 역마 글자는 2점이 가산된다", () => {
    const s2019 = a.pastScan.find((s) => s.year === 2019)!;
    assert.ok(s2019.signals.some((x) => x.code === "충:day" && x.points === 4));
    const nothing = analyzeChart(chart(["甲", "子"], ["丙", "寅"], ["戊", "辰"], null)).pastScan;
    assert.ok(nothing.every((s) => s.score >= 0));
  });
  it("해당 없으면 쓰지 않는다(4점 미만은 뽑지 않음)", () => {
    for (const e of a.pastYears) {
      const y = Number(e.key.slice(5));
      assert.ok(a.pastScan.find((s) => s.year === y)!.score >= 4);
    }
  });
  it("건강 표현은 과거 '돌봐야 할 일' 수준에서 멈춘다", () => {
    for (const e of a.pastYears) for (const w of ["수술", "암", "질병", "사고", "입원"]) assert.ok(!e.plain.includes(w));
  });
});
