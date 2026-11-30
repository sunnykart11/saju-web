import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import {
  buildPreview,
  daysUntilYmd,
  findLowestEnergyMonth,
  getLastDaewoonChangeAge,
  REVIEW_TEASER_TEMPLATE,
  YEAR_TEN_GOD_THEMES,
} from "../src/lib/saju/preview.ts";

const base: ComputeInput = {
  name: "테스트",
  gender: "F",
  calendar: "solar",
  year: 1995,
  month: 3,
  day: 15,
  hour: 14,
  minute: 30,
  concern: "돈",
  question: "지금 이직해도 될까?",
  maritalStatus: "single",
  asOf: "2026-11-18T12:00:00+09:00",
};

describe("대운 교체 나이·D-day", () => {
  it("최근 대운이 바뀐 나이는 현재 대운 startAge다", () => {
    const chart = computeChart(base);
    assert.ok(chart.currentDaewoonIndex >= 0);
    assert.equal(getLastDaewoonChangeAge(chart), chart.daewoon[chart.currentDaewoonIndex].startAge);
  });

  it("다음 대운까지 D-day는 nextDaewoonDate − asOf(서울 날짜)다", () => {
    const chart = computeChart(base);
    const days = daysUntilYmd(chart.nextDaewoonDate, chart.asOf);
    const preview = buildPreview(chart, getIljuProfile(chart.ilju));
    if (preview.open.dday.kind === "daewoon") {
      assert.equal(preview.open.dday.days, days);
      assert.match(preview.open.dday.label, new RegExp(`D-${days}$`));
    } else {
      assert.ok(days > 3650);
      assert.match(preview.open.dday.label, /^다음 기회의 달까지 D-\d+$/);
    }
    // 프롬프트용 previewText에는 D-day 숫자가 들어가지 않는다
    assert.doesNotMatch(preview.previewText, /D-\s*\d+/i);
  });

  it("과거 적중 문장에 교체 나이가 들어간다", () => {
    const chart = computeChart(base);
    const age = getLastDaewoonChangeAge(chart);
    const preview = buildPreview(chart, getIljuProfile(chart.ilju));
    assert.equal(preview.open.pastHitLine, `네가 ${age}살 무렵, 삶의 판이 한 번 크게 바뀌었을 수 있어.`);
  });

  it("정관 테마 문구는 '자리와 이름이 굳어지는 해'로 표시된다", () => {
    assert.equal(
      YEAR_TEN_GOD_THEMES.정관,
      "네 자리와 이름이 굳어지는 해야. 지켜야 할 약속도 같이 늘어나기 쉬워",
    );
    assert.equal(YEAR_TEN_GOD_THEMES.정관.includes("자리 잡는"), false);
  });
});

describe("시간 모름 미리보기", () => {
  it("시주 null이어도 buildPreview가 오류 없이 만들어진다", () => {
    const chart = computeChart({ ...base, hour: null, minute: null });
    assert.equal(chart.pillars.hour, null);
    assert.equal(chart.birthTimeKnown, false);
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    assert.equal(preview.chart.birthTimeKnown, false);
    assert.equal(preview.chart.pillars.hour, null);
    assert.ok(preview.open.concernLine.length > 0);
    assert.ok(preview.previewText.includes(preview.open.concernLine));
    assert.ok(preview.payment.hookLine.length > 0);
  });
});

