/**
 * 첫 화면에서 제자들 위로 흐르는 후기 줄(2027-01-01). 실제로 받은 후기만 흐르고, 시각도 실제로 쓴 시각이다(지어낸 후기는 쓰지 않는다).
 * 브라우저와 서버가 같이 쓴다
 */
import type { DiscipleId } from "@/config/disciples";

/** 한 줄 후기의 글자 수 상한(제자와의 첫 상담 뒤에 받는 후기도 이만큼만 받는다) */
export const LINE_MAX = 30;

/**
 * who: 어느 제자와 상담하고 쓴 것인가. null이면 혜안아씨 전체 사주. general: 어느 상품 이야기인지 모르는 말(이름표를 '혜안아씨'로만 단다).
 * at: 쓴 시각(옮겨 적은 후기는 달까지만 안다: month)
 */
export type StripReview = { text: string; who: DiscipleId | null; general?: boolean } & ({ at: string } | { month: string });

/** 긴 후기는 첫 문장만, 그것도 길면 잘라서 …을 붙인다 */
export function lineOf(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  if ([...one].length <= LINE_MAX) return one;
  const first = one.match(/^.+?[.!?~]+(?=\s|$)/)?.[0] ?? one;
  const chars = [...first];
  return chars.length <= LINE_MAX ? first : `${chars.slice(0, LINE_MAX - 1).join("").trimEnd()}…`;
}

const seoulMonth = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit" }).format(ms);

/** 쓴 지 얼마나 됐는지. 실제 시각에서 계산하므로 어느 기기로 봐도 같고, 시간이 가면 늘어난다 */
export function agoText(r: StripReview, nowMs: number): string {
  const monthText = (ym: string) => `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월`;
  if ("month" in r) return monthText(r.month);
  const min = Math.floor(Math.max(0, nowMs - Date.parse(r.at)) / 60_000);
  if (min < 1) return "방금 전";
  if (min < 60) return `${min}분 전`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}시간 전`;
  return min < 30 * 24 * 60 ? `${Math.floor(min / (24 * 60))}일 전` : monthText(seoulMonth(Date.parse(r.at)));
}

/** 섞은 순서. 같은 때에 들어오면 누구에게나 같은 순서이고(seed), 한 바퀴를 다 돌 때까지 같은 후기가 다시 나오지 않는다 */
export function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = (seed % 2147483646) + 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
