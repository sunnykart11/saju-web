/**
 * 회원 기록(제자 상담소). Redis 해시라서 선물 시각과 생일 정보를 따로 고쳐도 서로 덮어쓰지 않는다.
 * 카카오 회원번호·이메일은 원문을 두지 않는다: 찾는 데는 확인값(HMAC), 보여 주거나 연결을 끊는 데는 암호문을 쓴다.
 */
import { DISCIPLE_IDS } from "@/config/disciples";
import { MEMBER_TERMS } from "@/config/member-terms";
import { parseBirthInput } from "../birth-input";
import { computeChart, type ComputeInput } from "../saju/compute";
import { getRedis } from "../store";
import { hmac, open, randomToken, seal } from "./secret";

export type LoginVia = "kakao" | "email";

/** 제자에게 넘기는 생일 정보(회원 정보로 한 번만 받는다). 이름은 받지 않는다 */
export type MemberBirth = {
  gender: "M" | "F";
  calendar: "solar" | "lunar";
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
  /** 태어난 시간을 모르면 null */
  hour: number | null;
  minute: number | null;
};

export type Member = {
  userId: string;
  via: LoginVia;
  /** member:key:{via}:{keyHash} — 탈퇴할 때 함께 지운다 */
  keyHash: string;
  /** 카카오 회원번호나 이메일(암호화) */
  contact: string;
  createdAt: string;
  /** 가입할 때 동의한 회원 약관(시행일) */
  terms: string;
  /** 가입 선물을 받은 시각 */
  giftAt?: string;
  /** 같은 폰에서, 또는 같은 사람이 탈퇴하기 전에 선물을 받아 이 회원에게는 주지 않는다 */
  giftSkip?: "device";
  /** 생일 정보(암호화) */
  birth?: string;
};

const memberKey = (userId: string) => `member:${userId}`;
const identityKey = (via: LoginVia, keyHash: string) => `member:key:${via}:${keyHash}`;

export async function getMember(userId: string): Promise<Member | null> {
  const m = await getRedis().hgetall<Member>(memberKey(userId));
  return m?.userId ? m : null;
}

const keyHashOf = (via: LoginVia, identity: string) => hmac(`member:${via}`, identity);

/** 이미 가입한 카카오 회원번호·이메일인가 */
export async function isMember(via: LoginVia, identity: string): Promise<boolean> {
  const userId = await getRedis().get<string>(identityKey(via, keyHashOf(via, identity)));
  return userId ? Boolean(await getMember(userId)) : false;
}

/** 카카오 회원번호·이메일로 회원을 찾고, 없으면 만든다. 같은 사람이 동시에 두 번 가입해도 하나만 남는다 */
export async function findOrCreateMember(via: LoginVia, identity: string, contact: string, now = new Date()): Promise<{ member: Member; created: boolean }> {
  const redis = getRedis();
  const keyHash = keyHashOf(via, identity);
  const key = identityKey(via, keyHash);
  const known = await redis.get<string>(key);
  if (known) {
    const member = await getMember(known);
    if (member) return { member, created: false };
    await redis.del(key);
  }
  const member: Member = { userId: `m_${randomToken(18)}`, via, keyHash, contact: seal(contact), createdAt: now.toISOString(), terms: MEMBER_TERMS.version };
  await redis.hset(memberKey(member.userId), member);
  if ((await redis.set(key, member.userId, { nx: true })) === "OK") return { member, created: true };
  // 거의 같은 순간에 다른 요청이 먼저 가입시켰다
  await redis.del(memberKey(member.userId));
  const first = await redis.get<string>(key);
  const winner = first ? await getMember(first) : null;
  if (!winner) throw new Error("member create race");
  return { member: winner, created: false };
}

/** 사주 계산에 넣을 모양. 이름은 받지 않으므로 '손님'이라고만 둔다(AI에도 보내지 않는다) */
export const birthInput = (birth: MemberBirth, at: Date): ComputeInput => ({ ...birth, name: "손님", concern: "방향", question: null, maritalStatus: "unknown", asOf: at.toISOString() });

/** 이용할 수 있는 나이(만) */
export const MIN_AGE = 14;

/** 화면이 보낸 생일 정보 확인. 없는 날짜(2월 30일)·계산할 수 없는 날은 invalid, 만 14세 미만은 age */
export function parseMemberBirth(raw: unknown, now = new Date()): { ok: true; birth: MemberBirth } | { ok: false; reason: "invalid" | "age" } {
  const input = raw && typeof raw === "object" ? parseBirthInput({ ...raw, name: "손님", concern: "방향" }, () => now.toISOString()) : null;
  if (!input) return { ok: false, reason: "invalid" };
  const { gender, calendar, year, month, day, isLeapMonth, hour, minute } = input;
  // 달력에 없는 양력 날짜(2월 30일)는 계산이 다음 달로 넘겨 버리므로 먼저 거른다
  if (calendar === "solar" && new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return { ok: false, reason: "invalid" };
  const birth: MemberBirth = { gender, calendar, year, month, day, isLeapMonth: Boolean(isLeapMonth), hour: hour ?? null, minute: minute ?? null };
  try {
    if (computeChart(birthInput(birth, now)).age < MIN_AGE) return { ok: false, reason: "age" };
  } catch {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, birth };
}

export async function saveBirth(userId: string, birth: MemberBirth): Promise<void> {
  await getRedis().hset(memberKey(userId), { birth: seal(birth) });
}
export const birthOf = (m: Member): MemberBirth | null => open<MemberBirth>(m.birth);

/** 화면에 보여 줄 가입 정보. 이메일은 가운데를 가린다 */
export function contactLabel(m: Member): string {
  if (m.via === "kakao") return "카카오로 가입";
  const email = open<string>(m.contact) ?? "";
  const [id, domain] = email.split("@");
  return domain ? `${id.slice(0, 2)}${"*".repeat(Math.max(2, id.length - 2))}@${domain}` : "이메일로 가입";
}

/** 탈퇴: 회원 기록·복주머니·제자와 나눈 대화를 바로 지운다. 로그인은 회원 기록이 없어지면서 모두 풀린다. 결제 기록(order:)은 법에 따라 남는다 */
export async function deleteMember(m: Member): Promise<void> {
  await getRedis().del(identityKey(m.via, m.keyHash), memberKey(m.userId), `pouch:${m.userId}`, `pouch:${m.userId}:log`, ...DISCIPLE_IDS.map((id) => `talk:${m.userId}:${id}`));
}
