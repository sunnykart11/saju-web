import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { monthLifeList } from "../src/lib/report/life-language";
import { findLifeStageViolations } from "../src/lib/report/life-stage-violations";
import { childPremise } from "../src/lib/report/question-type";
import { parseBirthInput } from "../src/lib/birth-input";

const mk = (children: string | undefined, question: string | null = null, maritalStatus = "married") =>
  computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "가족", question, maritalStatus, children, asOf: "2027-02-10T12:00:00+09:00" } as never);

describe("자녀 유무 입력", () => {
  it("기본값·말하지 않을래·없음은 자녀를 전제하지 않고, 있음과 자녀 질문만 전제한다", () => {
    assert.equal(childPremise(mk(undefined)), false);
    assert.equal(childPremise(mk("unknown")), false);
    assert.equal(childPremise(mk("no")), false);
    assert.equal(childPremise(mk("yes")), true);
    assert.equal(childPremise(mk("unknown", "아이가 올해 시험을 잘 볼까?")), true);
  });
  it("기혼이어도 자녀 유무를 모르면 열두 달에 '아이 쪽에서'·'아이의 학습'이 나오지 않는다", () => {
    const text = monthLifeList(mk("unknown")).map((m) => m.text).join("\n");
    assert.ok(!/아이\s*쪽|아이의|자녀/.test(text), text.match(/[^.]*(?:아이|자녀)[^.]*\./)?.[0] ?? "");
  });
  it("감사: 자녀 유무를 모르는데 자녀가 있다고 쓰면 잡고, 있음이면 허용한다", () => {
    const secs = { family: "아이 쪽에서 신경 쓸 일이 늘어. 아이의 학습 환경을 점검해 봐." };
    assert.ok(findLifeStageViolations(mk("unknown"), secs).some((v) => v.code === "자녀 단정"));
    assert.equal(findLifeStageViolations(mk("yes"), secs).filter((v) => v.code === "자녀 단정").length, 0);
  });
  it("입력 파서: yes/no 외에는 unknown", () => {
    const base = { name: "가", gender: "M", calendar: "solar", year: 1990, month: 1, day: 1, hour: 1, minute: 1, concern: "돈", asOf: "2027-02-10T12:00:00+09:00" };
    assert.equal(parseBirthInput({ ...base, children: "yes" }, (v) => String(v ?? "2027-02-10T12:00:00+09:00"))?.children, "yes");
    assert.equal(parseBirthInput({ ...base, children: "x" }, (v) => String(v ?? ""))?.children, "unknown");
    assert.equal(parseBirthInput(base, (v) => String(v ?? ""))?.children, "unknown");
  });
});
