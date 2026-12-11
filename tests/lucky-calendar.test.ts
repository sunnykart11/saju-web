import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildLuckyCalendar, pickMonth } from "../src/lib/saju/lucky-days.ts";
import { branchPairKinds, stemsClash } from "../src/lib/saju/analysis/relations.ts";
import { groupOfGod, tenGodOf } from "../src/lib/saju/analysis/tables.ts";
import { buildOrderIcs } from "../src/lib/mail/ics.ts";
import { buildMailSummaryBody, buildMailSummaryHtml } from "../src/lib/mail/template.ts";
import { wallpaperFileName } from "../src/lib/calendar/draw.ts";
import { Solar } from "lunar-javascript";

const single: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1989, month: 10, day: 8, hour: null, minute: null, concern: "일", question: null, maritalStatus: "single", asOf: "2027-06-08T12:00:00+09:00" };
const married: ComputeInput = { name: "가명", gender: "M", calendar: "solar", year: 1978, month: 12, day: 14, hour: 8, minute: 30, concern: "돈", question: null, maritalStatus: "married", asOf: "2026-12-08T12:00:00+09:00" };

describe("좋은 날·조심할 날 고르기(엔진)", () => {
  const chart = computeChart(single);
  const cal = buildLuckyCalendar(chart);
  const dayStem = chart.pillars.day.stem;
  const dayBranch = chart.pillars.day.branch;

  it("신년 열두 달, 달마다 좋은 날 4개 + 조심할 날 1개, 날짜 순, 한 날에 하나", () => {
    assert.equal(cal.year, 2027);
    assert.equal(cal.months.length, 12);
    for (const m of cal.months) {
      assert.equal(m.days.length, 5, `${m.month}월`);
      assert.deepEqual([...m.days.map((d) => d.kind)].sort(), ["caution", "love", "money", "study", "work"]);
      const days = m.days.map((d) => d.day);
      assert.deepEqual(days, [...days].sort((a, b) => a - b));
      assert.equal(new Set(days).size, 5);
    }
  });

  it("규칙: 재물=재성·일=관성·공부=인성 날, 연애=일지와 합(또는 도화·천을귀인), 조심=일지 충(또는 일간 충·일지 형), 좋은 날에 충 없음", () => {
    for (const m of cal.months)
      for (const d of m.days) {
        const gz = Solar.fromYmd(cal.year, m.month, d.day).getLunar().getDayInGanZhi();
        assert.equal(d.ganji, gz);
        const g = groupOfGod(tenGodOf(dayStem, gz[0]));
        const rel = branchPairKinds(dayBranch, gz[1]);
        if (d.kind === "money") assert.equal(g, "재성");
        if (d.kind === "work") assert.equal(g, "관성");
        if (d.kind === "study") assert.equal(g, "인성");
        if (d.kind === "caution") assert.ok(rel.has("충") || stemsClash(dayStem, gz[0]) || rel.has("형"), d.date);
        else assert.ok(!rel.has("충") && !stemsClash(dayStem, gz[0]), `${d.date} 좋은 날에 충`);
      }
  });

  it("다섯 날은 가능한 한 3일 이상 떨어진다(이 명식은 모든 달)", () => {
    for (const m of cal.months) {
      const days = m.days.map((d) => d.day);
      for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] >= 3, `${m.month}월 ${days.join(",")}`);
    }
  });

  it("기혼은 '애정운 좋은 날'과 부부 문장", () => {
    const days = pickMonth(computeChart(married), 2027, 3);
    const love = days.find((d) => d.kind === "love")!;
    assert.equal(love.label, "애정운 좋은 날");
    assert.match(love.line, /배우자|함께|고마운|가족/);
  });
});

describe("캘린더 파일(.ics) = 배경화면과 같은 날·같은 문장", () => {
  it("결제일 이후의 날만, 종일 일정, 제목은 종류 이름, 설명은 한 줄, 9시 알림", () => {
    const chart = computeChart(single);
    const cal = buildLuckyCalendar(chart);
    const out = buildOrderIcs({ orderId: "o_test1234567890", chart, asOfYmd: "2027-06-08" })!;
    assert.equal(out.fileName, "혜안아씨_2027_운세달력.ics");
    const ics = out.ics.replace(/\r\n /g, "");
    const expected = cal.months.flatMap((m) => m.days).filter((d) => d.date >= "2027-06-08");
    assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, expected.length);
    for (const d of expected) {
      assert.ok(ics.includes(`DTSTART;VALUE=DATE:${d.date.replace(/-/g, "")}`), d.date);
      assert.ok(ics.includes(`SUMMARY:`) && ics.includes(d.label));
      assert.ok(ics.includes(`DESCRIPTION:${d.line.replace(/,/g, "\\,")}`), d.line);
    }
    assert.ok(!ics.includes("DTSTART;VALUE=DATE:20270607"));
    assert.match(ics, /TRIGGER:PT9H/);
    assert.doesNotMatch(ics, /의 달 시작/, "예전 '달 시작' 일정은 없다");
  });
});

describe("메일 본문", () => {
  const chart = computeChart(married);
  const args = {
    name: "가명",
    chart,
    core: { oneLine: "핵심 한 줄 문장", months: [], keywords: [] } as never,
    introMarkdown: "첫마디 문장",
    tocTitles: ["첫째 장", "둘째 장"],
    viewUrl: "https://example.test/report/o_x?t=y",
    wallpapers: true,
    headerSrc: "cid:hyean-header",
  };
  const order = (s: string, marks: string[]) => {
    const at = marks.map((m) => s.indexOf(m));
    assert.ok(at.every((i) => i >= 0), `빠진 칸: ${marks.filter((_, i) => at[i] < 0).join(",")}`);
    assert.deepEqual([...at].sort((x, y) => x - y), at, `순서: ${marks.join(" → ")}`);
  };

  it("텍스트: 첫마디 → 첨부 파일 → 목차 → 리포트 화면 링크, '좋은 날'·'조심할 달' 목록은 없다", () => {
    const text = buildMailSummaryBody(args);
    order(text, ["첫마디 문장", "첨부 파일", "목차", "리포트 화면으로 바로 보기"]);
    assert.match(text, /배경화면 달력 이미지 12장/);
    // 운세 달력(.ics)은 첨부하지 않고 리포트 화면 버튼으로 안내한다
    assert.doesNotMatch(text, /캘린더 파일\(\.ics\)/);
    assert.match(text, /리포트 화면의 '캘린더에 추가' 버튼으로 받아/);
    assert.doesNotMatch(text, /월의 좋은 날/);
    assert.doesNotMatch(text, /조심할 달:/);
  });

  it("HTML: 표 배치, 머리 그림은 cid, 첫마디 → 첨부 파일 → 목차 → 버튼 순서, 달 미리보기 없음", () => {
    const html = buildMailSummaryHtml(args);
    assert.match(html, /<table role="presentation"/);
    assert.ok(html.includes('src="cid:hyean-header"'));
    order(html, ["첫마디 문장", ">첨부 파일<", ">목차<", ">리포트 화면으로 보기<"]);
    assert.doesNotMatch(html, /월의 좋은 날|hyean-month-preview/);
    assert.ok(Buffer.byteLength(html) < 100 * 1024);
  });

  it("배경화면 파일 이름", () => {
    assert.equal(wallpaperFileName(2027, 3), "혜안아씨_2027_03월_배경화면.jpg");
  });
});
