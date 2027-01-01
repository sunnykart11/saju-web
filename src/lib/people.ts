/**
 * 사주 목록(2026-12-31): 혜안아씨 전체 사주를 보려고 등록한 사람들. 첫 화면의 카드를 누르면 이 목록이 뜬다.
 *  - 이 기기(브라우저 저장소, 7일): 이름·생일·고민과 혜안아씨에게 한 질문. 가입하지 않은 손님은 혜안아씨가 하나씩 물어 여기에 적는다
 *  - 회원 정보(member:{userId}의 p:{id}): 이름·생일·고민만. 회원은 '내 정보'의 사주 목록에서 이름과 생일만 적어 직접 등록하고,
 *    고민은 전체 사주를 보러 갈 때 한 번 고른다(2027-01-01 사용자 결정).
 *    가입하기 전에 이 기기에 적어 둔 사람은 로그인한 뒤 화면을 열면 옮겨 담는다(use-me.ts). 질문은 서버로 보내지 않는다
 * 고른 사람은 이 탭의 저장소로 넘긴다(주소에 이름이나 생일을 넣지 않는다).
 */
import { DEFAULT_BIRTH_VALUES, INPUT_STORAGE_KEY, type BirthFormValues, type Concern } from "./birth";
import { loadChatSnapshot } from "./chat/snapshot";
import { birthText } from "./member/birth-form";
import type { MemberBirth } from "./member/members";

export type Person = {
  id: string;
  name: string;
  birth: MemberBirth;
  /** 없으면 아직 전체 사주를 보러 간 적이 없다(보러 갈 때 묻는다) */
  concern: Concern | null;
  /** 이름을 받아 등록한 사람('내 정보'에서는 고민 없이 등록한다, 2027-01-01). 고민도 이 표시도 없으면 제자에게만 알려 준 생일이라 이름을 모른다 */
  named?: true;
  /** 등록하거나 마지막으로 본 시각 */
  at: string;
};
/** sent: 회원 정보로 보냈다. saved는 옮겨 담았고, refused는 회원 정보에 둘 수 없어(만 14세 미만·없는 날짜·20명 넘음) 이 기기에만 있다 */
export type SavedPerson = Person & { concern: Concern; question: string; sent?: "saved" | "refused" };

export const MAX_PEOPLE = 20;
const KEY = "saju-web:people";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Who = Pick<Person, "name" | "birth">;

