import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findLifeStageViolations, softenLifeStage } from "../src/lib/report/life-stage-violations.ts";
import { computeChart } from "../src/lib/saju/compute.ts";

const base = { name: "x", gender: "M", calendar: "solar", year: 1964, month: 4, day: 17, hour: null, minute: null, concern: "방향", question: null, asOf: "2027-01-05T12:00:00+09:00" };
const chartOf = (maritalStatus: string, extra: object = {}) => computeChart({ ...base, maritalStatus, ...extra } as never);
const find = (c: ReturnType<typeof chartOf>, text: string) => findLifeStageViolations(c, { love: text }).map((v) => v.code);

describe("혼인 상태·생애 단계 적합성 감사", () => {
  it("미혼 입력 60대에게 양가 인사·신혼 살림을 확정된 미래로 쓰면 걸린다(5번 사례)", () => {
    const c = chartOf("single");
    assert.deepEqual(find(c, "2028년에는 양가 인사를 드리고 신혼 살림을 차려."), ["생애 단계 부적합"]);
    assert.deepEqual(find(c, "원한다면 함께하는 생활을 천천히 이야기해 볼 수 있어."), []);
  });
  it("만남·재혼 가능성 자체는 어느 나이든 쓸 수 있다", () => {
    const c = chartOf("single");
    assert.deepEqual(find(c, "2028년은 인연이 닿기 쉬운 흐름이 열려."), []);
    assert.deepEqual(find(chartOf("divorced"), "새 동반자를 원한다면 2029년에 관계가 깊어지기 좋은 흐름이야."), []);
  });
  it("확정 예측: 'N년이 ~하는 해야'는 걸리고 흐름 문장은 통과", () => {
    const c = chartOf("single");
    assert.deepEqual(find(c, "2028년은 결혼하는 해야."), ["확정 예측"]);
    assert.deepEqual(find(c, "2028년 5월에 인연을 만나."), ["확정 예측"]);
    assert.deepEqual(find(c, "2029년에 큰돈이 들어와."), ["확정 예측"]);
    assert.deepEqual(find(c, "2029년은 들어오는 돈의 크기가 커지는 흐름이야."), []);
  });
  it("자녀 단정: 질문에 자녀가 없으면 '네 아이'·'자녀를 키우'가 걸리고 조건 문장은 통과", () => {
    const c = chartOf("single");
    assert.deepEqual(find(c, "네 아이가 독립하면 마음이 편해져."), ["자녀 단정"]);
    assert.deepEqual(find(c, "자녀가 있다면 그 관계는 한결 편안해져."), []);
    assert.deepEqual(find(chartOf("single", { question: "아이를 갖고 싶은데 언제가 좋을까?" }), "네 아이와의 시간이 소중해져."), []);
  });
  it("혼인 상태 서사: 상태별로 어긋난 말이 걸린다", () => {
    assert.deepEqual(find(chartOf("married"), "아직 결혼을 못 한 너는 서두르지 않아도 돼."), ["혼인 상태 서사 불일치"]);
    assert.deepEqual(find(chartOf("single"), "부부 사이가 가까워지는 해야."), ["혼인 상태 서사 불일치"]);
    assert.deepEqual(find(chartOf("unknown"), "남편과의 관계가 편안해져."), ["혼인 상태 서사 불일치"]);
    assert.deepEqual(find(chartOf("unknown"), "배우자가 있다면 대화를 늘려 봐."), []);
    assert.deepEqual(find(chartOf("widowed"), "설렘이 가득한 새 사람을 만나."), ["혼인 상태 서사 불일치"]);
  });
  it("부모님이 살아 계시다는 가정은 60대에서 걸린다", () => {
    assert.deepEqual(find(chartOf("single"), "부모님을 모시는 일이 마음에 걸려."), ["생애 단계 부적합"]);
  });
  it("코드 대체는 문장을 지우지 않고 연도·달을 남긴 단정 아닌 문장으로 바꾼다", () => {
    const c = chartOf("single");
    const out = softenLifeStage(c, "마음이 편해져. 2028년 5월에 인연을 만나. 천천히 가.");
    assert.ok(out.includes("2028년 5월에는 관계와 살림의 흐름이") && out.includes("마음이 편해져.") && out.includes("천천히 가."), out);
    assert.equal(findLifeStageViolations(c, { love: out }).length, 0);
  });
});
