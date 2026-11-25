import { formatProductTitle, getProduct } from "@/config/products";
import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";
import { nameWithAYa } from "../saju/name";

function formatPrice(n: number): string {
  return n.toLocaleString("ko-KR");
}

/** 메일 제목 — PRD 7-5 */
export function mailSubject(name: string, mainYear: number): string {
  return `[혜안아씨] ${name}, 네 ${mainYear} 신년운세 · 평생사주 총운이 도착했다`;
}

/**
 * 메일 요약 본문(텍스트). 풀 리포트는 HTML 첨부.
 * 가격·상품명은 products.ts 기준.
 */
export function buildMailSummaryBody(args: {
  name: string;
  chart: ChartFacts;
  core: CoreInsight;
  introMarkdown?: string;
  productId?: string;
}): string {
  const product = getProduct(args.productId ?? "lifetime");
  const years = args.chart.yearRoles;
  const title = product
    ? formatProductTitle(product.title, years)
    : `혜안아씨의 ${years.main} 신년운세 · 평생사주 총운`;
  const price = product?.price ?? getProduct("lifetime")!.price;

  const peak = args.core.months.filter((m) => m.score >= 4 && m.ym.startsWith(`${years.main}-`));
  const caution = args.core.months.filter((m) => m.score <= 2 && m.ym.startsWith(`${years.main}-`));
  const peakLine =
    peak.length > 0
      ? `기회의 달: ${peak.map((m) => `${m.ym.slice(5)}월(${m.tag})`).join(", ")}`
      : "기회의 달: 첨부 달력을 봐";
  const cautionLine =
    caution.length > 0
      ? `조심할 달: ${caution.map((m) => `${m.ym.slice(5)}월(${m.tag})`).join(", ")}`
      : "조심할 달: 첨부 달력을 봐";

  const intro = (args.introMarkdown ?? args.core.oneLine).replace(/^##\s+.+\n+/, "").trim();
  const gaewoon = args.chart.gaewoon;

  return [
    `${nameWithAYa(args.name)}, ${title}이 도착했어.`,
    "",
    intro.slice(0, 600),
    "",
    peakLine,
    cautionLine,
    `개운: ${gaewoon.colors.join("·")} · ${gaewoon.directions.join("·")} · ${gaewoon.season}`,
    "",
    "자세한 풀이는 HTML 첨부 파일을 폰으로 열어봐.",
    "이 메일을 지우면 다시 볼 수 없어. 보관함에 넣어두렴.",
    "",
    `— 혜안아씨 · ${formatPrice(price)}원`,
  ].join("\n");
}
