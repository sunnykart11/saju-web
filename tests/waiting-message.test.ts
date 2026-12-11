import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { buildWaitingMessage } from "../src/lib/saju/waiting-message.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { analysisOf } from "../src/lib/saju/analysis/index.ts";

const base = { name: "가명", gender: "F" as const, calendar: "solar" as const, year: 1990, month: 5, day: 1, hour: 10, minute: 0, concern: "돈", question: "올해 이직해도 될까?", maritalStatus: "single" as const, asOf: "2026-12-10T12:00:00+09:00" };

describe("결제 후 대기 화면 문구(결제 전 첫마디와 다른 글)", () => {
  const chart = computeChart(base);

  it("질문 → 원국 신살(최대 3개, 정한 순서) → 신년으로 넘어가는 말", () => {
    const m = buildWaitingMessage(chart, ["귀문관살", "도화", "역마", "화개"]);
    assert.equal(m[0], '너의 "올해 이직해도 될까?", 이걸 중점적으로 꼼꼼하게 분석 중이야.');
    assert.equal(m[1], "조금만 기다려 줘.");
    assert.equal(m[2], "그런데 너의 사주에 도화가 있네? 평소에 어딜 가나 눈에 띈다는 말을 들었을 거야.");
    assert.match(m[3], /^그리고 역마도 있어서 /);
    assert.match(m[4], /^게다가 화개도 있어서 /);
    assert.ok(!m.join(" ").includes("귀문관살"), "4번째부터는 넣지 않는다");
    assert.equal(m.at(-1), `이제 너의 ${chart.yearRoles.main}년 신년 운세를 디테일하게 들여다볼까?`);
  });

  it("받침에 따라 이/가(홍염이·귀문관살이), 질문이 없으면 고민 분야", () => {
    const noQ = computeChart({ ...base, question: null });
    assert.match(buildWaitingMessage(noQ, ["홍염"])[2], /^그런데 너의 사주에 홍염이 있네\? /);
    assert.match(buildWaitingMessage(noQ, ["귀문관살"])[2], /귀문관살이 있네\?/);
    assert.equal(buildWaitingMessage(noQ, [])[0], "네가 신경 쓰는 돈 문제 이야기를 중점적으로 꼼꼼하게 분석 중이야.");
  });

  it("원국 신살이 없으면 가장 많은 오행 한 줄", () => {
    const m = buildWaitingMessage(chart, []);
    assert.match(m[2], /^그런데 너의 사주엔 (나무\(목\)|불\(화\)|흙\(토\)|쇠\(금\)|물\(수\)) 기운이 가장 많네\? /);
    assert.equal(m.length, 4);
  });

  it("신살을 따로 주지 않으면 엔진이 계산한 원국 신살을 쓴다", () => {
    const names = analysisOf(chart).sinsal.map((s) => s.name);
    assert.deepEqual(buildWaitingMessage(chart), buildWaitingMessage(chart, names));
  });

  it("화면: 작성 중에는 첫마디 대신 이 문구를 한 어절씩(0.6초, WordReveal), API는 완성 전·환불 아님일 때만 보낸다", () => {
    const view = fs.readFileSync(new URL("../src/components/ReportView.tsx", import.meta.url), "utf8");
    assert.match(view, /<WaitingMessageCard sentences=\{data\.waitingMessage\} \/>/);
    const card = fs.readFileSync(new URL("../src/components/WaitingMessageCard.tsx", import.meta.url), "utf8");
    assert.match(card, /<WordReveal text=\{sentences\.join\(" "\)\}/);
    const dev = fs.readFileSync(new URL("../src/app/dev/waiting/page.tsx", import.meta.url), "utf8");
    assert.ok(dev.includes("<WaitingMessageCard"), "개발 전용 미리보기도 같은 카드");
    assert.ok(!view.includes("data-first-words"));
    const reveal = fs.readFileSync(new URL("../src/components/WordReveal.tsx", import.meta.url), "utf8");
    assert.match(reveal, /msPerWord = 600/);
    assert.match(reveal, /prefers-reduced-motion/);
    const api = fs.readFileSync(new URL("../src/app/api/report/[orderId]/route.ts", import.meta.url), "utf8");
    assert.match(api, /waitingMessage: chart && !refunded && !report\?\.content \? buildWaitingMessage\(chart\) : null/);
  });
});
