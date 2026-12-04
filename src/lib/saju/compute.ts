import type { ChildrenStatus, MaritalStatus } from "./marital.ts";
import { Lunar, Solar } from "lunar-javascript";
import { getReportYears } from "../years.ts";
import { buildGaewoon, type GaewoonFacts, type UsefulElementReason } from "./gaewoon.ts";
import { pickUsefulElement } from "./analysis/useful.ts";
import { addMinutes, birthClocks, type WallTime } from "./korea-dst.ts";

export type Pillar = {
  stem: string;
  branch: string;
  stemKo: string;
  branchKo: string;
  element: [string, string];
  tenGod: [string, string];
};

export type ChartFacts = {
  name: string;
  gender: "M" | "F";
  age: number;
  /** 출생 연도(양력). 연도별 나이 = 연도 − birthYear (saju/age.ts) */
  birthYear: number;
  birthTimeKnown: boolean;
  asOf: string;
  pillars: { year: Pillar; month: Pillar; day: Pillar; hour: Pillar | null };
  ilju: string;
  dayMaster: { stem: string; element: string };
  elementCount: { wood: number; fire: number; earth: number; metal: number; water: number };
  missingElements: string[];
  excessElements: string[];
  /** 코드로 정한 쓰임 기운 (조후 → 억부) */
  usefulElement: string;
  /** 용신 판정 근거 (단계·강약 점수) — 📜 근거 줄에 사용 */
  usefulElementReason: UsefulElementReason;
  /** usefulElement → 색·방향·숫자·계절 (모든 장이 이 값만 사용) */
  gaewoon: GaewoonFacts;
  sinsal: string[];
  daewoon: { startAge: number; classicStartAge?: number; startYear: number; startDate?: string; stem: string; branch: string }[];
  currentDaewoonIndex: number;
  nextDaewoonDate: string;
  yearly: { year: number; stem: string; branch: string; tenGod: [string, string]; tense: "past" | "current" | "future" }[];
  monthly: {
    ym: string;
    jieqiDate: string;
    stem: string;
    branch: string;
    tenGod: [string, string];
    tense: "past" | "current" | "future";
  }[];
  yearRoles: { review: number; main: number };
  concern: string;
  question: string | null;
  maritalStatus: MaritalStatus;
  /** 자녀 유무. 없으면 말하지 않을래(unknown) */
  children?: ChildrenStatus;
};

export type ComputeInput = {
  name: string;
  gender: "M" | "F";
  calendar: "solar" | "lunar";
  year: number;
  month: number;
  day: number;
  isLeapMonth?: boolean;
  hour: number | null;
  minute: number | null;
  concern: string;
  question: string | null;
  maritalStatus: MaritalStatus;
  children?: ChildrenStatus;
  /** 결제 승인 시각. 없으면 이 시각으로 세운·월운 시제를 정한다. */
  asOf: string;
};

const GAN = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
const GAN_KO = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"] as const;
const ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;
const ZHI_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"] as const;
const GAN_EL_KO = ["목", "목", "화", "화", "토", "토", "금", "금", "수", "수"] as const;
const GAN_EL = ["wood", "wood", "fire", "fire", "earth", "earth", "metal", "metal", "water", "water"] as const;
const ZHI_EL_KO = ["수", "토", "목", "목", "토", "화", "화", "토", "금", "금", "토", "수"] as const;
const ZHI_EL = ["water", "earth", "wood", "wood", "earth", "fire", "fire", "earth", "metal", "metal", "earth", "water"] as const;
const ZHI_MAIN = ["癸", "己", "甲", "乙", "戊", "丙", "丁", "己", "庚", "辛", "戊", "壬"] as const;

const EL_KO: Record<(typeof GAN_EL)[number], string> = {
  wood: "목",
  fire: "화",
  earth: "토",
  metal: "금",
  water: "수",
};

const MONTH_JIE = [
  "",
  "小寒",
  "立春",
  "惊蛰",
  "清明",
  "立夏",
  "芒种",
  "小暑",
  "立秋",
  "白露",
  "寒露",
  "立冬",
  "大雪",
] as const;

