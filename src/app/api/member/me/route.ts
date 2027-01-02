import { discipleMode } from "@/config/disciples";
import { settleAsk } from "@/lib/disciple/ask";
import { firstAnswerFree } from "@/lib/disciple/guest";
import { json } from "@/lib/member/api";
import { dealOf, openDeal, type DealInfo } from "@/lib/member/deal";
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
  /** 지금 가입하지 않고 첫 답을 끝까지 무료로 들을 수 있는가(이 폰에서 한 번). 아니면 질문 하나에 990원이다(disciple/guest.ts) */
  preview: boolean;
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
    /** 가입 뒤 24시간 복주머니 할인. 받지 않는 회원이거나 끝났으면 null */
    deal: DealInfo | null;
    log?: PouchLog[];
  };
};

/**
 * 지금 로그인한 회원과 잔액(?log=1이면 오간 기록도). 미뤄 둔 가입 선물이 있으면 이때 준다.
 * ?deal=1: 할인을 보여 주는 화면(첫 화면·내 정보·충전·대화창)이 부른 것이다. 할인이 열린 적 없는 회원이면 이때부터 24시간을 연다
 */
export async function GET(request: Request) {
  const open = discipleMode() !== "off";
  const member = await readMember(request);
  const deviceId = deviceIdOf(request);
  if (!member) {
    const ip = clientIp(request);
    const [ready, free] = open ? await Promise.all([giftReady({ deviceId, ip }).catch(() => false), firstAnswerFree(ip, deviceId).catch(() => false)]) : [false, false];
    return json({ open, kakao: kakaoConfigured(), email: emailConfigured(), giftReady: ready, preview: free, member: null } satisfies MeInfo);
  }
  let gift: GiftResult = member.giftAt ? "had" : (member.giftSkip ?? "later");
  if (gift === "later" && open) gift = await giveSignupGift({ member, deviceId, ip: clientIp(request) });
  const query = new URL(request.url).searchParams;
  const withLog = query.get("log") === "1";
  const dealer = open && query.get("deal") === "1" ? await openDeal(member) : member;
  // 답이 끊긴 질문의 복주머니를 먼저 돌려놓는다
  if (withLog) await settleAsk(member.userId);
  const [balance, log] = await Promise.all([pouchBalance(member.userId), withLog ? pouchLog(member.userId) : undefined]);
  const res = json({
    open,
    kakao: kakaoConfigured(),
    email: emailConfigured(),
    giftReady: false,
    preview: false,
    member: { via: member.via, label: contactLabel(member), balance, birth: birthOf(member), people: peopleOf(member), gift: gift === "given" ? "had" : gift, deal: open ? dealOf(dealer) : null, ...(log ? { log } : {}) },
  } satisfies MeInfo);
  if (gift === "given") setDeviceCookie(res, deviceId);
  return res;
}
