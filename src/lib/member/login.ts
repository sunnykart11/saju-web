/** 카카오·이메일 확인이 끝난 뒤 공통: 회원을 찾거나 만들고, 가입 선물을 주고, 로그인 쿠키를 심는다 */
import type { NextResponse } from "next/server";
import { clientIp } from "../rate-limit";
import { giveSignupGift, type GiftResult } from "./gift";
import { findOrCreateMember, type LoginVia, type Member } from "./members";
import { createSession, deviceIdOf, setLoginCookies } from "./session";

export type LoginDone = { member: Member; created: boolean; gift: GiftResult; setCookies: (res: NextResponse) => void };

/** identity: 회원을 찾는 값(카카오 회원번호, 정리한 이메일) · contact: 보관할 원래 값 */
export async function finishLogin(args: { via: LoginVia; identity: string; contact: string; request: Request; now?: Date }): Promise<LoginDone> {
  const now = args.now ?? new Date();
  const { member, created } = await findOrCreateMember(args.via, args.identity, args.contact, now);
  const deviceId = deviceIdOf(args.request);
  const gift = await giveSignupGift({ member, deviceId, ip: clientIp(args.request), now });
  const token = await createSession(member.userId);
  console.log("member login", args.via, created ? "new" : "back", gift);
  return { member, created, gift, setCookies: (res) => setLoginCookies(res, token, deviceId) };
}