describe("잠금 영역 본문 미송신", () => {
  it("복기 티저에 실제 월 숫자가 없고 ○만 있다", () => {
    const chart = computeChart(base);
    const lowMonth = findLowestEnergyMonth(chart);
    const preview = buildPreview(chart, getIljuProfile(chart.ilju));
    const teaser = preview.locks.review.teaser;
    assert.equal(
      teaser,
      REVIEW_TEASER_TEMPLATE.replace("{review}", String(chart.yearRoles.review)),
    );
    assert.match(teaser, /○월/);
    assert.doesNotMatch(teaser, new RegExp(`${lowMonth}월`));
    assert.doesNotMatch(preview.previewText, new RegExp(`${chart.yearRoles.review}년 ${lowMonth}월`));
  });

  it("약점 2·3번 제목과 ilju 본문이 잠금 응답에 없다", () => {
    const chart = computeChart(base);
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    const payload = JSON.stringify(preview);

    assert.equal(preview.open.weaknessTitle, ilju.weakness[0]);
    for (const w of ilju.weakness.slice(1)) {
      assert.equal(payload.includes(w), false, `약점이 응답에 섞임: ${w}`);
    }
    for (const block of Object.values(preview.locks)) {
      for (const line of block.blurLines) {
        assert.equal(ilju.weakness.includes(line), false);
        assert.doesNotMatch(line, /\d{4}년 \d{1,2}월/);
      }
    }
  });

  it("전체 chart.monthly·ilju 원본은 미리보기 응답에 실리지 않는다", () => {
    const chart = computeChart(base);
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    const keys = Object.keys(preview);
    assert.deepEqual(keys.sort(), ["chart", "locks", "open", "payment", "previewText", "years"].sort());
    assert.equal("monthly" in preview.chart, false);
    assert.equal("daewoon" in preview.chart, false);
    assert.equal("weakness" in preview, false);
    assert.ok(!("outside" in preview));
    assert.ok(ilju.weakness.length >= 2);
  });
});

describe("복기 최저 월 — 절입 지난 달만", () => {
  it("2026-11-22면 복기 2026·고른 달은 11월 이하", () => {
    const chart = computeChart({ ...base, asOf: "2026-11-22T12:00:00+09:00" });
    assert.equal(chart.yearRoles.review, 2026);
    const month = findLowestEnergyMonth(chart);
    assert.ok(month >= 1 && month <= 11, `month=${month}`);

    const asOfDay =
      Date.UTC(2026, 10, 22) / 86_400_000;
    const reviewMonths = chart.monthly.filter((m) => m.ym.startsWith("2026-"));
    const past = reviewMonths.filter((m) => {
      const [y, mo, d] = m.jieqiDate.split("-").map(Number);
      return Date.UTC(y, mo - 1, d) / 86_400_000 <= asOfDay;
    });
    assert.ok(past.every((m) => Number(m.ym.slice(5, 7)) <= 11));
    assert.ok(past.some((m) => m.ym === `2026-${String(month).padStart(2, "0")}`));

    // 고른 달이 후보 중 엔진 상대 순위가 가장 낮은 달
    const tags = analysisOf(chart).monthTags;
    const worst = Math.max(...past.map((m) => tags.find((t) => t.ym === m.ym)!.rank));
    assert.equal(tags.find((t) => t.ym === `2026-${String(month).padStart(2, "0")}`)!.rank, worst);
  });

  it("2027-03-01이면 복기 2026 전체(1~12월)에서 고른다", () => {
    const chart = computeChart({ ...base, asOf: "2027-03-01T12:00:00+09:00" });
    assert.deepEqual(chart.yearRoles, { review: 2026, main: 2027 });
    const month = findLowestEnergyMonth(chart);
    assert.ok(month >= 1 && month <= 12, `month=${month}`);

    const reviewMonths = chart.monthly.filter((m) => m.ym.startsWith("2026-"));
    assert.equal(reviewMonths.length, 12);
    // 3월 시점이면 2026년 절입은 전부 지남 → 12개월 모두 후보
    const asOfDay = Date.UTC(2027, 2, 1) / 86_400_000;
    const past = reviewMonths.filter((m) => {
      const [y, mo, d] = m.jieqiDate.split("-").map(Number);
      return Date.UTC(y, mo - 1, d) / 86_400_000 <= asOfDay;
    });
    assert.equal(past.length, 12);

    const tags = analysisOf(chart).monthTags;
    const worst = Math.max(...past.map((m) => tags.find((t) => t.ym === m.ym)!.rank));
    assert.equal(tags.find((t) => t.ym === `2026-${String(month).padStart(2, "0")}`)!.rank, worst);
  });
});
