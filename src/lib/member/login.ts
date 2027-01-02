/** 카카오·이메일 확인이 끝난 뒤 공통: 회원을 찾거나 만들고, 새 회원이면 24시간 할인을 열고, 가입하기 전에 나눈 대화를 옮기고, 로그인 쿠키를 심는다 */
import type { NextResponse } from "next/server";
import { discipleMode } from "@/config/disciples";
import { adoptGuest } from "../disciple/guest";
import { guestOf } from "../disciple/guest-cookie";
import { clientIp } from "../rate-limit";
import { startDeal } from "./deal";
import { giveSignupGift, markJoined, type GiftResult } from "./gift";
import { findOrCreateMember, isMember, type LoginVia, type Member } from "./members";
import { createSession, deviceIdOf, setLoginCookies } from "./session";

export type LoginDone = { member: Member; created: boolean; gift: GiftResult; setCookies: (res: NextResponse) => void };

/**
 * identity: 회원을 찾는 값(카카오 회원번호, 정리한 이메일) · contact: 보관할 원래 값.
 * 상담소를 꺼 둔 동안에는 전에 가입한 회원만 들어온다(환불·탈퇴를 할 수 있게). 새로 온 사람이면 null
 */
export async function finishLogin(args: { via: LoginVia; identity: string; contact: string; request: Request; now?: Date }): Promise<LoginDone | null> {
  const now = args.now ?? new Date();
  const off = discipleMode() === "off";
  if (off && !(await isMember(args.via, args.identity))) return null;
  const { member, created } = await findOrCreateMember(args.via, args.identity, args.contact, now);
  if (created) {
    await startDeal(member, now);
    await markJoined(member);
  }
  const deviceId = deviceIdOf(args.request);
  // 가입 선물을 없애기 전에 가입하고 아직 못 받은 회원이면 지금 준다
  const gift: GiftResult = created ? "ended" : off ? "later" : await giveSignupGift({ member, deviceId, ip: clientIp(args.request), now });
  // 가입하지 않고 나눈 대화를 이 회원의 대화로 옮긴다. 실패해도 로그인은 된다(대화는 하루 안에 사라진다)
  const guest = guestOf(args.request);
  if (guest) await adoptGuest(member.userId, guest).catch((e) => console.error("guest not adopted", e instanceof Error ? e.message.slice(0, 60) : "unknown"));
  const token = await createSession(member.userId);
  console.log("member login", args.via, created ? "new" : "back", gift);
  return { member, created, gift, setCookies: (res) => setLoginCookies(res, token, deviceId) };
}
