import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as birthPOST } from "../src/app/api/member/birth/route.ts";
import { POST as peoplePOST } from "../src/app/api/member/people/route.ts";
import { NameSheet, PeopleSheet } from "../src/components/disciple/PeopleSheet.tsx";
import { nameProblem, PersonForm } from "../src/components/disciple/PersonForm.tsx";
import { CONCERN_BUTTONS } from "../src/config/intake-lines.ts";
import { DEFAULT_BIRTH_VALUES, INPUT_STORAGE_KEY, toPreviewPayload, type BirthFormValues } from "../src/lib/birth.ts";
import { saveChatSnapshot } from "../src/lib/chat/snapshot.ts";
import { refusedBirth } from "../src/lib/member/birth-form.ts";
import { safeBack } from "../src/lib/member/http.ts";
import { birthOf, deleteMember, getMember, peopleOf, saveBirth } from "../src/lib/member/members.ts";
import { changeSaved, dropPeople, EXTRAS_STORAGE_KEY, INTAKE_STORAGE_KEY, findPerson, isNameless, markSent, MAX_PEOPLE, MY_ROW, peopleRows, readPeople, rememberPerson, startNew, startWith, valuesOf, type PersonRow } from "../src/lib/people.ts";
import { inputHash } from "../src/lib/prepay-cache.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-31T22:00:00+09:00");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const MINJI: BirthFormValues = { ...DEFAULT_BIRTH_VALUES, name: "민지", gender: "F", year: 1993, month: 5, day: 12, timeUnknown: true, concern: "사랑", agreeAge: true, agreePrivacy: true };
const DAD: BirthFormValues = { ...DEFAULT_BIRTH_VALUES, name: "아빠", gender: "M", year: 1964, month: 11, day: 3, hour: 8, minute: 0, concern: "일", agreeAge: true, agreePrivacy: true };

class Store {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  json = (k: string) => JSON.parse(this.getItem(k) ?? "null") as { values: BirthFormValues; step: string } | null;
}

