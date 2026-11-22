/** 실제 실패 형태를 모사한 가짜 CoreInsight 응답 (PII 없음) */

export const CORE_WITH_PROSE = `
알겠어. CoreInsight를 정리하면 아래와 같아.

\`\`\`json
{
  "oneLine": "겉은 담담, 속은 계산이 많은 해",
  "keywords": ["비견", "수", "방향"],
  "strength": "balanced",
  "usefulElement": "토",
  "yearThemes": [
    {"year": 2026, "keyword": "정리", "score": 3},
    {"year": 2027, "keyword": "전환", "score": 4},
    {"year": 2028, "keyword": "확장", "score": 3}
  ],
  "months": [],
  "peakMoneyYm": "2027-03",
  "cautionYms": ["2026-11"],
  "luckyColor": "남색",
  "luckyNumber": 7,
  "luckyDirection": "북쪽"
}
\`\`\`

더 궁금한 점 있으면 물어봐.
`.trim();

export const CORE_TRUNCATED_JSON = `{
  "oneLine": "겉은 담담, 속은 계산이 많은 해",
  "keywords": ["비견", "수", "방향"],
  "strength": "balanced",
  "usefulElement": "토",
  "yearThemes": [
    {"year": 2026, "keyword": "정리", "score": 3},
    {"year": 2027, "keyword": "전환", "score": 4},
    {"year": 2028, "keyword": "확장", "score": 3}
  ],
  "months": [
    {"ym": "2026-01", "score": 3, "tag": "평이", "line": "기운이 잔잔해"}
`.trim();

export const CORE_MISSING_FIELDS = JSON.stringify({
  oneLine: "한 줄은 있어",
  keywords: ["a", "b"],
  strength: "maybe",
  months: [{ ym: "2026-01", score: 9, tag: "행운", line: "x" }],
  peakMoneyYm: "3월",
});

function buildValidMonths(): object[] {
  const out: object[] = [];
  for (const y of [2026, 2027, 2028]) {
    for (let m = 1; m <= 12; m++) {
      out.push({
        ym: `${y}-${String(m).padStart(2, "0")}`,
        score: ((m % 5) + 1) as 1 | 2 | 3 | 4 | 5,
        tag: m % 2 === 0 ? "평이" : "기회",
        line: `${y}-${m} 짧은 한 줄`,
      });
    }
  }
  return out;
}

export const CORE_VALID = JSON.stringify({
  oneLine: "겉은 담담, 속은 계산이 많은 해",
  keywords: ["비견", "수", "방향"],
  strength: "balanced",
  usefulElement: "토",
  yearThemes: [
    { year: 2026, keyword: "정리", score: 3 },
    { year: 2027, keyword: "전환", score: 4 },
    { year: 2028, keyword: "확장", score: 3 },
  ],
  months: buildValidMonths(),
  peakMoneyYm: "2027-03",
  cautionYms: ["2026-11", "2027-08"],
  luckyColor: "남색",
  luckyNumber: 7,
  luckyDirection: "북쪽",
});
