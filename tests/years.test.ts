import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getReportYears } from "../src/lib/years.ts";

function seoul(isoLocal: string): Date {
  // isoLocal is 'YYYY-MM-DDTHH:mm:ss' interpreted as Asia/Seoul
  return new Date(`${isoLocal}+09:00`);
}

describe("getReportYears", () => {
  const cases: { at: Date; review: number; main: number; next: number; label: string }[] = [
    { label: "2026-11-18", at: seoul("2026-11-18T12:00:00"), review: 2026, main: 2027, next: 2028 },
    { label: "2027-01-01", at: seoul("2027-01-01T00:00:00"), review: 2026, main: 2027, next: 2028 },
    { label: "2027-06-30", at: seoul("2027-06-30T12:00:00"), review: 2026, main: 2027, next: 2028 },
    { label: "2027-06-30 23:59:59", at: seoul("2027-06-30T23:59:59"), review: 2026, main: 2027, next: 2028 },
    { label: "2027-07-01 00:00:00", at: seoul("2027-07-01T00:00:00"), review: 2027, main: 2028, next: 2029 },
    { label: "2028-01-01", at: seoul("2028-01-01T00:00:00"), review: 2027, main: 2028, next: 2029 },
    {
      label: "2027-06-30T15:00:00Z (한국 7월 1일 0시)",
      at: new Date("2027-06-30T15:00:00Z"),
      review: 2027,
      main: 2028,
      next: 2029,
    },
  ];

  for (const c of cases) {
    it(c.label, () => {
      assert.deepEqual(getReportYears(c.at), {
        review: c.review,
        main: c.main,
        next: c.next,
      });
    });
  }
});