export const personKey = (p: Who): string => `${p.name}|${birthText(p.birth)}`;
const samePerson = (a: Who & { id: string }, b: Who & { id: string }): boolean => a.id === b.id || personKey(a) === personKey(b);
export const newPersonId = (now = new Date()): string => `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
/** 이름을 모르는 생일인가(제자에게만 알려 준 생일) */
export const isNameless = (p: Pick<Person, "concern" | "named">): boolean => !p.concern && !p.named;
/** 이름을 모르는 생일을 부르는 말. 처음 것은 '나', 그 뒤에 알려 준 것은 남의 것이다 */
export const nameless = (list: Pick<Person, "concern" | "named">[]): string => (list.some(isNameless) ? "이름 없는 사람" : "나");

/** 입력 화면의 값 → 생일 정보 */
export const birthIn = (v: BirthFormValues): MemberBirth => ({
  gender: v.gender,
  calendar: v.calendar,
  year: v.year,
  month: v.month,
  day: v.day,
  isLeapMonth: v.calendar === "lunar" && v.isLeapMonth,
  hour: v.timeUnknown ? null : v.hour,
  minute: v.timeUnknown ? null : v.minute,
});
const whoIn = (v: BirthFormValues): Who => ({ name: v.name.trim(), birth: birthIn(v) });

/** 목록의 사람 → 입력 화면의 값(나이와 개인정보 동의는 등록할 때 받았다) */
export const valuesOf = (p: Who & { concern: Concern; question?: string }): BirthFormValues => ({
  ...DEFAULT_BIRTH_VALUES,
  ...p.birth,
  hour: p.birth.hour ?? DEFAULT_BIRTH_VALUES.hour,
  minute: p.birth.minute ?? DEFAULT_BIRTH_VALUES.minute,
  timeUnknown: p.birth.hour === null,
  name: p.name,
  concern: p.concern,
  question: p.question ?? "",
  agreeAge: true,
  agreePrivacy: true,
});

// ----- 이 기기의 목록

function writePeople(store: KV | null, list: SavedPerson[]): void {
  try {
    if (list.length) store?.setItem(KEY, JSON.stringify(list.slice(0, MAX_PEOPLE)));
    else store?.removeItem(KEY);
  } catch {
    // 저장소를 못 쓰면 다음에 다시 입력하면 된다
  }
}

export function readPeople(store: KV | null, now = Date.now()): SavedPerson[] {
  try {
    const all = JSON.parse(store?.getItem(KEY) ?? "[]") as SavedPerson[];
    const list = all.filter((p) => p?.id && p.name && p.birth?.year && now - Date.parse(p.at) <= KEEP_MS);
    if (list.length < all.length) writePeople(store, list);
    return list;
  } catch {
    return [];
  }
}

/**
 * 이름과 필수 동의까지 마친 사람을 적어 두고 그 번호를 준다. question을 주지 않으면 전에 한 질문을 그대로 둔다(고민을 바꿨으면 그 질문은 버린다).
 * last: 조금 전에 적어 둔 사람. 뒤로 가서 이름이나 생일 하나를 고치면 새 사람을 만들지 않고 그 사람을 고친다
 */
export function rememberPerson(store: KV | null, v: BirthFormValues, last: string | null = null, question?: string, now = new Date()): string {
  const who = whoIn(v);
  const list = readPeople(store, now.getTime());
  const found = list.find((p) => personKey(p) === personKey(who)) ?? list.find((p) => p.id === last && (p.name === who.name || birthText(p.birth) === birthText(who.birth)));
  const sameConcern = found?.concern === v.concern;
  const same = found && personKey(found) === personKey(who) && sameConcern;
  const id = found?.id ?? newPersonId(now);
  const asked = question ?? (sameConcern ? found?.question : "") ?? "";
  const next: SavedPerson = { id, ...who, concern: v.concern, question: asked.trim().slice(0, 100), at: now.toISOString(), ...(same && found.sent ? { sent: found.sent } : {}) };
  writePeople(store, [next, ...list.filter((p) => p.id !== id)]);
  return id;
}

/** 회원 정보에서 고치거나(birth) 지운(null) 사람을 이 기기에서도 똑같이 한다 */
export function changeSaved(store: KV | null, who: Who & { id: string }, birth: MemberBirth | null): void {
  writePeople(store, readPeople(store).flatMap((p) => (samePerson(p, who) ? (birth ? [{ ...p, birth }] : []) : [p])));
}

/** 회원 정보로 옮긴 사람에 표시한다. 번호는 회원 정보의 것을 따른다(다른 기기에서 먼저 등록했을 수 있다) */
export function markSent(store: KV | null, sent: SavedPerson[], server: Person[]): void {
  const list = readPeople(store).map((p): SavedPerson => {
    // 보내는 사이에 고쳤으면 다음에 다시 보낸다
    if (!sent.some((s) => s.id === p.id && s.at === p.at)) return p;
    const kept = server.find((x) => personKey(x) === personKey(p));
    return { ...p, id: kept?.id ?? p.id, sent: kept ? "saved" : "refused" };
  });
  writePeople(store, list.filter((p, i) => list.findIndex((x) => x.id === p.id) === i));
}

/** 로그아웃·탈퇴: 이 기기의 목록을 지운다 */
export const dropPeople = (store: KV | null): void => writePeople(store, []);

/** 입력값과 이름·생일이 같은 사람. 전에 한 질문이 들어 있다(오늘 무료 대화를 이미 써서 새로 묻지 못할 때 리포트로 넘긴다) */
export const findPerson = (store: KV | null, v: BirthFormValues): SavedPerson | undefined => readPeople(store).find((p) => personKey(p) === personKey(whoIn(v)));

// ----- 보여 줄 목록

export type PersonRow = Person & {
  question: string;
  /** 제자들이 보는 사주 */
  mine: boolean;
  /** 회원 정보에 있다(이 기기에만 있으면 false) */
  saved: boolean;
};
export const MY_ROW = "me";

/** 회원 정보의 이 사람이 이 기기의 그 사람인가. 이름을 모르던 생일은 생일이 같으면 그 사람이다 */
const isHere = (p: Person, d: SavedPerson): boolean => samePerson(p, d) || (isNameless(p) && birthText(p.birth) === birthText(d.birth));

/** 이 기기와 회원 정보의 목록을 합친다(최근에 본 사람부터). 제자들이 보는 생일이 목록에 없으면 이름 없이 맨 위에 둔다 */
export function peopleRows(device: SavedPerson[], member?: { birth: MemberBirth | null; people: Person[] } | null): PersonRow[] {
  const server = member?.people ?? [];
  const rows: PersonRow[] = server.map((p) => {
    const d = device.find((x) => isHere(p, x));
    // 이 기기에서 방금 고쳐 아직 옮기지 못했으면 고친 것이 맞다
    return { ...p, ...(d && !d.sent ? d : {}), id: p.id, question: d?.question ?? "", at: d && d.at > p.at ? d.at : p.at, mine: false, saved: true };
  });
  // 옮겨 담은 사람이 회원 정보에 없으면 다른 기기에서 지운 것이다
  for (const d of device) if (!server.some((p) => isHere(p, d)) && !(member && d.sent === "saved")) rows.push({ ...d, mine: false, saved: false });
  rows.sort((a, b) => b.at.localeCompare(a.at));
  const birth = member?.birth;
  if (!birth) return rows;
  const mine = rows.find((r) => birthText(r.birth) === birthText(birth));
  if (mine) mine.mine = true;
  else rows.unshift({ id: MY_ROW, name: nameless(rows), birth, concern: null, question: "", at: "", mine: true, saved: true });
  return rows;
}

// ----- 혜안아씨 전체 사주(ProductFlow)를 어디서부터 열지(이 탭의 저장소)

/** 보던 단계와 값. landing: 새로운 사람이라 처음부터 · prepay: 등록한 사람이라 바로 결제 직전 화면 · ask: 회원이 고른 사람이라 질문만 받고 결제 직전 화면 */
export const INTAKE_STORAGE_KEY = "saju-web:intake";
/** 결제 전 화면의 선택 항목(결혼 여부·자녀·연애·직업) */
export const EXTRAS_STORAGE_KEY = "saju-web:extras";

const tab = (): KV | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};
export function loadJson<T>(key: string, store: KV | null = tab()): T | null {
  try {
    return JSON.parse(store?.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
export function saveJson(key: string, value: unknown, store: KV | null = tab()): void {
  try {
    if (value === null) store?.removeItem(key);
    else store?.setItem(key, JSON.stringify(value));
  } catch {
    // 저장소가 꽉 찼거나 못 쓰면 이어 보기만 안 된다
  }
}

/**
 * 등록한 사람을 골랐다.
 * member: 회원에게는 혜안아씨와의 무료 대화가 없다(2027-01-01 사용자 결정). 물어 둔 질문이 없으면 리포트가 답할 질문 하나만 먼저 받는다
 */
export function startWith(p: Who & { concern: Concern; question: string }, device: KV | null, member = false, store: KV | null = tab()): void {
  const values = valuesOf(p);
  const chat = loadChatSnapshot(device, values);
  const before = loadJson<BirthFormValues>(INPUT_STORAGE_KEY, store);
  // 앞사람이 고른 결혼 여부·직업을 물려받지 않게 한다
  if (!before || personKey(whoIn(before)) !== personKey(p)) saveJson(EXTRAS_STORAGE_KEY, null, store);
  // 질문까지만 하고 나간 사람은 그때 나눈 대화의 질문으로 본다
  const question = p.question || findPerson(device, values)?.question || chat?.question2 || chat?.first?.question || "";
  const ask = member && !question;
  // 앞사람이 보던 결제 직전 화면이 새로고침할 때 되살아나지 않게 한다
  if (ask) saveJson(INPUT_STORAGE_KEY, null, store);
  saveJson(INTAKE_STORAGE_KEY, { values: { ...values, question }, step: ask ? "ask" : "prepay", member }, store);
}

/** 가입하지 않은 손님이 새로운 사람을 등록한다(혜안아씨가 처음부터 묻는다) */
export function startNew(store: KV | null = tab()): void {
  saveJson(INPUT_STORAGE_KEY, null, store);
  saveJson(EXTRAS_STORAGE_KEY, null, store);
  saveJson(INTAKE_STORAGE_KEY, { values: DEFAULT_BIRTH_VALUES, step: "landing" }, store);
}
