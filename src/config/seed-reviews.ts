/**
 * 관리 화면을 거치지 않고 첫 화면에 바로 보이는 후기(사용자가 리포트를 받은 분들께 직접 받아 옮긴 실제 후기, 2026-12-18 사용자 확인).
 * 글은 받은 그대로 둔다. 관리 화면에서 노출로 바꾼 후기 뒤에 이 순서대로 붙는다.
 */
import type { StripReview } from "@/lib/review-strip";
import type { PublicReview } from "@/lib/reviews";

export const SEED_REVIEWS: readonly PublicReview[] = [
  { name: "강*진", rating: 5, month: "2026.12", text: "사주 이런 거 반신반의하는 편인데 제 성격 설명하는 부분에서 소름 돋음ㅋㅋㅋ 특히 남들은 잘 모르는 제 성향까지 나와서 신기했어요." },
  { name: "김*우", rating: 5, month: "2026.12", text: "솔직히 별 기대 없이 봤는데 분량 실화인가요..? 이 가격에 이 정도 디테일이면 돈 안 아까움. 웬만한 오프라인 사주보다 나은 듯요." },
  { name: "허*연", rating: 5, month: "2026.12", text: "내년 운세가 궁금해서 봤는데 오히려 올해 복기 부분에서 소름... 올해 왜 그렇게 힘들었는지 이해되는 느낌이라 괜히 위로받았네요ㅠㅠ" },
  { name: "이*은", rating: 5, month: "2026.12", text: "월별 운세에 날짜별로 좋은 날, 조심할 날까지 알려주는 게 ㄹㅇ 좋네요. 달력 저장해두고 내년 내내 볼 듯ㅋㅋ" },
  { name: "박*현", rating: 5, month: "2026.12", text: "여기저기 사주 많이 봤는데 뻔한 소리가 별로 없어서 좋았어요. 타고난 기질이나 신살 풀이도 꽤 디테일함. 가격 대비 퀄 진짜 괜찮네요." },
];

/** 위 후기에서 한 마디씩 글자 그대로 따왔다(30자까지) */
const DECEMBER_LINES: readonly StripReview[] = [
  "제 성격 설명하는 부분에서 소름 돋음ㅋㅋㅋ",
  "웬만한 오프라인 사주보다 나은 듯요.",
  "올해 복기 부분에서 소름...",
  "달력 저장해두고 내년 내내 볼 듯ㅋㅋ",
  "가격 대비 퀄 진짜 괜찮네요.",
].map((text, i) => ({ text, who: null, month: SEED_REVIEWS[i].month }));

/** 2027년 1월에 손님에게 직접 들은 말(사용자가 실제 손님 말이라고 확인, 2027-01-01). 글자는 받은 그대로 둔다 */
const JANUARY_LINES: readonly StripReview[] = [
  { text: "신년이라서 재미삼아 했는데 나름 잘맞는 거 같네용ㅎㅎㅎㅎ", general: true },
  { text: "제자마다 성격 다른 거 웃긴", general: true },
  { text: "혜안 전체풀이 도낭까울까봐 걱정했는데혜자네요" },
  { text: "이런거안믿는데 얼추 맞는거같기도하고", general: true },
  { text: "저렴해서 고민 생길때마다 함 해보까 시퍼욬ㅋㅋ", general: true },
].map((r) => ({ ...r, who: null, month: "2027.01" }));

/** 첫 화면의 후기 줄에 늘 흐르는 한 줄(2027-01-01) */
export const SEED_LINES: readonly StripReview[] = [...DECEMBER_LINES, ...JANUARY_LINES];
