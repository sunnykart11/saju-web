/**
 * 납음·십이운성·12신살·공망 대조 테스트.
 * 기대값은 외부 만년력 구현(lunar-javascript 6tail 万年历의 getNaYin·getDiShi·getXunKong)이 같은 명식에 내놓은 값을 그대로 옮겨 적은 것이다.
 * (중국어 표기 → 한국어: 长生=장생, 沐浴=목욕, 冠带=관대, 养=양, 墓=묘, 病=병, 胎=태, 死=사, 路旁土=路傍土, 白蜡金=白蠟金, 炉中火=爐中火, 城头土=城頭土, 钗钏金=釵釧金)
 * 12신살은 외부 구현이 없어, 기존 신살 표(역마·도화·화개, sinsal.ts)와 교차 대조하고 대표 예시를 확인한다.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gongmangOf, naeumOf, twelveSinsalOf, twelveStageOf } from "../src/lib/saju/analysis/extras.ts";
import { sinsalTargets } from "../src/lib/saju/analysis/sinsal.ts";
import { BRANCHES } from "../src/lib/saju/analysis/tables.ts";

type P = [string, string];
const CASES: { name: string; pillars: [P, P, P, P]; naeum: string[]; stages: string[]; gongmang: { year: string; day: string } }[] = [
  {
    name: "1990-05-15 10:30 (庚午·辛巳·庚辰·辛巳)",
    pillars: [["庚", "午"], ["辛", "巳"], ["庚", "辰"], ["辛", "巳"]],
    naeum: ["路傍土", "白蠟金", "白蠟金", "白蠟金"],
    stages: ["목욕", "장생", "양", "장생"],
    gongmang: { year: "戌亥", day: "申酉" },
  },
  {
    name: "1958-03-02 07:30 (戊戌·甲寅·戊寅·丙辰)",
    pillars: [["戊", "戌"], ["甲", "寅"], ["戊", "寅"], ["丙", "辰"]],
    naeum: ["平地木", "大溪水", "城頭土", "沙中土"],
    stages: ["묘", "장생", "장생", "관대"],
    gongmang: { year: "辰巳", day: "申酉" },
  },
  {
    name: "1963-11-20 22:30 (癸卯·癸亥·丁卯·辛亥)",
    pillars: [["癸", "卯"], ["癸", "亥"], ["丁", "卯"], ["辛", "亥"]],
    naeum: ["金箔金", "大海水", "爐中火", "釵釧金"],
    stages: ["병", "태", "병", "태"],
    gongmang: { year: "辰巳", day: "戌亥" },
  },
  {
    name: "2001-08-08 14:30 (辛巳·丙申·癸卯·己未)",
    pillars: [["辛", "巳"], ["丙", "申"], ["癸", "卯"], ["己", "未"]],
    naeum: ["白蠟金", "山下火", "金箔金", "天上火"],
    stages: ["태", "사", "장생", "묘"],
    gongmang: { year: "申酉", day: "辰巳" },
  },
];

describe("납음·십이운성·공망: 외부 만년력 값과 같다", () => {
  for (const c of CASES) {
    it(c.name, () => {
      const dayStem = c.pillars[2][0];
      assert.deepEqual(c.pillars.map(([s, b]) => naeumOf(s, b).hanja), c.naeum);
      assert.deepEqual(c.pillars.map(([, b]) => twelveStageOf(dayStem, b)), c.stages);
      assert.equal(gongmangOf(...c.pillars[0]).join(""), c.gongmang.year);
      assert.equal(gongmangOf(...c.pillars[2]).join(""), c.gongmang.day);
    });
  }
});

describe("12신살", () => {
  it("역마·연살(도화)·화개가 기존 신살 표와 12지지 모두에서 같다", () => {
    for (const basis of BRANCHES) {
      const t = sinsalTargets(basis)!;
      assert.equal(twelveSinsalOf(basis, t.역마), "역마", `${basis} 역마`);
      assert.equal(twelveSinsalOf(basis, t.도화), "연살", `${basis} 도화`);
      assert.equal(twelveSinsalOf(basis, t.화개), "화개", `${basis} 화개`);
    }
  });
  it("寅午戌 생 기준표: 亥 겁살 · 子 재살 · 巳 망신 · 午 장성 · 申 역마", () => {
    assert.equal(twelveSinsalOf("午", "亥"), "겁살");
    assert.equal(twelveSinsalOf("午", "子"), "재살");
    assert.equal(twelveSinsalOf("午", "巳"), "망신");
    assert.equal(twelveSinsalOf("午", "午"), "장성");
    assert.equal(twelveSinsalOf("寅", "申"), "역마");
  });
  it("申子辰 생 기준표: 巳 겁살 · 申 지살 · 子 장성 · 辰 화개", () => {
    assert.equal(twelveSinsalOf("子", "巳"), "겁살");
    assert.equal(twelveSinsalOf("辰", "申"), "지살");
    assert.equal(twelveSinsalOf("申", "子"), "장성");
    assert.equal(twelveSinsalOf("子", "辰"), "화개");
  });
});
