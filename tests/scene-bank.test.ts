import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { SCENE_BANK, SCENE_CHAPTERS, scenesOf } from "../src/lib/report/scene-bank";

const mk = (year: number, month: number, day: number, gender: "M" | "F") =>
  computeChart({ name: "합성", gender, calendar: "solar", year, month, day, hour: 10, minute: 0, concern: "돈", question: null, maritalStatus: "single", asOf: "2027-02-10T12:00:00+09:00" } as never);

describe("장면 은행", () => {
  it("후보가 30개 이상이고 장마다 3개 이상이다", () => {
    assert.ok(SCENE_BANK.length >= 30);
    for (const c of SCENE_CHAPTERS) assert.ok(SCENE_BANK.filter((s) => s.chapter === c).length >= 3, c);
  });
  it("같은 사람은 항상 같은 장면, 같은 리포트에서 장면이 장끼리 겹치지 않는다", () => {
    const c = mk(1962, 8, 3, "M");
    const all = SCENE_CHAPTERS.flatMap((ch) => scenesOf(c, ch));
    assert.deepEqual(all, SCENE_CHAPTERS.flatMap((ch) => scenesOf(c, ch)));
    assert.equal(new Set(all).size, all.length);
  });
  it("명식이 다른 사람들은 장면이 같지 않다(같은 장면 세트가 모두에게 가지 않는다)", () => {
    const sets = [mk(1962, 8, 3, "M"), mk(1973, 2, 11, "F"), mk(1960, 11, 26, "F"), mk(1980, 5, 5, "M"), mk(1995, 12, 24, "F"), mk(1988, 3, 17, "M")].map((c) => SCENE_CHAPTERS.flatMap((ch) => scenesOf(c, ch)).join("|"));
    assert.ok(new Set(sets).size >= 4, `서로 다른 장면 세트 ${new Set(sets).size}개`);
  });
});
