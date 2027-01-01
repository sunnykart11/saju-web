/**
 * 판매 가격을 정하는 단 한 곳(2026-12-23). 주문 금액(서버)·결제 직전 화면·결제창·메일·Meta 값이 모두 여기서 나온다.
 * 첫 정가는 products.ts의 price(실제로 판매해 온 가격)이고, 그 뒤 정가 변경은 REGULAR_PRICE_CHANGES에 시각과 함께 적는다.
 * 특가는 아래 PROMO 하나만 바꾸면 전체에 반영된다. 시작~끝(한국 시간) 사이에만 적용되고, 끝나면 그 시각의 정가가 된다(취소선·특가 문구도 사라진다).
 */
import { getProduct, type ProductId } from "./products";

export const PROMO = {
  productId: "lifetime" as ProductId,
  /** 특가 금액(원) — 바꾸면 전체에 반영 */
  price: 14900,
  /** 이 시각부터(포함) */
  startsAt: "2026-12-23T00:00:00+09:00",
  /** 이 시각부터 정가로 복귀(2026-12-31 23:59:59 KST까지 특가) */
  endsAt: "2027-01-01T00:00:00+09:00",
  /** 결제 직전 화면 표시 문구 */
  label: "12/31까지 한정 특가",
  /** 카운트다운에서 endsAt을 부르는 말(마지막 하루에만 보인다). endsAt을 바꾸면 같이 고친다 */
  endsWord: "오늘 밤 12시",
} as const;

/**
 * 정가 변경 예약: 시각이 되면 코드가 알아서 바꾼다(그 시각에 배포하지 않아도 된다).
 * 2027-01-01 0시: 연말 특가가 끝나는 순간 정가를 19,900원으로(2026-12-30 사용자 결정). 새 정가라 결제 직전 화면과 결제창에는 34,900원 취소선을 쓰지 않는다
 * (첫 화면의 혜안아씨 카드에만 처음 팔던 값으로 함께 보여 준다, firstPrice — 2027-01-01 사용자 결정)
 */
const REGULAR_PRICE_CHANGES: readonly { productId: ProductId; from: string; price: number }[] = [{ productId: "lifetime", from: "2027-01-01T00:00:00+09:00", price: 19900 }];

/** 그 시각의 정가(특가를 뺀 가격). 모르는 상품이면 null */
export function regularPrice(productId: string, now: Date = new Date()): number | null {
  const product = getProduct(productId);
  if (!product) return null;
  return REGULAR_PRICE_CHANGES.reduce((price, c) => (c.productId === productId && now.getTime() >= new Date(c.from).getTime() ? c.price : price), product.price);
}

/** 이 상품을 처음 팔던 값(전체 사주는 34,900원, 2026-12-22까지 실제로 받았다). 모르는 상품이면 null */
export const firstPrice = (productId: string): number | null => getProduct(productId)?.price ?? null;

export type PriceInfo = {
  /** 지금 받는 금액(원) */
  amount: number;
  /** 특가 중이면 취소선으로 보여 줄 정가, 아니면 null */
  listPrice: number | null;
  /** 특가 문구(특가 중일 때만) */
  promoLabel: string | null;
  /** 특가가 끝나는 시각(ISO, 특가 중일 때만) — 화면이 이 시각이 지나면 특가 표시를 스스로 감춘다 */
  promoEndsAt: string | null;
  /** 할인율(%, 내림 — 실제보다 크게 쓰지 않게). 특가 중일 때만 */
  discountPercent: number | null;
};

/** 할인율(%): (정가 − 특가) ÷ 정가, 소수점 아래 버림 */
export function discountPercentOf(listPrice: number, amount: number): number {
  return Math.floor(((listPrice - amount) / listPrice) * 100);
}

export function promoActive(productId: string, now: Date = new Date()): boolean {
  const t = now.getTime();
  return productId === PROMO.productId && t >= new Date(PROMO.startsAt).getTime() && t < new Date(PROMO.endsAt).getTime();
}

/** 지금 이 상품의 가격. 모르는 상품이면 null */
export function priceInfo(productId: string, now: Date = new Date()): PriceInfo | null {
  const regular = regularPrice(productId, now);
  if (regular == null) return null;
  if (promoActive(productId, now) && PROMO.price < regular) {
    return { amount: PROMO.price, listPrice: regular, promoLabel: PROMO.label, promoEndsAt: PROMO.endsAt, discountPercent: discountPercentOf(regular, PROMO.price) };
  }
  return { amount: regular, listPrice: null, promoLabel: null, promoEndsAt: null, discountPercent: null };
}

/** 특가가 끝나면 받을 가격(카운트다운에 쓴다). 특가 중이 아니거나 지금보다 오르지 않으면 null */
export function priceAfterPromo(info: PriceInfo): number | null {
  const next = info.promoEndsAt ? regularPrice(PROMO.productId, new Date(info.promoEndsAt)) : null;
  return next != null && next > info.amount ? next : null;
}

/** 화면에서 쓴다: 서버가 준 가격이라도 특가 끝 시각이 지났으면 그 시각의 정가로 바꿔 보여 준다(화면을 연 채 자정을 넘긴 경우) */
export function displayPrice(info: PriceInfo, now: Date = new Date()): PriceInfo {
  if (info.promoEndsAt && now.getTime() >= new Date(info.promoEndsAt).getTime() && info.listPrice != null) {
    return { amount: regularPrice(PROMO.productId, now) ?? info.listPrice, listPrice: null, promoLabel: null, promoEndsAt: null, discountPercent: null };
  }
  return info;
}
