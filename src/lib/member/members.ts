/**
 * 회원 기록(제자 상담소). Redis 해시라서 선물 시각과 생일 정보를 따로 고쳐도 서로 덮어쓰지 않는다.
 * 카카오 회원번호·이메일은 원문을 두지 않는다: 찾는 데는 확인값(HMAC), 보여 주거나 연결을 끊는 데는 암호문을 쓴다.
 */
import { DISCIPLE_IDS } from "@/config/disciples";
import { MEMBER_TERMS } from "@/config/member-terms";
import { CONCERNS } from "../birth";
import { parseBirthInput } from "../birth-input";
import { isNameless, MAX_PEOPLE, MY_ROW, nameless, newPersonId, personKey, type Person } from "../people";
import { deleteMemberReview } from "../reviews";
import { computeChart, type ComputeInput } from "../saju/compute";
import { getRedis } from "../store";
import { MIN_AGE } from "./birth-form";
import { hmac, open, randomToken, seal } from "./secret";

export type LoginVia = "kakao" | "email";

/** 제자에게 넘기는 생일 정보(회원 정보로 한 번만 받는다). 이름은 없다 */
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
  /** device: 같은 폰에서, 또는 같은 사람이 탈퇴하기 전에 선물을 받아 주지 않는다 · ended: 가입 선물을 없앤 뒤(2027-01-02)에 가입했다 */
  giftSkip?: "device" | "ended";
  /** 24시간 복주머니 할인이 시작된 시각(가입한 때, 그 전에 가입한 회원은 다시 들어온 때). member/deal.ts */
  dealAt?: string;
  /** 할인을 열지 않는 회원(탈퇴했다 다시 가입) */
  dealSkip?: string;
  /** 그 할인으로 산 시각 */
  dealBoughtAt?: string;
  /** 생일 정보(암호화) */
  birth?: string;
  /** 사주 목록의 한 사람(암호화). 사람마다 칸이 따로라 두 기기에서 같이 넣어도 덮어쓰지 않는다 */
  [person: `p:${string}`]: string;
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

/** 사주 목록(혜안아씨 전체 사주를 보려고 등록한 사람들과, 전에 제자에게 알려 준 생일) */
export const peopleOf = (m: Member): Person[] =>
  Object.keys(m).flatMap((k) => {
    const p = k.startsWith("p:") ? open<Omit<Person, "id">>(m[k as `p:${string}`]) : null;
    return p ? [{ id: k.slice(2), ...p }] : [];
  });

/** 화면이 보낸 사람 확인. 만 14세 미만의 정보는 서버에 두지 않는다(처리방침 제10조) */
export function parsePerson(raw: unknown, now = new Date()): Person | null {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = typeof p.name === "string" ? p.name.trim().slice(0, 20) : "";
  // 고민은 '내 정보'에서 등록할 때는 받지 않는다(전체 사주를 보러 갈 때 묻는다). 적어 보냈는데 모르는 고민이면 받지 않는다
  const concern = p.concern == null ? null : CONCERNS.find((c) => c === p.concern);
  const birth = parseMemberBirth(p.birth, now);
  if (typeof p.id !== "string" || !/^[a-z0-9]{8,24}$/.test(p.id) || !name || concern === undefined || !birth.ok) return null;
  const at = typeof p.at === "string" && Date.parse(p.at) <= now.getTime() ? new Date(p.at) : now;
  return { id: p.id, name, birth: birth.birth, concern, ...(concern ? {} : { named: true as const }), at: at.toISOString() };
}

const sealPerson = ({ id, ...p }: Person) => ({ [`p:${id}`]: seal(p) });

const sameBirth = (a: MemberBirth, b: MemberBirth): boolean => personKey({ name: "", birth: a }) === personKey({ name: "", birth: b });

