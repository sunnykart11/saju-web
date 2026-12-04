import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { monthLifeList } from "../src/lib/report/life-language";

const mk = (maritalStatus: string, concern: string) =>
  computeChart({ name: "합성", gender: "F", calendar: "solar", year: 1960, month: 11, day: 26, hour: 6, minute: 15, concern, question: null, maritalStatus, asOf: "2027-04-12T12:00:00+09:00" } as never);

describe("이혼·사별·선택 안 함: 열두 달에 결혼 준비 조언이 나오지 않는다", () => {
  for (const st of ["widowed", "divorced", "unknown"]) {
    for (const concern of ["결혼", "사랑", "돈"]) {
      it(`${st}/${concern}`, () => {
        const text = monthLifeList(mk(st, concern)).map((m) => m.text).join("\n");
        assert.ok(!/결혼|혼인|배우자|부부|남편|아내|함께 살고 싶은|혼례/.test(text), text.match(/[^.]*(?:결혼|배우자|부부|함께 살고 싶은)[^.]*\./)?.[0] ?? "");
      });
    }
  }
});