const YEOKMA: Record<string, string> = {
  寅: "申", 午: "申", 戌: "申",
  巳: "亥", 酉: "亥", 丑: "亥",
  申: "寅", 子: "寅", 辰: "寅",
  亥: "巳", 卯: "巳", 未: "巳",
};
const DOHWA: Record<string, string> = {
  寅: "卯", 午: "卯", 戌: "卯",
  巳: "午", 酉: "午", 丑: "午",
  申: "酉", 子: "酉", 辰: "酉",
  亥: "子", 卯: "子", 未: "子",
};
const HWAGAE: Record<string, string> = {
  寅: "戌", 午: "戌", 戌: "戌",
  巳: "丑", 酉: "丑", 丑: "丑",
  申: "辰", 子: "辰", 辰: "辰",
  亥: "未", 卯: "未", 未: "未",
};
const CHEONEUL: Record<string, string[]> = {
  甲: ["丑", "未"], 戊: ["丑", "未"], 庚: ["丑", "未"],
  乙: ["子", "申"], 己: ["子", "申"],
  丙: ["亥", "酉"], 丁: ["亥", "酉"],
  壬: ["巳", "卯"], 癸: ["巳", "卯"],
  辛: ["午", "寅"],
};

const PRODUCES: Record<string, string> = {
  wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood",
};

function ganIndex(stem: string): number {
  const i = GAN.indexOf(stem as (typeof GAN)[number]);
  if (i < 0) throw new Error(`unknown stem ${stem}`);
  return i;
}

function zhiIndex(branch: string): number {
  const i = ZHI.indexOf(branch as (typeof ZHI)[number]);
  if (i < 0) throw new Error(`unknown branch ${branch}`);
  return i;
}

function tenGod(dayStem: string, otherStem: string): string {
  const d = ganIndex(dayStem);
  const o = ganIndex(otherStem);
  const samePolarity = d % 2 === o % 2;
  const de = GAN_EL[d];
  const oe = GAN_EL[o];
  let kind: 0 | 1 | 2 | 3 | 4;
  if (de === oe) kind = 0;
  else if (PRODUCES[de] === oe) kind = 1;
  else if (PRODUCES[oe] === de) kind = 4;
  else if (PRODUCES[PRODUCES[de]] === oe) kind = 2;
  else kind = 3;
  const table = [
    ["비견", "겁재"],
    ["식신", "상관"],
    ["편재", "정재"],
    ["편관", "정관"],
    ["편인", "정인"],
  ];
  return table[kind][samePolarity ? 0 : 1];
}

function seoulParts(at: Date): WallTime & { second: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: n("year"), month: n("month"), day: n("day"), hour: n("hour"), minute: n("minute"), second: n("second") };
}

function formatSeoul(at: Date): string {
  const p = seoulParts(at);
  const z = (v: number) => String(v).padStart(2, "0");
  return `${p.year}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}:${z(p.second)}+09:00`;
}

function ymd(w: WallTime): string {
  const z = (v: number) => String(v).padStart(2, "0");
  return `${w.year}-${z(w.month)}-${z(w.day)}`;
}

function wallKey(w: WallTime): number {
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
}

function solarOf(w: WallTime): Solar {
  return Solar.fromYmdHms(w.year, w.month, w.day, w.hour, w.minute, 0);
}

function toSolarDate(input: ComputeInput): WallTime {
  if (input.calendar === "solar") {
    return { year: input.year, month: input.month, day: input.day, hour: input.hour ?? 12, minute: input.minute ?? 0 };
  }
  const month = input.isLeapMonth ? -input.month : input.month;
  const lunar = Lunar.fromYmd(input.year, month, input.day);
  const solar = lunar.getSolar();
  return {
    year: solar.getYear(),
    month: solar.getMonth(),
    day: solar.getDay(),
    hour: input.hour ?? 12,
    minute: input.minute ?? 0,
  };
}

function hourBranchIndex(hour: number): number {
  if (hour === 23) return 0;
  return Math.floor((hour + 1) / 2) % 12;
}

