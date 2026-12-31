import { discipleMode } from "@/config/disciples";
import { settleAsk } from "@/lib/disciple/ask";
import { json } from "@/lib/member/api";
import { emailConfigured } from "@/lib/member/email-code";
import { giveSignupGift, type GiftResult } from "@/lib/member/gift";
import { kakaoConfigured } from "@/lib/member/kakao";
import { birthOf, contactLabel, type LoginVia, type MemberBirth } from "@/lib/member/members";
import { pouchBalance, pouchLog, type PouchLog } from "@/lib/member/pouch";
import { deviceIdOf, readMember, setDeviceCookie } from "@/lib/member/session";
import { refundablePouches, type RefundablePouch } from "@/lib/pay/pouch-orders";
import { clientIp } from "@/lib/rate-limit";

export type MeInfo = {
  /** 새 가입·질문·충전을 받는가 */
  open: boolean;
  kakao: boolean;
  email: boolean;
  member: null | {
    via: LoginVia;
    label: string;
    balance: number;
    birth: MemberBirth | null;
    /** had: 선물을 받음 · device: 이 폰에서 이미 나가 받지 못함 · later: 아직 못 줌 */
    gift: Exclude<GiftResult, "given">;
    log?: PouchLog[];
    /** 지금 환불할 수 있는 묶음 */
    refunds?: RefundablePouch[];
  };
};

/** 지금 로그인한 회원과 잔액(?log=1이면 오간 기록과 환불할 수 있는 묶음도). 미뤄 둔 가입 선물이 있으면 이때 준다 */
export async function GET(request: Request) {
  const open = discipleMode() !== "off";
  const member = await readMember(request);
  if (!member) return json({ open, kakao: kakaoConfigured(), email: emailConfigured(), member: null } satisfies MeInfo);
  let gift: GiftResult = member.giftAt ? "had" : (member.giftSkip ?? "later");
  const deviceId = deviceIdOf(request);
  if (gift === "later" && open) gift = await giveSignupGift({ member, deviceId, ip: clientIp(request) });
  const withLog = new URL(request.url).searchParams.get("log") === "1";
  // 답이 끊긴 질문의 복주머니를 먼저 돌려놓는다(환불 금액에서 쓴 것으로 빼지 않게)
  if (withLog) await settleAsk(member.userId);
  const [balance, log] = await Promise.all([pouchBalance(member.userId), withLog ? pouchLog(member.userId) : undefined]);
  const refunds = log ? await refundablePouches(member.userId, log) : undefined;
  const res = json({
    open,
    kakao: kakaoConfigured(),
    email: emailConfigured(),
    member: { via: member.via, label: contactLabel(member), balance, birth: birthOf(member), gift: gift === "given" ? "had" : gift, ...(log ? { log, refunds } : {}) },
  } satisfies MeInfo);
  if (gift === "given") setDeviceCookie(res, deviceId);
  return res;
}
