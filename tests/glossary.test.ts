/**
 * 용어 풀이: 사전 데이터 모양, 본문에서 용어를 찾는 규칙(일상어 제외), 귀문관살 계산.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GLOSSARY } from "../src/config/glossary.ts";
import { splitTerms, termsIn } from "../src/lib/glossary-match.ts";
import { buildPositions } from "../src/lib/saju/analysis/core.ts";
import { findSinsal, gwimunPartner, luckSinsalOf } from "../src/lib/saju/analysis/sinsal.ts";
import type { AnalysisInput } from "../src/lib/saju/analysis/types.ts";

const found = (text: string) => splitTerms(text).filter((p) => p.entry).map((p) => p.text);

describe("용어 사전 데이터", () => {
  it("용어가 겹치지 않고, 한 글자 용어가 없고, 풀이가 비어 있지 않다", () => {
    const terms = GLOSSARY.map((g) => g.term);
    assert.equal(new Set(terms).size, terms.length);
    for (const g of GLOSSARY) {
      assert.ok(g.term.length >= 2, g.term);
      assert.ok(g.desc.length > 10, g.term);
      assert.ok(g.hanja.length > 0, g.term);
    }
  });
});

describe("본문에서 용어 찾기", () => {
  it("사주 용어는 찾는다", () => {
    assert.deepEqual(found("갑은 상관이라 생각과 말이 풀려."), ["상관"]);
    assert.deepEqual(found("일주가 계유야. 정인이 들어와."), ["일주", "정인"]);
    assert.deepEqual(found("일지 午는 양인이야."), ["일지", "양인"]);
    assert.deepEqual(found("개운법은 쉬워."), ["개운"]);
  });

  it("긴 용어를 먼저 맞춘다", () => {
    assert.deepEqual(found("시주 巳에 천을귀인이 있어."), ["시주", "천을귀인"]);
    assert.deepEqual(found("역마살이 있어."), ["역마살"]);
    assert.deepEqual(found("천간충이 걸려."), ["천간충"]);
  });

  it("일상어는 용어로 보지 않는다", () => {
    for (const t of [
      "그건 상관없어.",
      "상관하지 마.",
      "일주일 동안 쉬어.",
      "그게 결정인지 몰라.",
      "어느 편인지 봐.",
      "서양인과 동양인",
      "마음이 개운해져.",
      "개운한 아침",
      "어떤 모습일지를 보자.",
      "좋은 일일지도 몰라.",
      "3일간 쉬어.",
      "연주회에 가.",
      "비겁한 사람",
      "식상한 말",
    ]) {
      assert.deepEqual(found(t), [], t);
    }
  });

  it("글자를 바꾸지 않는다(나눈 조각을 이으면 원문)", () => {
    const text = "2027년 정미 세운은 정인/겁재, 午未 육합. 상관없이 네 일지와 묶여.";
    assert.equal(
      splitTerms(text)
        .map((p) => p.text)
        .join(""),
      text,
    );
  });

  it("리포트에 나온 용어만 가나다순으로 모은다", () => {
    assert.deepEqual(
      termsIn(["용신은 금이야.", "대운이 바뀌고 용신이 들어와."]).map((e) => e.term),
      ["대운", "용신"],
    );
  });
});

type P = [string, string];
function chart(y: P, m: P, d: P, h: P | null): AnalysisInput {
  return {
    gender: "F",
    pillars: {
      year: { stem: y[0], branch: y[1] },
      month: { stem: m[0], branch: m[1] },
      day: { stem: d[0], branch: d[1] },
      hour: h ? { stem: h[0], branch: h[1] } : null,
    },
    reviewYear: 2026,
    mainYear: 2027,
  };
}

describe("귀문관살", () => {
  it("짝 표: 子酉·丑午·寅未·卯申·辰亥·巳戌", () => {
    const pairs: P[] = [
      ["子", "酉"],
      ["丑", "午"],
      ["寅", "未"],
      ["卯", "申"],
      ["辰", "亥"],
      ["巳", "戌"],
    ];
    for (const [a, b] of pairs) {
      assert.equal(gwimunPartner(a), b);
      assert.equal(gwimunPartner(b), a);
    }
  });

  it("일지 巳와 연지·월지 戌(1994-11-03 16:30 명식)", () => {
    const hits = findSinsal(buildPositions(chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"])));
    const g = hits.find((h) => h.name === "귀문관살");
    assert.ok(g);
    assert.equal(g.basis, "일지");
    assert.equal(g.target, "戌");
    assert.deepEqual([...g.where].sort(), ["month", "year"]);
  });

  it("짝이 없으면 나오지 않는다(戊午 일주에 丑 없음)", () => {
    const hits = findSinsal(buildPositions(chart(["庚", "子"], ["丁", "亥"], ["戊", "午"], ["乙", "卯"])));
    assert.equal(
      hits.some((h) => h.name === "귀문관살"),
      false,
    );
  });

  it("운의 지지도 일지와 짝이면 귀문관살", () => {
    const out = luckSinsalOf("丑", "戊", "午", "子");
    assert.ok(out.some((s) => s.name === "귀문관살" && s.basis === "일지"));
  });
});

describe("홍염", () => {
  it("일간 기준 표: 甲乙→午, 丙→寅, 丁→未, 戊己→辰, 庚→戌, 辛→酉, 壬→子, 癸→申", () => {
    const table: [string, string][] = [["甲", "午"], ["乙", "午"], ["丙", "寅"], ["丁", "未"], ["戊", "辰"], ["己", "辰"], ["庚", "戌"], ["辛", "酉"], ["壬", "子"], ["癸", "申"]];
    for (const [stem, br] of table) assert.ok(luckSinsalOf(br, stem, "丑", "丑").some((s) => s.name === "홍염" && s.basis === "일간" && s.target === br), stem);
  });

  it("원국 지지에 홍염 글자가 있으면 자리와 함께 나온다(甲 일간 · 연지 午)", () => {
    const hits = findSinsal(buildPositions(chart(["庚", "午"], ["丁", "亥"], ["甲", "子"], ["乙", "丑"])));
    const h = hits.find((x) => x.name === "홍염");
    assert.ok(h);
    assert.equal(h.target, "午");
    assert.deepEqual(h.where, ["year"]);
  });

  it("없으면 나오지 않는다(甲 일간에 午 없음)", () => {
    const hits = findSinsal(buildPositions(chart(["庚", "子"], ["丁", "亥"], ["甲", "子"], ["乙", "丑"])));
    assert.equal(hits.some((x) => x.name === "홍염"), false);
  });

  it("PDF '자주 듣는 신살'에는 원국에 있을 때만, 사전에 긴 풀이가 있다", async () => {
    const { sinsalSpotlight } = await import("../src/config/glossary.ts");
    assert.ok(!sinsalSpotlight([]).some((s) => s.entry.term === "홍염"));
    const with홍염 = sinsalSpotlight(["홍염"]);
    assert.deepEqual(with홍염.map((s) => s.entry.term), ["도화", "역마", "화개", "홍염"]);
    assert.ok(with홍염[3].has && (with홍염[3].entry.more ?? "").length > 40);
  });
});