/**
 * 사주 목록에 넣고(같은 사람이면 고치고) 뺀 뒤의 목록. 회원 잠금을 잡고 부른다. 그사이 탈퇴했으면 null.
 * 뺀 사람의 생일을 제자들이 보고 있었으면 그것도 지운다(다음에 물을 때 다시 받는다). 이름 없이 제자에게만 알려 준 생일은 MY_ROW로 지운다
 */
export async function changePeople(userId: string, add: Person[], remove?: string): Promise<Person[] | null> {
  const member = await getMember(userId);
  if (!member) return null;
  let list = peopleOf(member);
  if (remove) {
    const seen = birthOf(member);
    const gone = remove === MY_ROW ? seen : list.find((p) => p.id === remove)?.birth;
    list = list.filter((p) => p.id !== remove);
    const mine = seen && gone && sameBirth(seen, gone) && !list.some((p) => sameBirth(p.birth, seen));
    await getRedis().hdel(memberKey(userId), `p:${remove}`, ...(mine ? ["birth"] : []));
  }
  const fields: Record<string, string> = {};
  for (const p of add) {
    // 이름을 모르던 생일이면 이제 이름을 붙인다
    const known = list.find((x) => personKey(x) === personKey(p)) ?? list.find((x) => x.id === p.id) ?? list.find((x) => isNameless(x) && sameBirth(x.birth, p.birth));
    if (!known && list.length >= MAX_PEOPLE) continue;
    // 고민 없이 다시 등록해도 전에 고른 고민은 그대로 둔다
    const concern = p.concern ?? known?.concern ?? null;
    const next: Person = { id: known?.id ?? p.id, name: p.name, birth: p.birth, concern, ...(concern ? {} : { named: true }), at: p.at };
    list = [next, ...list.filter((x) => x.id !== next.id)];
    Object.assign(fields, sealPerson(next));
  }
  if (Object.keys(fields).length) await getRedis().hset(memberKey(userId), fields);
  return list;
}

/** 목록에 있는 한 사람의 생일을 고친다. 제자들이 보던 생일이 그 사람 것이면 같이 고친다. 없는 사람이면 false */
export async function fixPersonBirth(m: Member, id: string, birth: MemberBirth): Promise<boolean> {
  const person = peopleOf(m).find((p) => p.id === id);
  if (!person) return false;
  const seen = birthOf(m);
  const mine = seen && sameBirth(seen, person.birth);
  await getRedis().hset(memberKey(m.userId), { ...sealPerson({ ...person, birth }), ...(mine ? { birth: seal(birth) } : {}) });
  return true;
}

/**
 * 제자들이 보는 생일을 바꾼다. 그 사람의 생일을 바로잡은 것이면(성별·연도·날짜 가운데 하나까지만 다르다) 목록에 있는 것도 같이 고친다.
 * 그보다 많이 다르거나 목록의 다른 사람이면 이제 그 사람으로 묻겠다는 뜻이다. 보던 생일이 목록에 없었으면 잃지 않게 목록에 남긴다
 */
export async function changeBirth(m: Member, birth: MemberBirth, now = new Date()): Promise<void> {
  const seen = birthOf(m);
  if (!seen) return saveBirth(m.userId, birth);
  const list = peopleOf(m);
  const differs = [seen.gender !== birth.gender, seen.year !== birth.year, seen.month !== birth.month || seen.day !== birth.day].filter(Boolean).length;
  const fixed = differs <= 1 && !list.some((p) => sameBirth(p.birth, birth));
  const listed = list.find((p) => sameBirth(p.birth, seen));
  if (fixed && listed) return void (await fixPersonBirth(m, listed.id, birth));
  const keep = !fixed && !listed && list.length < MAX_PEOPLE ? sealPerson({ id: newPersonId(now), name: nameless(list), birth: seen, concern: null, at: now.toISOString() }) : {};
  await getRedis().hset(memberKey(m.userId), { ...keep, birth: seal(birth) });
}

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
  await deleteMemberReview(m.userId);
}
