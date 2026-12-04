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
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 3.1: 한 줄은 75옥텟 이하. 넘으면 CRLF + 공백으로 접는다(UTF-8 글자 중간은 자르지 않는다). */
export function foldIcsLine(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = Buffer.byteLength(ch, "utf8");
    if (bytes + b > limit) {
      out.push(cur);
      cur = " ";
      bytes = 1;
      limit = 75;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n");
}

function addDay(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function utcStamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/**
 * 운세 달력(.ics). 초대장이 아니라 "게시용 달력 파일"이다: METHOD:PUBLISH, ORGANIZER·ATTENDEE 없음.
 * 일정은 종일(DTSTART;VALUE=DATE, DTEND=다음 날), UID는 주문+달로 고유, 줄은 접고 CRLF로 끝낸다.
 */
export function buildIcs(args: {
  mainYear: number;
  months: IcsMonth[];
  /** UID를 주문마다 고유하게 하는 값(없으면 연도만) */
  uidSeed?: string;
  now?: Date;
}): string {
  const stamp = utcStamp(args.now ?? new Date());
  const seed = args.uidSeed ? `${args.uidSeed}-` : "";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hyean//FortuneCalendar//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(`혜안아씨 ${args.mainYear} 운세 달력`)}`,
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
      `UID:hyean-${seed}${m.ym}@saju`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${addDay(day)}`,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${desc}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "TRIGGER:PT9H",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(title)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/** 주문 하나의 달력 파일(일정이 없으면 null). 메일 첨부와 리포트 화면 버튼이 같은 파일을 쓴다. */
export function buildOrderIcs(args: {
  orderId: string;
  chart: ChartFacts;
  core: CoreInsight;
  asOfYmd: string;
}): { fileName: string; ics: string } | null {
  const months = pickIcsMonths(args.chart, args.core, args.asOfYmd);
  if (months.length === 0) return null;
  const ics = buildIcs({ mainYear: args.chart.yearRoles.main, months, uidSeed: args.orderId.replace(/-/g, "").slice(0, 12) });
  return { fileName: icsFileName(args.chart.yearRoles.main), ics };
}
