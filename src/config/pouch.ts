/**
 * 복주머니 가격표와 환불 셈(제자 상담소, 2026-12-31 사용자 결정). 화면·주문·환불·약관이 모두 이 값만 쓴다.
 * 질문 하나에 복주머니 1개. 유효기간은 없다. 산 지 7일 안이면 안 쓴 만큼 돌려준다: 낸 돈 − 쓴 개수 × 990원. 선물은 환불하지 않고 먼저 쓴다.
 */
export type PouchPack = { id: string; count: number; price: number; note?: string };

export const POUCH_UNIT_PRICE = 990;
export const POUCH_PACKS: readonly PouchPack[] = [
  { id: "p1", count: 1, price: 990 },
  { id: "p3", count: 3, price: 2900 },
  { id: "p5", count: 5, price: 4800 },
  { id: "p11", count: 11, price: 9900, note: "10개 + 1개 더" },
];
/** 가입 선물 */
export const SIGNUP_GIFT = 1;
export const POUCH_REFUND_DAYS = 7;

export const getPouchPack = (id: unknown): PouchPack | undefined => POUCH_PACKS.find((p) => p.id === id);
/** 결제창·카드 전표에 보이는 상품명 */
export const pouchOrderName = (count: number): string => `복주머니 ${count}개`;
/** 주문 기록의 상품 번호(리포트 상품과 겹치지 않게) */
export const pouchProductId = (count: number): string => `pouch-${count}`;

/** 산 묶음 하나의 환불 금액. used = 그 묶음에서 쓴 개수 */
export function pouchRefundAmount(paid: number, count: number, used: number): number {
  if (used >= count) return 0;
  return Math.max(0, paid - Math.max(0, used) * POUCH_UNIT_PRICE);
}
