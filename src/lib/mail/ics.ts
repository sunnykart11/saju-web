import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";

/**
 * 운세 달력(.ics) — 신년(main) 12개월만.
 * 파일명: 혜안아씨_{신년}_운세달력.ics
 */
export function icsFileName(mainYear: number): string {
  return `혜안아씨_${mainYear}_운세달력.ics`;
}

type IcsMonth = {
  ym: string;
  jieqiDate: string;
  score: number;
  tag: string;
  line?: string;
};

/** 신년(main) 연도만, 아직 오지 않은 달 중 score>=4 또는 <=2 */
export function pickIcsMonths(
  chart: ChartFacts,
  core: CoreInsight,
  asOfYmd: string,
): IcsMonth[] {
  const main = chart.yearRoles.main;
  const byYm = new Map(core.months.map((m) => [m.ym, m]));
  const out: IcsMonth[] = [];
  for (const m of chart.monthly) {
    if (!m.ym.startsWith(`${main}-`)) continue;
    if (m.jieqiDate <= asOfYmd) continue;
    const c = byYm.get(m.ym);
    if (!c) continue;
    if (c.score >= 4 || c.score <= 2) {
      out.push({
        ym: m.ym,
        jieqiDate: m.jieqiDate,
        score: c.score,
        tag: c.tag,
      });
    }
  }
  return out;
}

function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** VEVENT 본문. 종일 + 오전 9시 VALARM. */
export function buildIcs(args: {
  mainYear: number;
  months: IcsMonth[];
}): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hyean//FortuneCalendar//KO",
    "CALSCALE:GREGORIAN",
  ];
  for (const m of args.months) {
    const day = m.jieqiDate.replace(/-/g, "");
    const title =
      m.score >= 4
        ? `🔮 [혜안] ${m.tag || "기회"}의 달 시작`
        : `⚠️ [혜안] ${m.tag || "주의"}의 달 시작`;
    const desc = m.line ? escapeText(m.line) : escapeText(`${args.mainYear}년 ${m.ym.slice(5)}월 · ${m.tag}`);
    lines.push(
      "BEGIN:VEVENT",
      `UID:hyean-${m.ym}@saju`,
      `DTSTAMP:${day}T000000Z`,
      `DTSTART;VALUE=DATE:${day}`,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${desc}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT0H",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(title)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
