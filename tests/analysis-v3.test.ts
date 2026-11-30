import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeChart } from "../src/lib/saju/analysis/index.ts";
import { analyzeStrength, buildPositions } from "../src/lib/saju/analysis/core.ts";
import type { AnalysisInput } from "../src/lib/saju/analysis/types.ts";

type P = [string, string];
function chart(y: P, m: P, d: P, h: P | null, gender: "M" | "F" = "F", extra: Partial<AnalysisInput> = {}): AnalysisInput {
  return {
    gender,
    pillars: { year: { stem: y[0], branch: y[1] }, month: { stem: m[0], branch: m[1] }, day: { stem: d[0], branch: d[1] }, hour: h ? { stem: h[0], branch: h[1] } : null },
    reviewYear: 2026,
    mainYear: 2027,
    ...extra,
  };
}
const SAMPLE = chart(["甲", "戌"], ["甲", "戌"], ["癸", "巳"], ["庚", "申"], "F", {
  birthYear: 1994,
  currentDaewoonIndex: 2,
  daewoon: Array.from({ length: 10 }, (_, i) => ({ stem: "癸壬辛庚己戊丁丙乙甲"[i], branch: "酉申未午巳辰卯寅丑子"[i], startYear: 2003 + i * 10, startAge: 8 + i * 10 })),
});
const A = analyzeChart(SAMPLE);
const sents = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);

describe("일간·일지가 걸린 충: 흔들림이 먼저", () => {
  it("巳亥충은 월운에서도 '흔들려'를 빼지 않고 '풀리는 방향'으로 말하지 않는다", () => {
    for (const ym of ["2026-11", "2027-11"]) {
      const t = A.evidenceIndex[`wolun:${ym}`].plain;
      assert.match(t, /크게 흔들려/, ym);
      assert.ok(!t.includes("해로운 쪽이 풀리는 방향"), ym);
      assert.match(t, /눌러 정리되는 쪽이야/, ym);
    }
  });
  it("겁재가 재성을 치면 돈이 나가거나 나눠야 할 일을 같이 적는다", () => {
    assert.match(A.evidenceIndex["wolun:2026-11"].plain, /돈이 나가거나 나눠야 할 일/);
  });
  it("일간이 재성을 치면(癸→丁) 직접 감당하느라 지치는 쪽을 같이 적는다", () => {
    assert.match(A.evidenceIndex["seun:2027"].plain, /내가 직접 감당하느라 지치는 쪽/);
  });
  it("과거 연도 스캔(2019 巳亥충)과 월운이 모순되지 않는다: 둘 다 큰 변동", () => {
    assert.equal(A.pastScan[0].year, 2019);
    assert.ok(A.wolun.find((w) => w.id === "wolun:2027-11")!.moving);
  });
});

describe("세운 이유", () => {
  it("2026 丙午: 용신이 합으로 묶이는 합거가 문장에 있다", () => {
    assert.match(A.evidenceIndex["seun:2026"].plain, /나에게 꼭 필요한 기운인 .*묶여 힘을 제대로 못 써/);
  });
  it("2027 丁未: 일간 충(癸丁)이 맨 앞에 있다", () => {
    assert.match(A.evidenceIndex["seun:2027"].plain, /^2027년은 나 자신과/);
  });
  it("세운 이유는 최대 4개, 월운은 2개, 관계가 있으면 오행 줄보다 먼저", () => {
    for (const s of A.seun) assert.ok(s.reasons.length <= 4);
    for (const w of A.wolun) {
      assert.ok(w.reasons.length <= 2);
      if (w.relations.length) assert.ok(!w.reasons[0].startsWith("겉으로는") && !w.reasons[0].startsWith("겉과 속"), w.id);
    }
  });
});

describe("신강 용신: 지나친 쪽에 따라", () => {
  it("비겁 과다(군겁쟁재)면 재성을 쓰지 않는다 — 합성 甲寅 乙卯 甲子 丙寅", () => {
    const i = chart(["甲", "寅"], ["乙", "卯"], ["甲", "子"], ["丙", "寅"]);
    const st = analyzeStrength(i, buildPositions(i));
    assert.equal(st.verdict, "신강");
    assert.notEqual(st.yongshin.element, "토");
    assert.ok(["금", "화"].includes(st.yongshin.element));
  });
  it("인성 과다면 재성", () => {
    const i = chart(["戊", "戌"], ["辛", "酉"], ["癸", "酉"], ["庚", "申"]);
    const st = analyzeStrength(i, buildPositions(i));
    assert.equal(st.verdict, "신강");
    assert.equal(st.yongshin.group, "재성");
  });
});