function hourStem(dayStem: string, branchIndex: number): string {
  const start = [0, 2, 4, 6, 8, 0, 2, 4, 6, 8][ganIndex(dayStem)];
  return GAN[(start + branchIndex) % 10];
}

function makePillar(stem: string, branch: string, dayStem: string): Pillar {
  const gi = ganIndex(stem);
  const zi = zhiIndex(branch);
  return {
    stem,
    branch,
    stemKo: GAN_KO[gi],
    branchKo: ZHI_KO[zi],
    element: [GAN_EL_KO[gi], ZHI_EL_KO[zi]],
    tenGod: [tenGod(dayStem, stem), tenGod(dayStem, ZHI_MAIN[zi])],
  };
}

function dayPillarDate(hourWall: WallTime, timeKnown: boolean): WallTime {
  if (!timeKnown) return { ...hourWall, hour: 12, minute: 0 };
  if (hourWall.hour === 23) return addMinutes(hourWall, 60);
  return hourWall;
}

function wallFromSolar(solar: { getYear(): number; getMonth(): number; getDay(): number; getHour(): number; getMinute(): number }): WallTime {
  return {
    year: solar.getYear(),
    month: solar.getMonth(),
    day: solar.getDay(),
    hour: solar.getHour(),
    minute: solar.getMinute(),
  };
}

function getTerm(year: number, name: string): WallTime {
  for (const anchorMonth of [6, 2, 1, 12]) {
    const table = Solar.fromYmd(year, anchorMonth, 15).getLunar().getJieQiTable();
    const solar = table[name];
    if (!solar) continue;
    const w = wallFromSolar(solar);
    if (w.year === year) return w;
  }
  throw new Error(`절기를 찾지 못했습니다: ${year} ${name}`);
}

function cstToKst(cst: WallTime): WallTime {
  return addMinutes(cst, 60);
}

function ganZhiOfMonth(cst: WallTime): { stem: string; branch: string } {
  const lunar = solarOf(addMinutes(cst, 1)).getLunar();
  const gz = lunar.getMonthInGanZhiExact();
  return { stem: gz[0], branch: gz[1] };
}

function ganZhiOfYear(cstAfterLichun: WallTime): { stem: string; branch: string } {
  const gz = solarOf(cstAfterLichun).getLunar().getYearInGanZhiByLiChun();
  return { stem: gz[0], branch: gz[1] };
}

/** 년주는 입춘 시각을 넘긴 뒤에 바뀐다. 라이브러리 년주는 입춘일 0시부터 넘어가므로, 그 당일 절입 전에는 전날을 본다. */
function yearGanZhiAt(cst: WallTime): { stem: string; branch: string } {
  const lichun = getTerm(cst.year, "立春");
  const probe = wallKey(cst) < wallKey(lichun) ? addMinutes(lichun, -24 * 60) : addMinutes(lichun, 60);
  return ganZhiOfYear(probe);
}

function tenseOf(start: WallTime, end: WallTime, asOf: WallTime): "past" | "current" | "future" {
  const a = wallKey(asOf);
  if (a < wallKey(start)) return "future";
  if (a >= wallKey(end)) return "past";
  return "current";
}

/** 절기까지 연·월·일. 15일 이상은 한 달, 6개월 이상은 한 해. 1년 미만이고 나머지가 있으면 1. 반환값은 대운수다. */
function roundDaewoonYears(years: number, months: number, days: number): number {
  let y = years;
  let m = months;
  if (days >= 15) m += 1;
  y += Math.floor(m / 12);
  m %= 12;
  if (m >= 6) y += 1;
  if (y === 0 && (months > 0 || days > 0)) return 1;
  return y;
}

function manAge(birth: WallTime, asOf: WallTime): number {
  let age = asOf.year - birth.year;
  if (asOf.month < birth.month || (asOf.month === birth.month && asOf.day < birth.day)) age -= 1;
  return age;
}

