import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { findLifeStageViolations } from "../src/lib/report/life-stage-violations";

const mk = (maritalStatus: string) =>
  computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus, asOf: "2027-02-10T12:00:00+09:00" } as never);
const codes = (st: string, md: string) => findLifeStageViolations(mk(st), { threeYears: md }).map((v) => v.code);

describe("겪지 않은 과거 단정", () => {
  it("지난 해 질병 추측은 조건부여도 잡는다", () => {
    assert.ok(codes("married", "2016년에 크게 앓았겠지.").includes("겪지 않은 과거 단정"));
    assert.ok(codes("married", "2016년에 건강 때문에 병원 신세를 졌다면 힘들었을 거야.").includes("겪지 않은 과거 단정"));
  });
  it("상실·이별은 단정이면 잡고 조건부면 허용한다", () => {
    assert.ok(codes("married", "2024년에 소중한 사람을 잃었을 거야.").includes("겪지 않은 과거 단정"));
    assert.ok(!codes("married", "2024년에 그런 이별이 있었다면 마음이 무거웠을 거야.").includes("겪지 않은 과거 단정"));
  });
  it("운의 흐름만 말한 회고와 미래 문장은 잡지 않는다", () => {
    assert.ok(!codes("married", "2026년은 일 쪽 부담이 컸던 해였을 거야.").includes("겪지 않은 과거 단정"));
    assert.ok(!codes("married", "2028년에는 컨디션 관리에 신경 써야 해.").includes("겪지 않은 과거 단정"));
  });
});

describe("결혼 준비 조언은 미혼에게만", () => {
  it("사별·이혼·선택 안 함에는 잡고 미혼에는 허용한다", () => {
    const s = "바라는 결혼 모습을 종이에 적어 봐.";
    for (const st of ["widowed", "divorced", "unknown"]) assert.ok(codes(st, s).includes("혼인 상태 서사 불일치"), st);
    assert.ok(!codes("single", s).includes("혼인 상태 서사 불일치"));
  });
});

describe("장 사이 조언 방향 상반", () => {
  it("사별 고객: 한 장은 서두르지 말라는데 다른 곳이 새 사람을 만들라 하면 잡는다", async () => {
    const { findAdviceDirectionConflicts } = await import("../src/lib/report/life-stage-violations");
    const c = mk("widowed");
    const v = findAdviceDirectionConflicts(c, { love: "새 인연을 서두르지 않아도 돼.", threeYears: "이 달에는 새로운 사람을 만들어 봐." });
    assert.equal(v.length, 1);
    assert.equal(findAdviceDirectionConflicts(c, { threeYears: "이 달에는 새로운 사람을 만들어 봐." }).length, 0);
    assert.equal(findAdviceDirectionConflicts(mk("single"), { love: "새 인연을 서두르지 않아도 돼.", t: "새로운 사람을 만들어 봐." }).length, 0);
  });
});
