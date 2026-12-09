import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { strongWeakElements, waitingLines, WAITING_FIXED_LINES, WAITING_LINE_MS } from "../src/config/waiting-lines.ts";
import { computeChart } from "../src/lib/saju/compute.ts";

describe("대기 화면 말풍선 문구", () => {
  it("명식이 있으면 11개, 1~3번은 오행 개수(강한·약한 오행)로 채운다", () => {
    const lines = waitingLines({ wood: 1, fire: 0, earth: 2, metal: 1, water: 4 });
    assert.equal(lines.length, 11);
    assert.equal(lines[0], "너는 물(수) 기운이 강한 편이야.");
    assert.equal(lines[1], "생각이 깊은 대신 결정이 늦어지기 쉬워.");
    assert.equal(lines[2], "대신 불(화) 기운은 일부러 채워 줘야 해.");
    assert.equal(lines[3], "좋은 달엔 움직이고, 조심할 달엔 지키면 돼.");
    assert.equal(lines[10], "다 되면 바로 보여 줄게.");
  });

  it("동률이면 목·화·토·금·수 순서로 앞의 것", () => {
    assert.deepEqual(strongWeakElements({ wood: 2, fire: 2, earth: 1, metal: 1, water: 2 }), { strong: "wood", weak: "earth" });
    assert.deepEqual(strongWeakElements({ wood: 2, fire: 2, earth: 2, metal: 2, water: 0 }), { strong: "wood", weak: "water" });
  });

  it("명식 값을 쓸 수 없으면 1~3번을 건너뛰고 4~11번(8개)만", () => {
    assert.deepEqual(waitingLines(null), [...WAITING_FIXED_LINES]);
    assert.deepEqual(waitingLines({ wood: 1 }), [...WAITING_FIXED_LINES]);
    assert.equal(WAITING_FIXED_LINES.length, 8);
  });

  it("8번(사람 복·돈 복)이 9~11번보다 먼저, 한 바퀴 약 1분 30초", () => {
    const lines = waitingLines({ wood: 1, fire: 1, earth: 1, metal: 1, water: 1 });
    assert.ok(lines.indexOf("사람 복, 돈 복이 언제 들어오는지도.") < lines.indexOf("거의 다 왔어. 조금만 기다려 줘."));
    assert.equal(WAITING_LINE_MS, 8000);
    assert.ok(Math.abs((lines.length * WAITING_LINE_MS) / 1000 - 90) <= 5);
  });

  it("실제 명식의 오행 개수로 채워진다", () => {
    const chart = computeChart({ name: "가명", gender: "F", calendar: "solar", year: 1990, month: 5, day: 1, hour: 10, minute: 0, concern: "방향", question: null, maritalStatus: "single", asOf: "2026-12-09T12:00:00+09:00" });
    const lines = waitingLines(chart.elementCount);
    assert.equal(lines.length, 11);
    assert.match(lines[0], /^너는 (나무\(목\)|불\(화\)|흙\(토\)|쇠\(금\)|물\(수\)) 기운이 강한 편이야\.$/);
  });

  it("대기 화면: 영상은 그대로 반복하고 말풍선을 얹는다(완성되면 영상 칸과 함께 내려간다)", () => {
    const view = fs.readFileSync(new URL("../src/components/ReportView.tsx", import.meta.url), "utf8");
    const panel = fs.readFileSync(new URL("../src/components/WaitingPanel.tsx", import.meta.url), "utf8");
    assert.match(panel, /name="writing"\s+mode="loop"/);
    assert.match(panel, /<WaitingBubble lines=\{waitingLines\(elementCount\)\}/);
    assert.match(view, /elementCount=\{data\?\.chart\?\.elementCount/);
    const block = view.slice(view.indexOf("{!done && !failed && !late && !held && ("), view.indexOf("data-first-words"));
    assert.ok(block.includes("<WaitingPanel"), "말풍선은 작성 중 칸 안에만 있다");
  });

  it("개발 전용 미리보기(/dev/waiting)는 고객 화면과 같은 칸을 쓰고 프로덕션에서는 숨는다", () => {
    const page = fs.readFileSync(new URL("../src/app/dev/waiting/page.tsx", import.meta.url), "utf8");
    assert.ok(page.includes("<WaitingPanel"));
    const layout = fs.readFileSync(new URL("../src/app/dev/layout.tsx", import.meta.url), "utf8");
    assert.match(layout, /NODE_ENV === "production"\) notFound\(\)/);
  });
});
