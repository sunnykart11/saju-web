declare module "lunar-javascript" {
  export class Solar {
    static fromYmd(y: number, m: number, d: number): Solar;
    static fromYmdHms(
      y: number | string,
      m: number | string,
      d: number | string,
      h: number | string,
      min: number | string,
      s: number | string,
    ): Solar;
    getYear(): number;
    getMonth(): number;
    getDay(): number;
    getHour(): number;
    getMinute(): number;
    getLunar(): Lunar;
    toYmd(): string;
    toYmdHms(): string;
    nextYear(years: number): Solar;
  }

  export class Lunar {
    static fromYmd(y: number, m: number, d: number): Lunar;
    static fromYmdHms(
      y: number,
      m: number,
      d: number,
      h: number,
      min: number,
      s: number,
    ): Lunar;
    static fromYmd(y: number, m: number, d: number, leap?: boolean): Lunar;
    getSolar(): Solar;
    getEightChar(): EightChar;
    getYearInGanZhi(): string;
    getYearInGanZhiByLiChun(): string;
    getYearInGanZhiExact(): string;
    getMonthInGanZhi(): string;
    getMonthInGanZhiExact(): string;
    getDayInGanZhi(): string;
    getTimeInGanZhi(): string;
    getJieQiTable(): Record<string, Solar>;
    getPrevJie(): JieQi | null;
    getNextJie(): JieQi | null;
    getPrevQi(): JieQi | null;
    getNextQi(): JieQi | null;
    getMonth(): number;
    getYear(): number;
    getDay(): number;
  }

  export class JieQi {
    getName(): string;
    getSolar(): Solar;
  }

  export class EightChar {
    getYear(): string;
    getMonth(): string;
    getDay(): string;
    getTime(): string;
    getYearGan(): string;
    getYearZhi(): string;
    getMonthGan(): string;
    getMonthZhi(): string;
    getDayGan(): string;
    getDayZhi(): string;
    getTimeGan(): string;
    getTimeZhi(): string;
    getYearHideGan(): string[];
    getMonthHideGan(): string[];
    getDayHideGan(): string[];
    getTimeHideGan(): string[];
    getYearShiShenGan(): string;
    getMonthShiShenGan(): string;
    getDayShiShenGan(): string;
    getTimeShiShenGan(): string;
    getYearShiShenZhi(): string[];
    getMonthShiShenZhi(): string[];
    getDayShiShenZhi(): string[];
    getTimeShiShenZhi(): string[];
    getYun(gender: number, sect?: number): Yun;
    setSect(sect: number): void;
    getSect(): number;
  }

  export class Yun {
    isForward(): boolean;
    getStartYear(): number;
    getStartMonth(): number;
    getStartDay(): number;
    getStartSolar(): Solar;
    getDaYun(n?: number): DaYun[];
  }

  export class DaYun {
    getStartYear(): number;
    getEndYear(): number;
    getStartAge(): number;
    getEndAge(): number;
    getGanZhi(): string;
    getIndex(): number;
  }
}
