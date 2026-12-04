/* 출시 직전 치명 5개(2026-12-04, 6·8번 사람 읽기): 과거 사건 문장틀·55세 이상 자녀 소제목·번호 중복·사별 결혼 준비 조언·편지 연도 */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { findLifeStageViolations, softenLifeStage } from "../src/lib/report/life-stage-violations.ts";
import { timingBlockForPrompt } from "../src/lib/report/materials.ts";
import { fixLetterPastHardship } from "../src/lib/ai/code-fixes.ts";

const mk = (maritalStatus: "married" | "widowed", children?: "yes" | "no" | "unknown") =>
  computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus, children, asOf: "2026-12-02T12:00:00+09:00" } as never);

describe("1. 지난 해 사건 문장틀", () => {
  const chart = mk("married");
  it("과거 연도 근거는 조건부로 쓰고 몸·건강 사건을 만들지 않는다", () => {
    for (const e of analysisOf(chart).pastYears) {
      assert.ok(/있었다면, 그건 그해 흐름이/.test(e.plain), e.plain);
      assert.ok(!/몸|건강|앓|아팠|돌봐/.test(e.plain), e.plain);
    }
  });
  it("6번 L10: 몸을 돌봐야 할 일(건강)은 빠지고 관계 변화는 조건부로 바뀐다", () => {
    const md = "## 첫마디\n\n2016년, 54세가 되는 해를 기억하지? 그해에 몸을 돌봐야 할 일이 생겼을 거야. 같은 시기에 가까운 사람과의 관계 모양도 달라지는 변화가 있었을 거고. 몸과 사람 문제가 한꺼번에 겹쳐 왔던 때라, 그때 \"내가 혼자 버티는 데도 한계가 있구나\" 하는 걸 몸으로 배웠을 거야.";
    const out = softenLifeStage(chart, md);
    assert.ok(!/몸을 돌봐야/.test(out), out);
    assert.ok(/있었다면, 그건/.test(out), out);
  });
  it("6번 L392: 2016년에 몸을 돌봐야 할 일이 생겼을 거야 → 건강 사건 없음", () => {
    const md = "## 건강운\n\n피곤을 참고 넘기지 말고 그때그때 풀어 줘. 2016년에 몸을 돌봐야 할 일이 생겼을 거야. 그때 가까운 사람과의 관계 모양도 달라졌지.";
    const out = softenLifeStage(chart, md);
    assert.ok(!/몸을 돌봐야/.test(out), out);
    assert.equal(findLifeStageViolations(chart, { health: out }).length, 0, out);
  });
  it("8번 L12: 일과 생활 환경이 크게 흔들리거나 바뀌는 변화가 있었을 거야 → 조건부", () => {
    const md = "## 첫마디\n\n과거도 하나 짚어 둘게. 2017년, 57세가 되는 해에 일과 생활 환경이 크게 흔들리거나 바뀌는 변화가 있었을 거야. 같은 시기에 가까운 사람과의 관계 모양도 달라졌지.";
    const out = softenLifeStage(mk("widowed"), md);
    assert.ok(!/변화가 있었을 거야/.test(out), out);
    assert.ok(/있었다면, 그건 그해 흐름이 그런 해였기 때문이야/.test(out), out);
  });
  it("조건부로 쓴 문장은 건드리지 않는다", () => {
    const md = "## 첫마디\n\n2017년에 일과 생활에 큰 변화가 있었다면, 그건 그해 흐름이 그런 해였기 때문이야.";
    assert.equal(softenLifeStage(chart, md), md);
  });
});

describe("2. 55세 이상 자녀 소제목", () => {
  it("출산 전제 문장은 아랫세대 인연으로 바뀐다", () => {
    const chart = mk("married");
    assert.ok(chart.age >= 55);
    const md = "## 부부·가정운\n\n### 자녀\n\n자녀가 있다면 거리를 두는 게 좋아. 앞으로 아이 인연이 닿는다면 2029년이 아이 인연이 선명해지는 해야.";
    assert.ok(findLifeStageViolations(chart, { marriage: md }).length >= 1);
    const out = softenLifeStage(chart, md);
    assert.ok(!/아이 인연/.test(out), out);
    assert.ok(/아랫세대와의 인연/.test(out), out);
  });
  it("재료에 자녀 입력값에 따른 55세 이상 지시가 들어간다", () => {
    for (const [c, key] of [["no", "자녀 없음으로 입력"], ["yes", "자녀 있음으로 입력"], ["unknown", "자녀 유무는 입력에 없다"]] as const) {
      const block = timingBlockForPrompt(mk("married", c), ["marriage"]).join("\n");
      assert.ok(block.includes("[자녀 소제목·55세 이상]"), c);
      assert.ok(block.includes(key), c);
      assert.ok(!block.includes("아이 인연이 닿는다면 그 흐름이"), c);
    }
  });
});