export function computeChart(input: ComputeInput): ChartFacts {
  const asOfDate = new Date(input.asOf);
  const asOfWall = seoulParts(asOfDate);
  const recorded = toSolarDate(input);
  const timeKnown = input.hour !== null;
  const clocks = birthClocks({
    year: recorded.year,
    month: recorded.month,
    day: recorded.day,
    hour: timeKnown ? input.hour! : 12,
    minute: timeKnown ? (input.minute ?? 0) : 0,
  });

  const dayDate = dayPillarDate(clocks.hour, timeKnown);
  const dayGz = solarOf({ ...dayDate, hour: 12, minute: 0 }).getLunar().getDayInGanZhi();
  const dayStem = dayGz[0];
  const dayBranch = dayGz[1];

  const cstLunar = solarOf(clocks.cst).getLunar();
  const yearGz = yearGanZhiAt(clocks.cst);
  const monthGz = cstLunar.getMonthInGanZhiExact();

  let hourPillar: Pillar | null = null;
  if (timeKnown) {
    const zi = hourBranchIndex(clocks.hour.hour);
    hourPillar = makePillar(hourStem(dayStem, zi), ZHI[zi], dayStem);
  }

  const yearPillar = makePillar(yearGz.stem, yearGz.branch, dayStem);
  const monthPillar = makePillar(monthGz[0], monthGz[1], dayStem);
  const dayPillar = makePillar(dayStem, dayBranch, dayStem);

  const chars: { el: (typeof GAN_EL)[number] }[] = [];
  const pushEl = (stem: string, branch: string) => {
    chars.push({ el: GAN_EL[ganIndex(stem)] }, { el: ZHI_EL[zhiIndex(branch)] });
  };
  pushEl(yearPillar.stem, yearPillar.branch);
  pushEl(monthPillar.stem, monthPillar.branch);
  pushEl(dayPillar.stem, dayPillar.branch);
  if (hourPillar) pushEl(hourPillar.stem, hourPillar.branch);

  const elementCount = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  for (const c of chars) elementCount[c.el] += 1;
  const missingElements = (Object.keys(elementCount) as (keyof typeof elementCount)[])
    .filter((k) => elementCount[k] === 0)
    .map((k) => EL_KO[k]);
  const excessElements = (Object.keys(elementCount) as (keyof typeof elementCount)[])
    .filter((k) => elementCount[k] >= 3)
    .map((k) => EL_KO[k]);

  const branches = [yearPillar.branch, monthPillar.branch, dayPillar.branch, hourPillar?.branch].filter(
    (b): b is string => Boolean(b),
  );
  const sinsal: string[] = [];
  if (CHEONEUL[dayStem].some((b) => branches.includes(b))) sinsal.push("천을귀인");
  if (branches.includes(YEOKMA[dayBranch])) sinsal.push("역마");
  if (branches.includes(DOHWA[dayBranch])) sinsal.push("도화");
  if (branches.includes(HWAGAE[dayBranch])) sinsal.push("화개");

  const eight = solarOf(clocks.cst).getLunar().getEightChar();
  const yun = eight.getYun(input.gender === "M" ? 1 : 0, 2);
  const daYunList = yun.getDaYun(12);
  const offsetYears = roundDaewoonYears(yun.getStartYear(), yun.getStartMonth(), yun.getStartDay());
  const firstStart = yun.getStartSolar();
  const startWalls = Array.from({ length: 12 }, (_, i) => cstToKst(wallFromSolar(firstStart.nextYear(i * 10))));
  const daewoon = daYunList.slice(1, 11).map((d, i) => {
    const gz = d.getGanZhi();
    return {
      // 대운 시작 나이 = 시작 날짜 기준 정확한 만 나이(saju/age.ts)
      startAge: manAge(recorded as WallTime, startWalls[i]),
      // 만세력식 대운수(반올림). 외부 대조 검증용으로만 보관한다
      classicStartAge: offsetYears + i * 10,
      // 시작 연도 = 시작 날짜의 해(프롬프트·감사가 같은 값을 보게). 만세력식 반올림 연도(출생 연도 + 대운수)와 1년 어긋날 수 있다
      startYear: Number(ymd(startWalls[i]).slice(0, 4)),
      startDate: ymd(startWalls[i]),
      stem: gz[0],
      branch: gz[1],
    };
  });

  let currentDaewoonIndex = -1;
  for (let i = 0; i < daewoon.length; i++) {
    const start = startWalls[i];
    const next = startWalls[i + 1];
    if (wallKey(asOfWall) >= wallKey(start) && (!next || wallKey(asOfWall) < wallKey(next))) {
      currentDaewoonIndex = i;
      break;
    }
  }
  const nextDaewoonDate = ymd(startWalls[currentDaewoonIndex + 1] ?? startWalls[0]);

  const yearRoles = getReportYears(asOfDate);
  const years = [yearRoles.review, yearRoles.main];
  const lichunKst = (year: number) => cstToKst(getTerm(year, "立春"));
  const yearly = years.map((year) => {
    const start = lichunKst(year);
    const end = lichunKst(year + 1);
    const gz = ganZhiOfYear(addMinutes(getTerm(year, "立春"), 24 * 60));
    return {
      year,
      stem: gz.stem,
      branch: gz.branch,
      tenGod: [tenGod(dayStem, gz.stem), tenGod(dayStem, ZHI_MAIN[zhiIndex(gz.branch)])] as [string, string],
      tense: tenseOf(start, end, asOfWall),
    };
  });

  const monthly: ChartFacts["monthly"] = [];
  for (const year of years) {
    for (let month = 1; month <= 12; month++) {
      const jie = MONTH_JIE[month];
      const cst = getTerm(year, jie);
      const start = cstToKst(cst);
      const gz = ganZhiOfMonth(cst);
      // 월별 시제는 결제일의 달력 월을 '지금 달'로 본다(절기 시각과 상관없이): 이전 달=지난 달, 같은 달=지금 달, 이후=앞으로
      const ymKey = `${year}-${String(month).padStart(2, "0")}`;
      const asOfYm = `${asOfWall.year}-${String(asOfWall.month).padStart(2, "0")}`;
      monthly.push({
        ym: ymKey,
        jieqiDate: ymd(start),
        stem: gz.stem,
        branch: gz.branch,
        tenGod: [tenGod(dayStem, gz.stem), tenGod(dayStem, ZHI_MAIN[zhiIndex(gz.branch)])],
        tense: ymKey < asOfYm ? "past" : ymKey === asOfYm ? "current" : "future",
      });
    }
  }

  return {
    name: input.name,
    gender: input.gender,
    age: manAge(recorded, asOfWall),
    birthYear: recorded.year,
    birthTimeKnown: timeKnown,
    asOf: formatSeoul(asOfDate),
    pillars: { year: yearPillar, month: monthPillar, day: dayPillar, hour: hourPillar },
    ilju: `${GAN_KO[ganIndex(dayStem)]}${ZHI_KO[zhiIndex(dayBranch)]}`,
    dayMaster: { stem: dayStem, element: GAN_EL_KO[ganIndex(dayStem)] },
    elementCount,
    missingElements,
    excessElements,
    ...(() => {
      // 용신은 해석 엔진 한 곳에서만 정한다(analysis/useful.ts)
      const picked = pickUsefulElement({
        gender: input.gender,
        pillars: {
          year: { stem: yearPillar.stem, branch: yearPillar.branch },
          month: { stem: monthPillar.stem, branch: monthPillar.branch },
          day: { stem: dayPillar.stem, branch: dayPillar.branch },
          hour: hourPillar ? { stem: hourPillar.stem, branch: hourPillar.branch } : null,
        },
        reviewYear: yearRoles.review,
        mainYear: yearRoles.main,
      });
      return {
        usefulElement: picked.element,
        usefulElementReason: picked.reason,
        gaewoon: buildGaewoon(picked.element),
      };
    })(),
    sinsal,
    daewoon,
    currentDaewoonIndex,
    nextDaewoonDate,
    yearly,
    monthly,
    yearRoles,
    concern: input.concern,
    question: input.question,
    maritalStatus: input.maritalStatus,
    children: input.children ?? "unknown",
  };
}