describe("사주 목록: 이 기기", () => {
  let store: Store;
  beforeEach(() => (store = new Store()));
  const names = (now = NOW.getTime()) => readPeople(store, now).map((p) => p.name);

  it("이름과 생일이 같으면 한 사람이고, 최근에 본 사람이 위로 온다. 전에 한 질문은 고민을 바꾸거나 새로 묻기 전까지 그대로 둔다", () => {
    const minji = rememberPerson(store, MINJI, null, "새로운 인연은 언제 와?", NOW);
    rememberPerson(store, DAD, null, undefined, later(1000));
    assert.deepEqual(names(), ["아빠", "민지"]);
    assert.equal(rememberPerson(store, MINJI, null, undefined, later(2000)), minji);
    assert.deepEqual(names(), ["민지", "아빠"]);
    assert.equal(findPerson(store, MINJI)?.question, "새로운 인연은 언제 와?");
    // 고민을 바꿔 다시 등록하면 전에 한 질문은 그 고민의 것이 아니다
    assert.equal(rememberPerson(store, { ...MINJI, concern: "돈" }, null, undefined, later(3000)), minji);
    const [first] = readPeople(store, NOW.getTime());
    assert.deepEqual([first.name, first.concern, first.question], ["민지", "돈", ""]);
    assert.equal(findPerson(store, DAD)?.question, "");
  });

  it("뒤로 가서 이름이나 생일 하나를 고치면 그 사람을 고치고, 둘 다 다르면 새 사람이다", () => {
    const id = rememberPerson(store, MINJI, null, undefined, NOW);
    assert.equal(rememberPerson(store, { ...MINJI, day: 13 }, id, undefined, NOW), id);
    assert.equal(rememberPerson(store, { ...MINJI, day: 13, name: "김민지" }, id, undefined, NOW), id);
    assert.deepEqual(names(), ["김민지"]);
    assert.notEqual(rememberPerson(store, DAD, id, undefined, NOW), id);
    assert.deepEqual(names(), ["아빠", "김민지"]);
  });

  it("7일이 지나면 잊고, 깨진 저장본이면 빈 목록이며, 20명까지만 둔다", () => {
    rememberPerson(store, MINJI, null, undefined, NOW);
    assert.deepEqual(names(later(7 * DAY).getTime()), ["민지"]);
    assert.deepEqual(names(later(7 * DAY + 1).getTime()), []);
    store.setItem("saju-web:people", "{broken");
    assert.deepEqual(readPeople(store), []);
    assert.deepEqual(readPeople(null), []);
    store.removeItem("saju-web:people");
    for (let i = 0; i < MAX_PEOPLE + 3; i++) rememberPerson(store, { ...MINJI, name: `손님${i}` }, null, undefined, later(i));
    assert.equal(names().length, MAX_PEOPLE);
    assert.equal(names()[0], `손님${MAX_PEOPLE + 2}`);
  });

  it("목록에서 고르면 처음 적은 것과 같은 값이 되어 받아 둔 결제 직전 화면을 그대로 쓴다", () => {
    const tab = new Store();
    for (const v of [{ ...MINJI, question: "새로운 인연은 언제 와?" }, DAD, { ...DAD, name: "할머니", calendar: "lunar" as const, isLeapMonth: true, month: 4 }]) {
      rememberPerson(store, v, null, v.question, NOW);
      const [row] = peopleRows(readPeople(store, NOW.getTime()));
      startWith({ ...row, concern: row.concern! }, store, false, tab);
      const start = tab.json(INTAKE_STORAGE_KEY)!;
      assert.equal(start.step, "prepay");
      assert.equal(inputHash(toPreviewPayload(start.values, NOW)), inputHash(toPreviewPayload(v, NOW)), v.name);
      assert.ok(start.values.agreeAge && start.values.agreePrivacy);
    }
  });

  it("다른 사람을 고르면 앞사람의 결혼 여부·직업을 물려받지 않고, 같은 사람이면 그대로다. 새로운 사람이면 모두 비운다", () => {
    const tab = new Store();
    tab.setItem(INPUT_STORAGE_KEY, JSON.stringify(DAD));
    tab.setItem(EXTRAS_STORAGE_KEY, '{"maritalStatus":"married"}');
    startWith({ ...peopleRow(DAD), concern: "일" }, store, false, tab);
    assert.ok(tab.getItem(EXTRAS_STORAGE_KEY));
    startWith({ ...peopleRow(MINJI), concern: "사랑" }, store, false, tab);
    assert.equal(tab.getItem(EXTRAS_STORAGE_KEY), null);
    tab.setItem(EXTRAS_STORAGE_KEY, "{}");
    startNew(tab);
    assert.deepEqual([tab.getItem(INPUT_STORAGE_KEY), tab.getItem(EXTRAS_STORAGE_KEY)], [null, null]);
    assert.deepEqual([tab.json(INTAKE_STORAGE_KEY)?.step, tab.json(INTAKE_STORAGE_KEY)?.values.name], ["landing", ""]);
  });

  it("질문까지만 하고 나간 사람은 그때 나눈 대화의 질문으로 본다(다른 사람의 대화는 쓰지 않는다)", () => {
    const tab = new Store();
    saveChatSnapshot(store, MINJI, { msgs: [], phase: "done", examples: [], first: { question: "헤어진 사람이 연락 올까?", answer: "" }, question2: null } as never);
    startWith({ ...peopleRow(MINJI), concern: "사랑" }, store, false, tab);
    assert.equal(tab.json(INTAKE_STORAGE_KEY)?.values.question, "헤어진 사람이 연락 올까?");
    startWith({ ...peopleRow(DAD), concern: "일" }, store, false, tab);
    assert.equal(tab.json(INTAKE_STORAGE_KEY)?.values.question, "");
  });

  it("회원이 고르면 무료 대화 없이 리포트가 답할 질문만 먼저 받고, 물어 둔 질문이 있으면 바로 결제 직전 화면이다(2027-01-01 사용자 결정)", () => {
    const tab = new Store();
    // 앞사람이 보던 결제 직전 화면이 새로고침할 때 되살아나지 않게 한다
    tab.setItem(INPUT_STORAGE_KEY, JSON.stringify(DAD));
    startWith({ ...peopleRow(MINJI), concern: "사랑" }, store, true, tab);
    const ask = tab.json(INTAKE_STORAGE_KEY) as { step: string; member?: boolean; values: BirthFormValues };
    assert.deepEqual([ask.step, ask.member, ask.values.name, ask.values.question], ["ask", true, "민지", ""]);
    assert.equal(tab.json(INPUT_STORAGE_KEY), null);
    rememberPerson(store, MINJI, null, "새로운 인연은 언제 와?");
    startWith({ ...peopleRow(MINJI), concern: "사랑" }, store, true, tab);
    assert.deepEqual([tab.json(INTAKE_STORAGE_KEY)?.step, tab.json(INTAKE_STORAGE_KEY)?.values.question], ["prepay", "새로운 인연은 언제 와?"]);
  });

  it("회원 정보와 합칠 때: 제자들이 보는 생일은 그 사람에 표시하고 없으면 '나', 다른 기기에서 지운 사람은 보이지 않는다", () => {
    rememberPerson(store, MINJI, null, "질문", NOW);
    rememberPerson(store, DAD, null, undefined, later(1000));
    const [dad, minji] = readPeople(store, NOW.getTime());
    const me = minji.birth;
    assert.deepEqual(peopleRows([dad, minji]).map((r) => [r.name, r.mine, r.saved]), [["아빠", false, false], ["민지", false, false]]);
    // 이미 옮겨 담은 민지만 회원 정보에 있다
    const server = [{ id: "server01", name: "민지", birth: me, concern: "사랑" as const, at: NOW.toISOString() }];
    assert.deepEqual(peopleRows([dad, minji], { birth: me, people: server }).map((r) => [r.id === "server01", r.name, r.mine, r.saved, r.question]), [[false, "아빠", false, false, ""], [true, "민지", true, true, "질문"]]);
    assert.deepEqual(peopleRows([{ ...dad, sent: "saved" }], { birth: null, people: server }).map((r) => r.name), ["민지"]);
    assert.deepEqual(peopleRows([{ ...dad, sent: "refused" }], { birth: null, people: [] }).map((r) => r.name), ["아빠"]);
    assert.deepEqual(peopleRows([], { birth: me, people: [] }).map((r) => [r.id, r.name, r.concern, r.mine]), [[MY_ROW, "나", null, true]]);
    assert.deepEqual(peopleRows([], { birth: null, people: [] }), []);
    // 이름을 모르던 생일에 이 기기에서 방금 이름을 붙였다(아직 옮기기 전)
    assert.deepEqual(peopleRows([dad, minji], { birth: null, people: [{ ...server[0], name: "나", concern: null }] }).map((r) => [r.name, r.concern]), [["아빠", "일"], ["민지", "사랑"]]);
  });

  it("옮겨 담은 뒤에는 회원 정보의 번호를 따르고, 보내는 사이에 고친 사람은 다음에 다시 보낸다", () => {
    rememberPerson(store, MINJI, null, undefined, NOW);
    rememberPerson(store, DAD, null, undefined, later(1));
    const sending = readPeople(store, NOW.getTime());
    rememberPerson(store, { ...DAD, concern: "건강" }, null, undefined, later(5000));
    markSent(store, sending, [{ ...sending[1], id: "server01" }]);
    assert.deepEqual(readPeople(store, NOW.getTime()).map((p) => [p.name, p.id === "server01", p.sent]), [["아빠", false, undefined], ["민지", true, "saved"]]);
    // 고민만 바꿔도 다시 보내야 한다
    rememberPerson(store, { ...MINJI, concern: "돈" }, null, undefined, later(6000));
    assert.equal(readPeople(store, NOW.getTime())[0].sent, undefined);
    markSent(store, readPeople(store, NOW.getTime()), []);
    assert.deepEqual(readPeople(store, NOW.getTime()).map((p) => p.sent), ["refused", "refused"]);
  });

  it("고치거나 지운 것은 이 기기에도 똑같이 하고, 로그아웃하면 목록을 지운다", () => {
    rememberPerson(store, MINJI, null, undefined, NOW);
    rememberPerson(store, DAD, null, undefined, NOW);
    const [dad, minji] = readPeople(store, NOW.getTime());
    changeSaved(store, minji, { ...minji.birth, day: 20 });
    changeSaved(store, dad, null);
    assert.deepEqual(readPeople(store, NOW.getTime()).map((p) => [p.name, p.birth.day]), [["민지", 20]]);
    dropPeople(store);
    assert.equal(store.data.size, 0);
  });
});