describe("치우친 사주", () => {
  it("전왕·종강: 丙午 丁巳 丙午 丁巳는 물이 아니라 그 기운(불)을 따른다", () => {
    const i = chart(["丙", "午"], ["丁", "巳"], ["丙", "午"], ["丁", "巳"]);
    const st = analyzeStrength(i, buildPositions(i));
    assert.equal(st.yongshin.stage, "종강");
    assert.equal(st.special, "전왕");
    assert.equal(st.yongshin.element, "화");
    assert.equal(st.yongshin.tier["수"], -2, "극하는 기운은 기신");
  });
  it("극하는 기운의 뿌리가 있으면 전왕이 아니다(조후로 간다)", () => {
    const i = chart(["丙", "午"], ["丁", "巳"], ["丙", "申"], ["丙", "午"]);
    assert.notEqual(analyzeStrength(i, buildPositions(i)).yongshin.stage, "종강");
  });
  it("종격 후보: 일간 뿌리가 없고 비겁·인성이 거의 없으면 표시만 하고 희기는 중립", () => {
    const i = chart(["庚", "午"], ["庚", "午"], ["甲", "午"], ["庚", "午"], "F", { birthYear: 1990 });
    const st = analyzeStrength(i, buildPositions(i));
    assert.equal(st.jonggyeokCandidate, true);
    const a = analyzeChart(i);
    for (const w of a.wolun) for (const r of w.relations) assert.equal(r.judge?.verdict, "중립", `${w.id} ${r.kind}`);
  });
});

describe("경계 사주", () => {
  it("신강/신약 경계면 관계 희기를 중립으로 둔다", () => {
    const i = chart(["丙", "寅"], ["甲", "戌"], ["丁", "卯"], ["庚", "子"], "F", { birthYear: 1990 });
    const a = analyzeChart(i);
    assert.equal(a.strength.borderline, true);
    for (const s of a.seun) for (const r of s.relations) assert.equal(r.judge?.verdict, "중립");
  });
  it("경계가 아니면 이로움·해로움을 단정한다", () => {
    assert.equal(A.strength.borderline, false);
    assert.ok(A.seun.some((s) => s.relations.some((r) => r.judge?.verdict === "이로움" || r.judge?.verdict === "해로움")));
  });
});

describe("문장 다듬기", () => {
  const plains = Object.values(A.evidenceIndex).map((e) => e.plain);
  it("궁위 문장에서 겉과 속이 같은 십신이면 '겉과 속 모두'", () => {
    assert.match(A.evidenceIndex["palace:hour"].plain, /겉과 속 모두/);
    assert.ok(!plains.some((t) => /겉으로 (.+), 속으로 \1/.test(t)));
  });
  it("kin:parents에 ' / '가 없다", () => {
    assert.ok(!A.evidenceIndex["kin:parents"].plain.includes(" / "));
  });
  it("배우자 별이 월지에 있으면 일터·사회·소개로 닿는 인연을 먼저, 년지에만 있으면 어릴 때부터 알던 환경", () => {
    assert.match(A.evidenceIndex["spouse:star"].plain, /일터·사회 활동이나 소개로 닿는 인연이 먼저야/);
    const yearOnly = analyzeChart(chart(["甲", "戌"], ["丙", "寅"], ["癸", "巳"], null, "F"));
    assert.match(yearOnly.evidenceIndex["spouse:star"].plain, /어릴 때부터 알던 환경/);
  });
  it("health:clash-state 같은 누구에게나 맞는 말은 없고, 걸린 자리를 구체적으로 쓴다", () => {
    assert.ok(!("health:clash-state" in A.evidenceIndex));
    const k = Object.keys(A.evidenceIndex).find((x) => x.startsWith("health:clash:"))!;
    assert.match(A.evidenceIndex[k].plain, /속마음 자리와 말년 자리/);
    const calm = analyzeChart(chart(["甲", "子"], ["丙", "寅"], ["戊", "辰"], null));
    assert.ok(!Object.keys(calm.evidenceIndex).some((x) => x.startsWith("health:clash")));
  });
  it("쉼표로 이어 붙인 '~적어, 그래서' 같은 문장이 없다", () => {
    for (const t of plains) for (const s of sents(t)) assert.ok(!/(적어|편이야|많아), (그래서|그리고)/.test(s), s);
  });
});

describe("대운 문장 길이", () => {
  const n = (i: number) => sents(A.evidenceIndex[`daeun:${i}`].plain).length;
  it("지금·다음 대운은 2~3문장", () => {
    for (const i of [2, 3]) assert.ok(n(i) >= 2 && n(i) <= 3, `${i}: ${n(i)}`);
  });
  it("지난 대운과 58세 이후 대운은 1문장", () => {
    for (const i of [0, 1, 5, 6, 7]) assert.equal(n(i), 1, `${i}`);
  });
});