describe("4. 사별 결혼 준비 조언(8번 L319·L339)", () => {
  const chart = mk("widowed");
  const l319 = "그보다 이른 해에 합치는 이야기, 이사, 날짜 잡기 같은 큰 움직임을 앞당기지는 마. 그 전 시기는 결혼관과 생활 기준을 네 안에서 정리해 두는 때로 쓰는 게 맞아. 돈은 어떻게 나눌지, 집은 누구 명의로 할지, 쉬는 날은 어떻게 보낼지를 미리 적어 두면, 2030년이 와도 흔들리지 않아. 틀을 먼저 만들어 두면 사람이 들어와도 네 마음이 덜 흔들려.";
  const l339 = "✅ 아씨의 한마디: 2027년 5월에 살림에서 돈은 어떻게 나눌지 기준을 먼저 글로 적어 둬. 그리고 마음이 흔들릴 때 무너지지 않을 나만의 틀 하나를 만들어 두면 곁에 누가 와도 편해.";
  it("본문·한마디의 결혼 준비 문장을 잡는다", () => {
    const v = findLifeStageViolations(chart, { marriage: `## 가정운\n\n${l319}\n${l339}` });
    assert.ok(v.some((x) => /결혼관/.test(x.sentence)));
    assert.ok(v.some((x) => /돈은 어떻게 나눌지/.test(x.sentence) && x.sentence.startsWith("✅")));
  });
  it("한마디는 접두(✅ 아씨의 한마디:)를 지키고 그 한마디만 코드 문장으로 바뀐다", () => {
    const out = softenLifeStage(chart, `## 가정운\n\n${l319}\n${l339}`);
    const advice = out.split("\n").find((l) => l.startsWith("✅"))!;
    assert.ok(advice.startsWith("✅ 아씨의 한마디: 가까운 사람과 마음을 나누는"), advice);
    assert.ok(!/결혼관|돈은 어떻게 나눌|명의/.test(out), out);
    assert.equal(findLifeStageViolations(chart, { marriage: out }).length, 0, out);
  });
});

describe("5. 편지의 지난 어려움 연도(8번 L443)", () => {
  it("신년 연도와 같으면 복기 연도로 바꾼다", () => {
    const t = "2027년에 흔들렸던 마음의 자리도 2027년을 지나면서 차분하게 자리를 잡았어.";
    assert.equal(fixLetterPastHardship(t, 2027, 2026), "2026년에 흔들렸던 마음의 자리도 2027년을 지나면서 차분하게 자리를 잡았어.");
    // 결제 연도(2027)보다 이른 숫자 연도는 편지에 쓰지 않는다(감사 '편지 연도') → 작년
    assert.equal(fixLetterPastHardship(t, 2027, 2027), "작년에 흔들렸던 마음의 자리도 2027년을 지나면서 차분하게 자리를 잡았어.");
  });
  it("다른 연도·다른 서술은 건드리지 않는다", () => {
    const t = "2026년에 힘들었던 일도 있었지. 2027년에 좋은 일이 많았어.";
    assert.equal(fixLetterPastHardship(t, 2027, 2026), t);
  });
});

describe("1-b. 시기를 짚지 않은 건강 과거 문장은 대체 없이 뺀다(6번 편지)", () => {
  it("지난날 몸을 돌봐야 할 일이 있었다면 … → 문장 삭제, 앞뒤는 이어진다", () => {
    const chart = mk("married");
    const md = "## 편지\n\n마지막으로 몸을 챙겨. 지난날 몸을 돌봐야 할 일이 있었다면 그때처럼 무리가 쌓이면 먼저 신호가 오는 사람이야. 잠과 식사 시간을 일정하게 지키는 것만으로도 오래 들 수 있어.";
    const out = softenLifeStage(chart, md);
    assert.ok(!/몸을 돌봐야|지난날/.test(out), out);
    assert.ok(out.includes("마지막으로 몸을 챙겨. 잠과 식사 시간을"), out);
  });
});
