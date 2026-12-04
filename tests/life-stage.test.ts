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

describe("거짓 양성 제거와 최소 수정(2026-12-04 배치 분석)", () => {
  it("'알아내야·찾아내는·쏟아내는' 속 '아내'는 배우자가 아니다", () => {
    const c = chartOf("unknown");
    assert.deepEqual(find(c, "한 번 마음이 가면 끝까지 알아내야 하고, 한 번 틀어지면 말없이 선을 긋지."), []);
    assert.deepEqual(find(c, "일이 몰아쳐도 네 방식대로 길을 찾아내는 힘이 있다는 뜻이야."), []);
    assert.deepEqual(find(c, "쇠가 물을 낳는 모양이라 너는 쏟아내면서 점점 힘이 빠지는 구조야."), []);
    assert.deepEqual(find(c, "네 아내와의 대화가 줄어."), ["혼인 상태 서사 불일치"]);
  });
  it("하지 말라는 말·'설렘보다'는 가벼운 권유가 아니다(사별)", () => {
    const c = chartOf("widowed");
    assert.deepEqual(find(c, "그러니 이 시기의 사랑은 불꽃 같은 설렘보다 곁에 두면 마음이 놓이는 관계로 오는 편이 맞아."), []);
    assert.deepEqual(find(c, "새로운 사람을 만나야 한다는 말은 하지 않을게."), []);
    assert.deepEqual(find(c, "새로운 사람을 만나 설렘을 느끼는 해야."), ["혼인 상태 서사 불일치"]);
  });
  it("'자녀 자리'는 자리 이름이지 자녀가 있다는 말이 아니다", () => {
    assert.deepEqual(find(chartOf("widowed"), "다만 네 자녀 자리인 말년 쪽에는 책임 기운이 앉아 있어."), []);
  });
  it("'필요가 없어'처럼 부정하는 문장은 통과", () => {
    assert.deepEqual(find(chartOf("divorced"), "양가 인사 자리 같은 큰 행사는 서두를 필요가 없어."), []);
  });
  it("최소 수정: 문제 낱말만 바꾸고 문장 뜻은 둔다(고정 문장으로 바꾸지 않는다)", () => {
    const out = softenLifeStage(chartOf("single"), "예를 들어 양가 인사 자리가 있을 때 누가 얼마를 준비할지 미리 정해 두면 마찰이 줄어.");
    assert.equal(out, "예를 들어 가족이 모이는 자리가 있을 때 누가 얼마를 준비할지 미리 정해 두면 마찰이 줄어.");
    const out2 = softenLifeStage(chartOf("divorced"), "부부 사이를 단단하게 하는 열쇠는 틀이야.");
    assert.equal(out2, "가까운 사이를 단단하게 하는 열쇠는 틀이야.");
  });
  it("고정 대체 문장은 원래 자리에서 한 장에 한 번만", () => {
    const out = softenLifeStage(chartOf("single"), "앞 문장이야. 2028년은 결혼하는 해야.\n뒷 문단이야. 2029년은 결혼하는 해야.");
    assert.equal((out.match(/관계와 살림의 흐름이/g) ?? []).length, 1);
    assert.ok(out.startsWith("앞 문장이야. 2028년에는 관계와 살림의 흐름이"));
  });
});
