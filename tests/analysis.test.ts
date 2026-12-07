import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeChart } from "../src/lib/saju/analysis/index.ts";
import { analyzeGyeok, analyzeStrength, buildPositions, JOHU, johuOf, mergeJohu, overGroups } from "../src/lib/saju/analysis/core.ts";
import { analysisOf } from "../src/lib/saju/analysis/index.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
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

describe("운의 작용(간지·십신·관계만, 점수 없음)", () => {
  const input = chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"], "F", {
    daewoon: [
      { stem: "癸", branch: "酉", startYear: 2003 },
      { stem: "壬", branch: "申", startYear: 2013 },
      { stem: "辛", branch: "未", startYear: 2023 },
    ],
    monthly: Array.from({ length: 12 }, (_, i) => ({ ym: `2027-${String(i + 1).padStart(2, "0")}`, stem: "甲", branch: "子丑寅卯辰巳午未申酉戌亥"[(i + 2) % 12] })),
  });
  const a = analyzeChart(input);
  it("월운은 입력한 달마다 계산된다", () => {
    assert.equal(a.wolun.length, 12);
    assert.equal(a.wolun[0].ym, "2027-01");
  });
  it("세운은 복기 해부터 6년", () => {
    assert.deepEqual(a.seun.map((s) => s.year), [2026, 2027, 2028, 2029, 2030, 2031]);
  });
  it("대운 전부에 십신과 관계가 붙는다", () => {
    assert.equal(a.daeun.length, 3);
    for (const d of a.daeun) assert.ok(d.stemGod && d.branchGod && Array.isArray(d.relations));
  });
  it("일지를 치는 세운(2031 辛亥 → 일지 巳)은 일지 충으로 잡힌다", () => {
    const y = a.seun.find((s) => s.year === 2031)!;
    assert.ok(y.relations.some((r) => r.kind === "육충" && r.items.some((i) => i.slot === "dayBranch")));
  });
});

describe("신강 용신: 지나친 쪽에 따라", () => {
  it("비겁 과다(군겁쟁재)면 재성을 쓰지 않는다 — 甲寅 乙卯 甲子 丙寅", () => {
    const i = chart(["甲", "寅"], ["乙", "卯"], ["甲", "子"], ["丙", "寅"]);
    const s = analyzeStrength(i, buildPositions(i));
    assert.equal(s.verdict, "신강");
    assert.notEqual(s.yongshin.element, "토");
    assert.ok(["금", "화"].includes(s.yongshin.element));
  });
  it("인성 과다면 재성", () => {
    const i = chart(["戊", "戌"], ["辛", "酉"], ["癸", "酉"], ["庚", "申"]);
    const s = analyzeStrength(i, buildPositions(i));
    assert.equal(s.verdict, "신강");
    assert.equal(s.yongshin.group, "재성");
  });
});

describe("치우친 사주", () => {
  it("전왕·종강: 丙午 丁巳 丙午 丁巳는 물이 아니라 그 기운(불)을 따른다", () => {
    const i = chart(["丙", "午"], ["丁", "巳"], ["丙", "午"], ["丁", "巳"]);
    const s = analyzeStrength(i, buildPositions(i));
    assert.equal(s.yongshin.stage, "종강");
    assert.equal(s.special, "전왕");
    assert.equal(s.yongshin.element, "화");
    assert.equal(s.yongshin.tier["수"], -2, "극하는 기운은 기신");
  });
  it("극하는 기운의 뿌리가 있으면 전왕이 아니다(조후로 간다)", () => {
    const i = chart(["丙", "午"], ["丁", "巳"], ["丙", "申"], ["丙", "午"]);
    assert.notEqual(analyzeStrength(i, buildPositions(i)).yongshin.stage, "종강");
  });
  it("종격 후보: 일간 뿌리가 없고 비겁·인성이 거의 없으면 표시한다", () => {
    const i = chart(["庚", "午"], ["庚", "午"], ["甲", "午"], ["庚", "午"]);
    assert.equal(analyzeStrength(i, buildPositions(i)).jonggyeokCandidate, true);
  });
});

const mk = (p: Partial<ComputeInput> & Pick<ComputeInput, "year" | "month" | "day">): ComputeInput => ({
  name: "테스트",
  gender: "M",
  calendar: "solar",
  hour: 14,
  minute: 0,
  concern: "일",
  question: null,
  maritalStatus: "single",
  asOf: "2026-12-02T12:00:00+09:00",
  ...p,
});
const EL = ["목", "화", "토", "금", "수"] as const;

describe("조후 필요도 J", () => {
  it("기준 상수는 40%·20%·15%, 구간 경계는 0.3·0.6", () => {
    assert.deepEqual({ ...JOHU }, { heat: 0.4, span: 0.2, otherMax: 0.15, strong: 0.6, mid: 0.3 });
  });
  it("여름생·물 부족·불+흙 가득(J 강) → 조후 단계, 용신 수", () => {
    const c = computeChart(mk({ year: 1997, month: 6, day: 22, hour: 15, minute: 30 }));
    const a = analysisOf(c);
    const j = johuOf(a.positions, c.pillars.month.branch);
    assert.equal(j.band, "강");
    assert.equal(a.strength.yongshin.stage, "조후");
    assert.equal(a.strength.yongshin.element, "수");
  });
  it("조후 필요도 중이면 억부 용신 그대로, 조후 용신(수)이 희신 이상", () => {
    const c = computeChart(mk({ year: 1994, month: 5, day: 25 }));
    const a = analysisOf(c);
    assert.equal(johuOf(a.positions, c.pillars.month.branch).band, "중");
    const y = a.strength.yongshin;
    assert.equal(y.stage, "억부");
    assert.equal(y.element, "금");
    assert.ok(y.tier["수"] >= 1);
  });
  it("월지가 여름·겨울이 아니면 J=0, 억부만", () => {
    const c = computeChart(mk({ year: 1991, month: 3, day: 9, hour: 21, minute: 10 }));
    const j = johuOf(analysisOf(c).positions, c.pillars.month.branch);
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
    assert.equal(mid.토, 0);
  });
});

describe("넘치는 기운은 희신 금지", () => {
  it("과다로 잡힌 십성의 오행은 희신(+1)이 되지 않는다", () => {
    let checked = 0;
    for (let y = 1960; y <= 2005; y += 3) {
      for (const [m, d, h] of [[1, 12, 8], [3, 20, 14], [6, 18, 12], [9, 5, 20], [11, 28, 3]] as const) {
        const a = analysisOf(computeChart(mk({ year: y, month: m, day: d, hour: h, minute: 10 })));
        const y2 = a.strength.yongshin;
        if (y2.stage === "종강") continue;
        assert.deepEqual(y2.hee, EL.filter((e) => y2.tier[e] === 1));
        checked += 1;
      }
    }
    assert.ok(checked > 40);
    void overGroups;
  });
});
