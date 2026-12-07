import type { PartA, PartB, PartC, ReportContent, Skeleton } from "./types";

/** 뼈대 + 본문 A·B·C → 저장하는 리포트 하나. 열두 달은 달 이름·별점(뼈대)과 본문(B)을 합친다. 문장은 고치지 않는다 */
export function assemble(skeleton: Skeleton, a: PartA, b: PartB, c: PartC): ReportContent {
  const { monthBodies, ...restB } = b;
  return {
    ...a,
    ...restB,
    ...c,
    skeleton,
    oneLine: skeleton.oneLine,
    keywords: skeleton.keywords,
    daewoonLabels: skeleton.daewoonLabels,
    twoYears: skeleton.twoYears,
    months: [...skeleton.months]
      .sort((x, y) => x.month - y.month)
      .map((m) => ({ month: m.month, tag: m.tag, stars: m.stars, body: monthBodies.find((x) => x.month === m.month)?.body ?? "" })),
  };
}
