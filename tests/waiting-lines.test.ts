import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { WAITING_LINE_MS, WAITING_LINES } from "../src/config/waiting-lines.ts";

describe("대기 화면 말풍선 문구", () => {
  it("사주 용어 한마디 20개를 4초마다(한 바퀴 80초), 결제자와 상관없는 고정 문장", () => {
    assert.equal(WAITING_LINES.length, 20);
    assert.equal(new Set(WAITING_LINES).size, 20);
    assert.equal(WAITING_LINE_MS, 4000);
    for (const t of ["도화", "역마", "화개"]) assert.ok(WAITING_LINES.some((l) => l.startsWith(t)), t);
    // 말풍선 한 칸(최대 두 줄)에 들어가는 길이
    for (const l of WAITING_LINES) assert.ok(l.length <= 40, l);
    assert.ok(WAITING_LINES.every((l) => !l.includes("너는")), "고객 명식 문구는 쓰지 않는다");
  });

  it("대기 화면: 영상은 그대로 반복하고 말풍선을 얹는다(완성되면 영상 칸과 함께 내려간다)", () => {
    const view = fs.readFileSync(new URL("../src/components/ReportView.tsx", import.meta.url), "utf8");
    const panel = fs.readFileSync(new URL("../src/components/WaitingPanel.tsx", import.meta.url), "utf8");
    assert.match(panel, /name="writing"\s+mode="loop"/);
    assert.match(panel, /<WaitingBubble lines=\{\[\.\.\.WAITING_LINES\]\}/);
    const block = view.slice(view.indexOf("{!done && !failed && !late && !held && ("), view.indexOf("data-waiting-message"));
    assert.ok(block.includes("<WaitingPanel"), "말풍선은 작성 중 칸 안에만 있다");
  });

  it("개발 전용 미리보기(/dev/waiting)는 고객 화면과 같은 칸을 쓰고 프로덕션에서는 숨는다", () => {
    const page = fs.readFileSync(new URL("../src/app/dev/waiting/page.tsx", import.meta.url), "utf8");
    assert.ok(page.includes("<WaitingPanel"));
    const layout = fs.readFileSync(new URL("../src/app/dev/layout.tsx", import.meta.url), "utf8");
    assert.match(layout, /NODE_ENV === "production"\) notFound\(\)/);
  });
});
