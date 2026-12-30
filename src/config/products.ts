type ProductTheme = {
  main: string;
  accent: string;
};

type ProductLanding = {
  hook: string;
  sub: string;
  cta: string;
};

export type Product = {
  id: string;
  enabled: boolean;
  title: string;
  description: string;
  price: number;
  listPrice: number | null;
  brand: string;
  character: string;
  theme: ProductTheme;
  sections: readonly string[];
  landing: ProductLanding;
};

export const PRODUCTS = {
  lifetime: {
    id: "lifetime",
    enabled: true,
    title: "혜안아씨의 {main} 신년운세 · 평생사주 총운",
    description:
      "타고난 사주팔자와 평생 대운을 분석하고, 지난 1년 복기와 신년운세를 월별로 상세히 풀이한다.",
    // 2026-12-31까지의 정가. 그 뒤 정가와 특가는 config/pricing.ts(2027-01-01부터 19,900원)
    price: 34900,
    listPrice: null,
    brand: "혜안아씨",
    character: "hyean",
    theme: { main: "#2B1E3F", accent: "#C9A35B" },
    sections: [
      "intro",
      "myeongsik",
      "daewoon",
      "threeYears",
      "money",
      "career",
      "love",
      "marriage",
      "health",
      "people",
      "gaewoon",
      "answer",
      "futureLetters",
    ],
    landing: {
      hook: "이 급변하는 시대에,\n어떻게 살아야 할지 막막하지?",
      sub: "걱정 마. 네 팔자에 다 적혀 있어. 내가 하나씩 알려줄게.",
      cta: "무료로 먼저 맛보기",
    },
  },
  love: {
    id: "love",
    enabled: false,
    title: "월하도령의 {main} 연애운 정밀편",
    description: "연애·인연의 흐름을 정밀하게 풀이합니다.",
    price: 9900,
    listPrice: null,
    brand: "월하도령",
    character: "wolha",
    theme: { main: "#3A1C2E", accent: "#D4A0A0" },
    sections: ["intro", "myeongsik", "love", "loveTiming", "gaewoon", "answer"],
    landing: {
      hook: "이 사람이 맞는 걸까?",
      sub: "붉은 실을 따라가 보자.",
      cta: "내 연애운 보기",
    },
  },
} as const satisfies Record<string, Product>;

export type ProductId = keyof typeof PRODUCTS;

export function getProduct(id: string): Product | undefined {
  const product = PRODUCTS[id as ProductId];
  return product;
}

export function formatProductTitle(
  title: string,
  years: { review: number; main: number },
): string {
  return title
    .replaceAll("{review}", String(years.review))
    .replaceAll("{main}", String(years.main));
}
