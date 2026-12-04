/**
 * 감사가 잡은 위반 중 코드가 정답을 아는 것(2026-12-04): AI에게 다시 쓰게 하지 않고 그 문장만 코드가 고친다(삭제 아님).
 *  - 나이 불일치(연도 있음): 문장의 나이를 (연도 − 출생 연도)로 바꾼다. 감사 메모의 "N년의 코드 나이는 W살(문장의 X)"를 쓴다.
 *  - 나이 불일치(연도 없음): 계산값과 맞는지 확인할 수 없는 나이 표현("22세 때")만 뺀다.
 */
import type { DepthFinding } from "./audit-depth";

const YEARED = /(\d{4})년의 코드 나이는 (\d+)살\(문장의 (\d+)\)/;
const NO_YEAR = /연도 없이 쓴 나이 (\d+)은/;

/** "22세 때 이미"처럼 나이와 그 뒤 때·무렵·쯤을 한 덩어리로 뺀다 */
export function dropAgePhrase(sentence: string, age: number): string {
  const re = new RegExp(`${age}\\s*(?:세|살)\\s*(?:때|무렵|쯤|경|이던|이었던)?(?:에는|에|의|부터)?\\s*`);
  const out = sentence.replace(re, "").replace(/\s{2,}/g, " ").replace(/^\s+/, "");
  return out === sentence ? sentence : out;
}

export function fixAgeFindings(markdown: string, findings: readonly DepthFinding[]): string {
  let md = markdown;
  for (const f of findings) {
    if (f.sev !== "F" || f.code !== "나이 불일치" || !f.snippet || !md.includes(f.snippet)) continue;
    const y = YEARED.exec(f.note ?? "");
    if (y) {
      const want = y[2];
      const wrong = Number(y[3]);
      const next = f.snippet.replace(new RegExp(`(?<!\\d)${wrong}(\\s*(?:세|살))`), `${want}$1`);
      if (next !== f.snippet) md = md.replace(f.snippet, next);
      continue;
    }
    const n = NO_YEAR.exec(f.note ?? "");
    if (n) {
      const next = dropAgePhrase(f.snippet, Number(n[1]));
      if (next !== f.snippet) md = md.replace(f.snippet, next);
    }
  }
  return md;
}
