/** 결과 화면: 팔자 위 이름·생년월일시·성별, 월별 흐름 칸을 누르면 그달 풀이 상자, PDF 저장 버튼 없음 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { computeChart } from "../src/lib/saju/compute.ts";
import { profileOf } from "../src/lib/saju/profile-line.ts";
import { mockReportContent } from "../src/lib/report-v2/mock.ts";
import { coreOf, renderSections } from "../src/lib/report-v2/render.ts";
import { ReportDocument } from "../src/components/report/ReportDocument.tsx";

const chart = computeChart({ name: "가명", gender: "F", calendar: "solar", year: 1960, month: 11, day: 26, hour: 6, minute: 15, concern: "사랑", question: null, maritalStatus: "widowed", asOf: "2027-04-12T12:00:00+09:00" });

describe("결과 화면", () => {
  it("이름 + 입력한 생년월일시·성별 한 줄", () => {
    assert.deepEqual(profileOf(chart), { name: "가명", line: "1960년 11월 26일(양력) 06:15 · 여성" });
    const lunar = computeChart({ ...{ name: "가명", gender: "M" as const, calendar: "lunar" as const, year: 1990, month: 4, day: 3, isLeapMonth: false, hour: null, minute: null, concern: "돈", question: null, maritalStatus: "single" as const, asOf: "2026-12-07T12:00:00+09:00" } });
    assert.equal(profileOf(lunar).line, "1990년 4월 3일(음력) 태어난 시간 모름 · 남성");
  });
  it("팔자 위에 프로필이 보이고, 월별 흐름 칸은 '신년 열두 달'과 같은 풀이를 상자로 띄운다", () => {
    const content = mockReportContent(chart);
    const sections = renderSections(chart, content);
    const html = renderToStaticMarkup(
      createElement(ReportDocument, {
        title: "t",
        chart: { ...chart, profile: profileOf(chart) },
        core: coreOf(chart, content),
        mainYear: 2027,
        toc: [{ id: "threeYears", title: "복기·신년운", ready: true }],
        sections,
      }),
    );
    assert.ok(html.indexOf('class="rd-profile"') > 0 && html.indexOf('class="rd-profile"') < html.indexOf('class="rd-pillars"'), "프로필이 팔자보다 위");
    assert.match(html, /1960년 11월 26일\(양력\) 06:15 · 여성/);
    assert.match(html, /각 달을 누르면 그달 흐름을 볼 수 있어요/);
    assert.equal((html.match(/class="rd-m-cell"/g) ?? []).length, 12);
    assert.match(html, /data-rd-term="2027년 3월"[^>]*data-desc="\[MOCK\] 2027년 3월 풀이야\."/);
  });
  it("결과 화면 코드에 'PDF로 저장' 버튼이 없다(메일로 PDF를 보낸다)", () => {
    const src = fs.readFileSync(path.join(import.meta.dirname, "../src/components/ReportView.tsx"), "utf8");
    assert.doesNotMatch(src, /PDF로 저장|data-rd-print/);
  });
  it("결제 전 화면에 용어 풀이 예시 이미지가 있다", () => {
    assert.ok(fs.existsSync(path.join(import.meta.dirname, "../public/samples/report-term.jpg")));
    const src = fs.readFileSync(path.join(import.meta.dirname, "../src/components/PrePayScreen.tsx"), "utf8");
    assert.match(src, /\/samples\/report-term\.jpg/);
  });
});
