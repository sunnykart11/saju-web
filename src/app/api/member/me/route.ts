import { discipleMode } from "@/config/disciples";
import { settleAsk } from "@/lib/disciple/ask";
import { json } from "@/lib/member/api";
import { emailConfigured } from "@/lib/member/email-code";
import { giftReady, giveSignupGift, type GiftResult } from "@/lib/member/gift";
import { kakaoConfigured } from "@/lib/member/kakao";
import { birthOf, contactLabel, peopleOf, type LoginVia, type MemberBirth } from "@/lib/member/members";
import { pouchBalance, pouchLog, type PouchLog } from "@/lib/member/pouch";
import { deviceIdOf, readMember, setDeviceCookie } from "@/lib/member/session";
import type { Person } from "@/lib/people";
import { clientIp } from "@/lib/rate-limit";

export type MeInfo = {
  /** 새 가입·질문·충전을 받는가 */
  open: boolean;
  kakao: boolean;
  email: boolean;
  /** 지금 새로 가입하면 선물을 받을 수 있는가. 이미 회원이거나, 이 폰에서 받았거나, 오늘 줄 선물이 다 나갔으면 false */
  giftReady: boolean;
  member: null | {
    via: LoginVia;
    label: string;
    balance: number;
    /** 제자들이 보는 생일 */
    birth: MemberBirth | null;
    /** 사주 목록(혜안아씨 전체 사주를 보려고 등록한 사람들) */
    people: Person[];
    /** had: 선물을 받음 · device: 이 폰에서 이미 나가 받지 못함 · later: 아직 못 줌 */
    gift: Exclude<GiftResult, "given">;
    log?: PouchLog[];
  };
};

/** 지금 로그인한 회원과 잔액(?log=1이면 오간 기록도). 미뤄 둔 가입 선물이 있으면 이때 준다 */
export async function GET(request: Request) {
  const open = discipleMode() !== "off";
  const member = await readMember(request);
  const deviceId = deviceIdOf(request);
  if (!member) {
    const ready = open && (await giftReady({ deviceId, ip: clientIp(request) }).catch(() => false));
    return json({ open, kakao: kakaoConfigured(), email: emailConfigured(), giftReady: ready, member: null } satisfies MeInfo);
  }
  let gift: GiftResult = member.giftAt ? "had" : (member.giftSkip ?? "later");
  if (gift === "later" && open) gift = await giveSignupGift({ member, deviceId, ip: clientIp(request) });
  const withLog = new URL(request.url).searchParams.get("log") === "1";
  // 답이 끊긴 질문의 복주머니를 먼저 돌려놓는다
  if (withLog) await settleAsk(member.userId);
  const [balance, log] = await Promise.all([pouchBalance(member.userId), withLog ? pouchLog(member.userId) : undefined]);
  const res = json({
    open,
    kakao: kakaoConfigured(),
    email: emailConfigured(),
    giftReady: false,
    member: { via: member.via, label: contactLabel(member), balance, birth: birthOf(member), people: peopleOf(member), gift: gift === "given" ? "had" : gift, ...(log ? { log } : {}) },
  } satisfies MeInfo);
  if (gift === "given") setDeviceCookie(res, deviceId);
  return res;
}