const peopleRow = (v: BirthFormValues): PersonRow => {
  const s = new Store();
  rememberPerson(s, v, null, undefined, NOW);
  return peopleRows(readPeople(s, NOW.getTime()))[0];
};

describe("사주 목록: 회원 정보", () => {
  let mem: MemoryRedis;
  const ENV = ["PAYLOAD_ENCRYPTION_KEY", "DISCIPLE_CHAT"] as const;
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    for (const k of ENV) saved[k] = process.env[k];
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    // 꺼 둔 동안에도 목록은 옮기고 지울 수 있어야 한다
    process.env.DISCIPLE_CHAT = "0";
  });
  afterEach(() => {
    setRedisForTest(null);
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  const sent = (v: BirthFormValues, id: string) => {
    const { name, birth, concern } = peopleRow(v);
    return { id, name, birth, concern, at: new Date(Date.now() - 1000).toISOString(), question: "보내지 않아야 할 질문" };
  };
  async function change(b: Browser, body: unknown): Promise<{ status: number; names: string[] }> {
    const res = await peoplePOST(b.request("/api/member/people", { body }));
    const r = (await res.json()) as { people?: { name: string }[] };
    return { status: res.status, names: (r.people ?? []).map((p) => p.name).sort() };
  }

  it("로그인해야 하고, 같은 사람은 한 번만 담기며, 이름·생일은 암호화하고 질문은 담지 않는다", async () => {
    const b = new Browser();
    assert.equal((await change(b, { add: [sent(MINJI, "aaaaaaaa")] })).status, 401);
    const { userId } = await b.login("1");
    assert.deepEqual(await change(b, { add: [sent(MINJI, "aaaaaaaa"), sent(DAD, "bbbbbbbb")] }), { status: 200, names: ["민지", "아빠"] });
    // 다른 폰에서 같은 사람을 등록해도 먼저 담긴 번호를 쓴다
    assert.deepEqual((await change(b, { add: [{ ...sent(MINJI, "cccccccc"), concern: "돈" }] })).names, ["민지", "아빠"]);
    const me = await b.me();
    assert.deepEqual(me.member?.people.map((p) => [p.id, p.name, p.concern]).sort(), [["aaaaaaaa", "민지", "돈"], ["bbbbbbbb", "아빠", "일"]]);
    const raw = JSON.stringify(await mem.hgetall(`member:${userId}`));
    assert.ok(!raw.includes("민지") && !raw.includes("1993") && !raw.includes("질문"));
    assert.ok(!JSON.stringify(me).includes("보내지 않아야"));
  });

  it("만 14세 미만·없는 날짜·모르는 고민은 담지 않고, 20명까지 담는다", async () => {
    const b = new Browser();
    await b.login("1");
    const good = sent(MINJI, "aaaaaaaa");
    const bad = [
      { ...good, id: "bbbbbbbb", name: "아이", birth: { ...good.birth, year: new Date().getFullYear() - 5 } },
      { ...good, id: "cccccccc", name: "없는 날", birth: { ...good.birth, month: 2, day: 30 } },
      { ...good, id: "dddddddd", name: "고민", concern: "로또" },
      { ...good, id: "p:birth", name: "번호" },
      { ...good, id: "eeeeeeee", name: " " },
      null,
    ];
    assert.deepEqual(await change(b, { add: [...bad, good] }), { status: 200, names: ["민지"] });
    for (const part of [0, 1]) await change(b, { add: Array.from({ length: 15 }, (_, i) => ({ ...good, id: `person${part}${String(i).padStart(3, "0")}`, name: `손님${part}-${i}` })) });
    assert.equal((await b.me()).member?.people.length, MAX_PEOPLE);
  });

  it("'내 정보'에서는 고민 없이 등록한다(2027-01-01): 이름 있는 사람으로 담기고, 전체 사주를 보러 가며 고른 고민은 그 사람에 붙는다", async () => {
    process.env.DISCIPLE_CHAT = "1";
    const b = new Browser();
    const { userId } = await b.login("1");
    const minji = { id: "aaaaaaaa", name: "민지", birth: sent(MINJI, "x").birth, at: new Date(Date.now() - 1000).toISOString() };
    const stored = async () => peopleOf((await getMember(userId))!).map((p) => [p.id, p.name, p.concern, p.named ?? false]).sort();
    assert.deepEqual(await change(b, { add: [minji] }), { status: 200, names: ["민지"] });
    assert.deepEqual(await stored(), [["aaaaaaaa", "민지", null, true]]);
    // 생일이 같은 다른 사람(쌍둥이)을 등록해도 먼저 등록한 사람을 덮지 않는다
    assert.deepEqual((await change(b, { add: [{ ...minji, id: "bbbbbbbb", name: "민서" }] })).names, ["민서", "민지"]);
    // 고른 고민은 같은 사람에 붙고, 고민 없이 다시 등록해도 지워지지 않는다. 모르는 고민을 적어 보내면 받지 않는다
    await change(b, { add: [{ ...minji, id: "cccccccc", concern: "돈" }] });
    await change(b, { add: [{ ...minji, id: "dddddddd" }, { ...minji, id: "eeeeeeee", name: "로또", concern: "로또" }] });
    assert.deepEqual(await stored(), [["aaaaaaaa", "민지", "돈", false], ["bbbbbbbb", "민서", null, true]]);
    // 제자에게만 알려 준 생일('나')과 같은 생일을 이름을 붙여 등록하면 그 자리에 들어간다
    const say = async (birth: unknown) => assert.equal((await birthPOST(b.request("/api/member/birth", { body: { birth } }))).status, 200);
    const dad = sent(DAD, "x").birth;
    await say(dad);
    await say({ ...dad, gender: "F", year: 1970, day: 9 });
    assert.deepEqual((await stored()).map((p) => p[1]).sort(), ["나", "민서", "민지"]);
    await change(b, { add: [{ id: "ffffffff", name: "아빠", birth: dad, at: minji.at }] });
    assert.deepEqual((await stored()).map((p) => [p[1], p[3]]).sort(), [["민서", true], ["민지", false], ["아빠", true]]);
  });

  it("지우면 회원 정보에서 사라지고, 제자들이 보던 생일이면 그것도 지운다", async () => {
    const b = new Browser();
    const { userId } = await b.login("1");
    await change(b, { add: [sent(MINJI, "aaaaaaaa"), sent(DAD, "bbbbbbbb")] });
    await saveBirth(userId, sent(MINJI, "x").birth);
    assert.deepEqual((await change(b, { remove: "bbbbbbbb" })).names, ["민지"]);
    assert.ok(birthOf((await getMember(userId))!), "다른 사람을 지우면 제자들이 보는 생일은 그대로");
    assert.deepEqual((await change(b, { remove: "aaaaaaaa" })).names, []);
    assert.equal(birthOf((await getMember(userId))!), null);
    // 이름 없이 제자에게만 알려 준 생일('나')도 지울 수 있다
    await saveBirth(userId, sent(DAD, "x").birth);
    await change(b, { remove: MY_ROW });
    assert.equal(birthOf((await getMember(userId))!), null);
    assert.ok(await getMember(userId), "회원은 그대로");
  });

  it("생일을 고치면 목록과 제자들이 보는 생일이 같이 바뀐다. 다른 사람의 생일이면 목록만", async () => {
    process.env.DISCIPLE_CHAT = "1";
    const b = new Browser();
    const { userId } = await b.login("1");
    await change(b, { add: [sent(MINJI, "aaaaaaaa"), sent(DAD, "bbbbbbbb")] });
    const [minji, dad] = [sent(MINJI, "x").birth, sent(DAD, "x").birth];
    await saveBirth(userId, minji);
    const fix = async (person: string, birth: unknown) => (await birthPOST(b.request("/api/member/birth", { body: { birth, person } }))).status;
    assert.equal(await fix("aaaaaaaa", { ...minji, day: 20 }), 200);
    assert.equal(await fix("bbbbbbbb", { ...dad, day: 21 }), 200);
    assert.equal(await fix("zzzzzzzz", minji), 404);
    const m = (await getMember(userId))!;
    assert.deepEqual(peopleOf(m).map((p) => [p.name, p.birth.day]).sort(), [["민지", 20], ["아빠", 21]]);
    assert.equal(birthOf(m)?.day, 20);
  });

  it("대화창에서 생일을 바로잡으면 목록의 그 사람도 같이 고치고, 다른 사람의 생일로 바꾸면 목록은 그대로 둔다", async () => {
    process.env.DISCIPLE_CHAT = "1";
    const b = new Browser();
    const { userId } = await b.login("1");
    const [minji, dad] = [sent(MINJI, "aaaaaaaa"), sent(DAD, "bbbbbbbb")];
    const twin = { ...sent(MINJI, "cccccccc"), name: "민서", birth: { ...minji.birth, hour: 10, minute: 20 } };
    await change(b, { add: [minji, dad, twin] });
    await saveBirth(userId, minji.birth);
    const say = async (birth: unknown) => {
      assert.equal((await birthPOST(b.request("/api/member/birth", { body: { birth } }))).status, 200);
      const m = (await getMember(userId))!;
      const people = Object.fromEntries(peopleOf(m).map((p) => [p.name, `${p.birth.year}-${p.birth.month}-${p.birth.day} ${p.birth.hour}`]));
      return { seen: `${birthOf(m)!.year}-${birthOf(m)!.month}-${birthOf(m)!.day} ${birthOf(m)!.hour}`, ...people };
    };
    const rest = { 아빠: "1964-11-3 8", 민서: "1993-5-12 10" };
    assert.deepEqual(await say({ ...minji.birth, day: 13 }), { seen: "1993-5-13 null", 민지: "1993-5-13 null", ...rest });
    // 목록의 다른 사람(쌍둥이도)을 고른 것이면 그 사람으로 묻는 것이다
    assert.deepEqual(await say(twin.birth), { seen: "1993-5-12 10", 민지: "1993-5-13 null", ...rest });
    assert.deepEqual(await say({ ...dad.birth, year: 1966, day: 9 }), { seen: "1966-11-9 8", 민지: "1993-5-13 null", ...rest });
  });

  it("제자에게만 알려 준 생일은 다른 사람으로 바꿔도 '나'로 목록에 남고, 이름을 붙이면 그 자리에 들어간다", async () => {
    process.env.DISCIPLE_CHAT = "1";
    const b = new Browser();
    const { userId } = await b.login("1");
    const [minji, dad] = [sent(MINJI, "aaaaaaaa"), sent(DAD, "bbbbbbbb")];
    const say = async (birth: unknown) => assert.equal((await birthPOST(b.request("/api/member/birth", { body: { birth } }))).status, 200);
    const rows = async () => peopleRows([], (await b.me()).member).map((r) => [r.name, r.birth.year, r.mine]).sort();
    await say(minji.birth);
    // 바로잡은 것이면 따로 남기지 않는다
    await say({ ...minji.birth, year: 1994 });
    assert.deepEqual(await rows(), [["나", 1994, true]]);
    await change(b, { add: [dad] });
    await say(dad.birth);
    assert.deepEqual(await rows(), [["나", 1994, false], ["아빠", 1964, true]]);
    // 또 다른 사람의 생일을 적으면 그 사람은 '나'가 아니다
    await say({ ...minji.birth, gender: "M", year: 1980, day: 1 });
    assert.deepEqual(await rows(), [["나", 1994, false], ["아빠", 1964, false], ["이름 없는 사람", 1980, true]]);
    await say(dad.birth);
    assert.deepEqual(await rows(), [["나", 1994, false], ["아빠", 1964, true], ["이름 없는 사람", 1980, false]]);
    await change(b, { add: [{ ...minji, birth: { ...minji.birth, year: 1994 } }] });
    assert.deepEqual(await rows(), [["민지", 1994, false], ["아빠", 1964, true], ["이름 없는 사람", 1980, false]]);
    assert.ok(peopleOf((await getMember(userId))!).every((p) => p.name !== "나"));
  });

  it("탈퇴하면 목록도 남지 않는다", async () => {
    const b = new Browser();
    const member = await b.login("1");
    await change(b, { add: [sent(MINJI, "aaaaaaaa")] });
    await deleteMember((await getMember(member.userId))!);
    assert.deepEqual(Object.keys((await mem.hgetall(`member:${member.userId}`)) ?? {}), []);
  });
});

