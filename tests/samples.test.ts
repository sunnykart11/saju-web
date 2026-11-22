import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { SAMPLE_REPORT_IMAGES } from "../src/config/samples.ts";
import { BlurredMonthCalendar } from "../src/components/BlurredMonthCalendar.tsx";

describe("샘플·달력 자산 자리", () => {
  it("SAMPLE_REPORT_IMAGES는 배열이고, 비어 있으면 S5 샘플 영역을 숨기는 전제다", () => {
    assert.ok(Array.isArray(SAMPLE_REPORT_IMAGES));
    // 출시 전: 파일 넣기 전이므로 비어 있는 것이 정상
    assert.equal(SAMPLE_REPORT_IMAGES.length, 0);
  });

  it("BlurredMonthCalendar는 이미지 파일 없이 가짜 월 칸을 그린다", () => {
    const html = renderToStaticMarkup(
      createElement(BlurredMonthCalendar, {
        year: 2027,
        accent: "#C9A35B",
        mainColor: "#2B1E3F",
      }),
    );
    assert.match(html, /2027 월별 운세/);
    assert.match(html, /1월/);
    assert.match(html, /12월/);
    assert.doesNotMatch(html, /<img/i);
  });
});
