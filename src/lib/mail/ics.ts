import type { ChartFacts } from "../saju/compute";
import { buildLuckyCalendar, type LuckyDay, type LuckyKind } from "../saju/lucky-days";

/**
 * 운세 달력(.ics) — 신년(main) 열두 달의 좋은 날·조심할 날(배경화면 달력 이미지와 같은 날·같은 문장).
 * 결제일 이후의 날만 넣는다. 파일명: 혜안아씨_{신년}_운세달력.ics
 */
function icsFileName(mainYear: number): string {
  return `혜안아씨_${mainYear}_운세달력.ics`;
}

const ICON: Record<LuckyKind, string> = { love: "💗", money: "💰", work: "💼", study: "📚", caution: "⚠️" };

function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 3.1: 한 줄은 75옥텟 이하. 넘으면 CRLF + 공백으로 접는다(UTF-8 글자 중간은 자르지 않는다). */
function foldIcsLine(line: string): string {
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
function buildIcs(args: {
  mainYear: number;
  days: LuckyDay[];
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
  for (const d of args.days) {
    const day = d.date.replace(/-/g, "");
    const title = `${ICON[d.kind]} [혜안] ${d.label}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:hyean-${seed}${d.date}-${d.kind}@saju`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${addDay(day)}`,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${escapeText(d.line)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "TRIGGER:PT9H",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(`${title} · ${d.line}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/** 주문 하나의 달력 파일(남은 날이 없으면 null). 메일 첨부와 리포트 화면 버튼이 같은 파일을 쓴다. */
export function buildOrderIcs(args: { orderId: string; chart: ChartFacts; asOfYmd: string }): { fileName: string; ics: string } | null {
  const cal = buildLuckyCalendar(args.chart);
  const days = cal.months.flatMap((m) => m.days).filter((d) => d.date >= args.asOfYmd);
  if (days.length === 0) return null;
  const ics = buildIcs({ mainYear: cal.year, days, uidSeed: args.orderId.replace(/-/g, "").slice(0, 12) });
  return { fileName: icsFileName(cal.year), ics };
}