describe("사주 목록: 화면", () => {
  const sheet = (rows: PersonRow[], member: boolean) => renderToStaticMarkup(createElement(PeopleSheet, { rows, member, onChange: () => {}, onClose: () => {} }));

  it("등록한 사람을 누르면 전체 사주로 가고, 주소에는 이름이나 생일이 없다. 새로운 사람도 등록할 수 있다", () => {
    const html = sheet([peopleRow(MINJI), peopleRow(DAD)], false);
    assert.match(html, /누구 사주를 볼지 골라 줘/);
    assert.match(html, /민지/);
    assert.match(html, /1964년 11월 3일/);
    assert.match(html, /새로운 사람 등록하기/);
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/lifetime", "/lifetime", "/lifetime", "/me"]);
    assert.equal((html.match(/>지우기</g) ?? []).length, 2, "이 폰에만 있는 사람은 여기서 지운다");
    assert.match(html, /로그인하면 계속 남아/);
  });

  it("회원 정보에 있는 사람은 '내 정보'에서 고치고, 이름을 모르는 '나'는 이름과 고민을 먼저 묻는다", () => {
    const { birth } = peopleRow(MINJI);
    const html = sheet(peopleRows([], { birth, people: [] }), true);
    assert.doesNotMatch(html, />지우기</);
    assert.match(html, /내 정보/);
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/me?add=1", "/me"], "'나'는 바로 넘어가지 않고, 새로운 사람은 '내 정보'에서 등록한다");
    assert.equal(valuesOf({ name: "나", birth, concern: "돈" }).timeUnknown, true);
    assert.equal(safeBack("/me?add=1", "/"), "/", "로그인하고 돌아올 주소에는 쓰지 않는다");
  });

  it("사주 등록하기: 이름과 생일·시간·성별만 한 장에서 받는다. 요즘 마음에 걸리는 것은 묻지 않는다(2027-01-01 사용자 결정)", () => {
    const html = renderToStaticMarkup(createElement(PersonForm, { accent: "#fff", save: "저장하고 전체 사주 보기", onSave: async () => null }));
    const order = ["뭐라고 부를까?", "언제 태어났어?", ">양력<", 'aria-label="태어난 해"', 'aria-label="태어난 시"', "시간은 몰라", ">여자<", ">저장하고 전체 사주 보기<"].map((s) => html.indexOf(s));
    assert.ok(order.every((i) => i > 0), `${order}`);
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.doesNotMatch(html, /마음에 걸리는/);
    for (const b of CONCERN_BUTTONS) assert.ok(!html.includes(`>${b.label}<`), b.label);
    assert.match(nameProblem(" ")!, /뭐라고 부를지/);
    assert.equal(nameProblem("엄마"), null);
  });

  it("고민을 아직 고르지 않은 사람의 전체 사주: 고민 하나만 묻고, 누르면 바로 전체 사주로 간다. 이름을 모르는 생일이면 이름도 받는다", () => {
    const { birth } = peopleRow(MINJI);
    const row = (over: Partial<PersonRow>): PersonRow => ({ id: "aaaaaaaa", name: "민지", birth, concern: null, named: true, question: "", at: "", mine: false, saved: true, ...over });
    const sheetOf = (r: PersonRow) => renderToStaticMarkup(createElement(NameSheet, { row: r, onClose: () => {} }));
    const named = sheetOf(row({}));
    assert.match(named, /하나만 더 알려 줘/);
    assert.match(named, /민지 · 1993년 5월 12일/);
    assert.doesNotMatch(named, /뭐라고 부를까/);
    assert.deepEqual([...named.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]), CONCERN_BUTTONS.map((b) => ["/lifetime", b.label]));
    const unnamed = sheetOf(row({ id: MY_ROW, name: "나", named: undefined }));
    assert.match(unnamed, /두 가지만 더 알려 줘/);
    assert.ok(unnamed.indexOf("뭐라고 부를까?") > 0 && unnamed.indexOf("뭐라고 부를까?") < unnamed.indexOf("요즘 가장 마음에 걸리는 건?"));
    assert.deepEqual([isNameless(row({})), isNameless(row({ named: undefined })), isNameless(row({ named: undefined, concern: "돈" }))], [false, true, false]);
  });

  it("서버가 받지 않은 생일: 어린 나이면 나이 때문, 아니면 달력에 없는 날이라고 알린다", () => {
    const { birth } = peopleRow(MINJI);
    const now = new Date("2027-01-01T12:00:00+09:00");
    assert.match(refusedBirth({ ...birth, year: 2013 }, now), /만 14세/);
    assert.match(refusedBirth({ ...birth, year: 2012 }, now), /만 14세/);
    assert.doesNotMatch(refusedBirth({ ...birth, year: 1990, calendar: "lunar", isLeapMonth: true }, now), /만 14세/);
  });

  it("전체 사주 화면은 새로고침 복원보다 목록에서 고른 것을 먼저 본다", () => {
    const flow = fs.readFileSync("src/components/ProductFlow.tsx", "utf8");
    assert.ok(flow.indexOf('mid?.step === "landing" || mid?.step === "prepay"') < flow.indexOf("const last = loadLastPrepay();"));
    assert.ok(flow.indexOf('mid?.step === "ask"') < flow.indexOf("const last = loadLastPrepay();"));
    assert.match(flow, /minMs=\{picked \? 0 : ANALYZING_MIN_MS\}/, "고른 사람은 3초 연출 없이");
    assert.match(flow, /<PrePayScreen\s+key=\{hash\}/, "사람이 바뀌면 동의·첫마디를 이어받지 않는다");
  });
});
