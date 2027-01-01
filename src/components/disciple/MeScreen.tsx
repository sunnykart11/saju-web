"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MeInfo } from "@/app/api/member/me/route";
import { DISCIPLES } from "@/config/disciples";
import { browserStore } from "@/lib/chat/device";
import { dropKept, keep } from "@/lib/disciple/keep";
import { BIRTH_FAIL, birthText, refusedBirth } from "@/lib/member/birth-form";
import type { MemberBirth } from "@/lib/member/members";
import type { PouchLog } from "@/lib/member/pouch";
import { changeSaved, dropPeople, MAX_PEOPLE, MY_ROW, newPersonId, peopleRows, personKey, startWith, type Person, type PersonRow } from "@/lib/people";
import { BirthForm } from "./BirthForm";
import { DealOffer } from "./DealOffer";
import { DisciplesHeader } from "./DisciplesHeader";
import { LoginPanel } from "./LoginPanel";
import { LOGIN_RESULT_TEXT, takeAdd, takeLoginResult } from "./login-result";
import { NameSheet } from "./PeopleSheet";
import { PersonForm } from "./PersonForm";
import { postJson } from "./post";
import { useMe } from "./use-me";

const ACCENT = "#C9A35B";
const when = (iso: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** 오간 기록 한 줄 */
export function logText(l: PouchLog): string {
  const who = l.who ? DISCIPLES[l.who].name : "제자";
  if (l.kind === "gift") return "가입 선물";
  if (l.kind === "buy") return "복주머니 샀어";
  if (l.kind === "use") return `${who}에게 질문`;
  if (l.kind === "back") return l.free ? `${who}의 답에 복주머니를 받지 않았어` : `${who}의 답이 오지 않아 돌려줬어`;
  return "환불";
}

/** 내 정보: 복주머니 잔액, 사주 목록(여기서 등록한다), 오간 기록, 로그아웃, 탈퇴. 로그인하지 않았으면 가입 화면이고, 새로 가입하면 첫 화면으로 보낸다 */
export function MeScreen() {
  const router = useRouter();
  const { me, failed, load } = useMe(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [resume, setResume] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** 생일을 고치는 사람 / 지울지 한 번 더 묻는 사람 / 전체 사주를 보려면 고민(이름을 모르면 이름도)을 더 받아야 하는 사람 */
  const [editing, setEditing] = useState<PersonRow | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [naming, setNaming] = useState<PersonRow | null>(null);
  /** 사주를 등록하는 중. full: 첫 화면의 혜안아씨 카드에서 와서, 등록하면 그 사람의 전체 사주로 이어 간다 */
  const [adding, setAdding] = useState<{ full: boolean } | null>(null);
  /** 막 가입해서 첫 화면으로 가는 중 */
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<{ unlinked: boolean } | null>(null);

  /** 막 가입했다: 받은 복주머니로 바로 물을 수 있게 첫 화면으로 보낸다. 선물을 못 받았으면 까닭이 적힌 이 화면에 둔다(할인 창도 여기서 뜬다) */
  function welcome(info: MeInfo | null) {
    if (info?.member?.gift === "had") return router.replace("/ask");
    setMoving(false);
  }

  useEffect(() => {
    queueMicrotask(() => {
      const result = takeLoginResult();
      setResume(result === "again");
      setMoving(result === "new");
      if (takeAdd()) setAdding({ full: true });
      void load().then((info) => {
        if (result === "new") welcome(info);
        // 이미 로그인해 둔 브라우저로 돌아왔으면 더 할 일이 없다
        if (result && !info?.member) setNotice(LOGIN_RESULT_TEXT[result]);
      });
    });
    // 들어올 때 한 번만 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  async function post<T extends object = object>(url: string, body: unknown = {}) {
    if (busy) return {} as Partial<T> & { ok?: boolean; reason?: string };
    setBusy(true);
    setNotice(null);
    const r = await postJson<T>(url, body);
    setBusy(false);
    return r;
  }
  const FAILED = "잠깐 문제가 생겼어. 조금 뒤에 다시 눌러 줘.";

  async function logout() {
    if ((await post("/api/auth/logout")).ok) {
      dropKept();
      dropPeople(browserStore());
      await load();
    } else setNotice(FAILED);
  }
  async function leave() {
    const r = await post<{ unlinked: boolean }>("/api/member/delete");
    if (r.ok) {
      dropKept();
      dropPeople(browserStore());
      setLeft({ unlinked: r.unlinked === true });
    } else setNotice(r.reason === "busy" ? "답을 받는 중이야. 끝난 뒤에 다시 눌러 줘." : FAILED);
  }
  /** 제자들이 보는 생일을 바꾼다. row를 주면 사주 목록에 있는 그 사람의 생일을 고친다 */
  async function saveBirth(birth: MemberBirth, row?: PersonRow): Promise<string | null> {
    // 바꾼 것이 없으면 닫기만 한다
    if (editing && birthText(editing.birth) === birthText(birth)) {
      setEditing(null);
      return null;
    }
    const r = await post("/api/member/birth", { birth, ...(row && row.id !== MY_ROW ? { person: row.id } : {}) });
    if (!r.ok) return BIRTH_FAIL[r.reason ?? ""] ?? FAILED;
    // 대화창에서 가입 전에 적어 둔 옛 생일이 다음 질문에 딸려 가 이것을 덮지 않게 한다
    if (!row || row.mine) keep({ birth: null });
    if (row) changeSaved(browserStore(), row, birth);
    await load();
    setEditing(null);
    return null;
  }
  /** 사주 목록에 새 사람을 넣는다(이름과 생일만. 고민은 전체 사주를 보러 갈 때 고른다) */
  async function register(p: { name: string; birth: MemberBirth }): Promise<string | null> {
    const person = { id: newPersonId(), at: new Date().toISOString(), ...p };
    const r = await post<{ people: Person[] }>("/api/member/people", { add: [person] });
    if (!r.ok || !r.people) return r.reason === "wait" ? "제자가 답하는 중이야. 답이 끝나면 다시 눌러 줘." : (BIRTH_FAIL[r.reason ?? ""] ?? FAILED);
    // 받지 못한 사람은 돌려준 목록에 없다
    if (!r.people.some((x) => personKey(x) === personKey(person))) return r.people.length >= MAX_PEOPLE ? `사주는 ${MAX_PEOPLE}명까지 등록할 수 있어. 안 보는 사람을 지우고 다시 눌러 줘.` : refusedBirth(p.birth);
    const full = adding?.full;
    const info = await load();
    setAdding(null);
    // 첫 화면의 혜안아씨 카드에서 왔으면 그 사람의 전체 사주로 이어 간다: 전에 고른 고민이 있으면 바로, 없으면 고민을 묻는다
    const row = full ? peopleRows([], info?.member).find((x) => personKey(x) === personKey(person)) : undefined;
    if (row?.concern) {
      startWith({ ...row, concern: row.concern }, browserStore(), true);
      router.push("/lifetime");
    } else if (row) setNaming(row);
    return null;
  }
  async function remove(row: PersonRow) {
    const r = await post("/api/member/people", { remove: row.id });
    if (!r.ok) return setNotice(r.reason === "wait" ? "제자가 답하는 중이야. 답이 끝나면 다시 눌러 줘." : FAILED);
    changeSaved(browserStore(), row, null);
    if (row.mine) keep({ birth: null });
    setRemoving(null);
    await load();
  }

  const card = "rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4";
  const act = "underline underline-offset-4 disabled:opacity-50";
  const member = me?.member;
  const people = peopleRows([], member);

  return (
    <main className="mx-auto min-h-dvh max-w-[375px] bg-[#2B1E3F] pb-10 text-[#F7EFDC]" data-testid="me">
      <DisciplesHeader title="내 정보" />
      <div className="space-y-4 px-4">
        {notice ? <p className="rounded-xl bg-white/8 px-3.5 py-3 text-[13.5px] leading-relaxed" role="status">{notice}</p> : null}

        {left ? (
          <section className={card} data-testid="left">
            <p className="text-[16px] font-semibold">탈퇴했어. 회원 정보와 대화는 모두 지웠어.</p>
            {left.unlinked ? null : <p className="mt-2 text-[13.5px] leading-relaxed text-white/75">카카오에 남은 연결은 네가 직접 끊을 수 있어. 카카오톡 더보기 &gt; 설정 &gt; 카카오계정 &gt; 계정 이용 &gt; 연결된 서비스 관리에서 혜안아씨를 골라 연결을 해제해 줘.</p>}
            <Link href="/" className="pressable mt-4 block rounded-xl py-3 text-center text-[14.5px] font-semibold text-[#2B1E3F]" style={{ background: ACCENT }}>
              처음 화면으로
            </Link>
          </section>
        ) : failed ? (
          <section className={card}>
            <p className="text-[14px]">불러오지 못했어.</p>
            <button type="button" onClick={() => void load()} className="mt-3 rounded-xl border border-white/25 px-4 py-2 text-[13.5px]">
              다시 불러오기
            </button>
          </section>
        ) : !me || moving ? (
          <p className="py-10 text-center text-[13.5px] text-white/60" role="status">불러오는 중</p>
        ) : !member ? (
          <section className={card}>
            <h2 className="text-[17px] font-semibold">{me.open ? "가입하면 복주머니 1개를 줄게" : "지금은 제자 상담소를 쉬고 있어"}</h2>
            <p className="mt-1 mb-4 text-[13.5px] leading-relaxed text-white/70">
              {me.open ? "복주머니 하나로 제자에게 질문 하나를 할 수 있어. 전에 가입했으면 그대로 이어져." : "새로 가입은 받지 않아. 전에 가입했으면 들어와서 남은 복주머니를 보거나 탈퇴할 수 있어."}
            </p>
            <LoginPanel
              methods={me}
              back="/me"
              accent={ACCENT}
              resume={resume}
              onDone={(created) => {
                setNotice(null);
                setMoving(created);
                void load().then((info) => created && welcome(info));
              }}
            />
          </section>
        ) : adding && me.open ? (
          <div className="space-y-2" data-testid="me-add">
            <div className="flex items-center justify-between px-1 text-[14.5px]">
              <h2 className="font-semibold">사주 등록하기</h2>
              <button type="button" onClick={() => setAdding(null)} disabled={busy} className={`text-[13px] text-white/60 ${act}`}>
                그만두기
              </button>
            </div>
            <PersonForm accent={ACCENT} save={adding.full ? "저장하고 전체 사주 보기" : "저장"} onSave={register} />
          </div>
        ) : (
          <>
            <section className={card}>
              <p className="text-[13px] text-white/60">{member.label}</p>
              <p className="mt-1 text-[24px] font-semibold" data-testid="me-balance">
                복주머니 {member.balance}개
              </p>
              {member.gift === "device" ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/60">가입 선물은 한 사람에 한 번, 한 폰에 한 번이야. 전에 나가서 이번에는 주지 못했어.</p> : null}
              {member.gift === "later" ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/60">오늘 선물이 다 나갔어. 내일 다시 들어오면 넣어 줄게.</p> : null}
              {me.open ? (
                <Link href="/pouch" className="pressable mt-3 block rounded-xl py-3 text-center text-[14.5px] font-semibold text-[#2B1E3F]" style={{ background: ACCENT }}>
                  충전하기
                </Link>
              ) : null}
            </section>

            {editing ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1 text-[14.5px]">
                  <h2 className="min-w-0 truncate font-semibold">{editing.name}의 생일 고치기</h2>
                  <button type="button" onClick={() => setEditing(null)} disabled={busy} className={`shrink-0 text-[13px] text-white/60 ${act}`}>
                    그만두기
                  </button>
                </div>
                <BirthForm initial={editing.birth} accent={ACCENT} onSubmit={(birth) => saveBirth(birth, editing)} />
              </div>
            ) : (
              <section className={card} data-testid="me-people">
                <h2 className="text-[14.5px] font-semibold">사주 목록</h2>
                {people.length ? (
                  <>
                    <ul className="mt-1 divide-y divide-white/10">
                      {people.map((p) => (
                        <li key={p.id} className="py-3" data-testid="me-person">
                          <div className="flex items-center gap-2">
                            <b className="min-w-0 truncate text-[14.5px] font-semibold">{p.name}</b>
                            {p.mine ? <span className="shrink-0 rounded-full bg-[#C9A35B]/20 px-2 py-0.5 text-[11px] text-[#ECCF94]">제자들이 보는 사주</span> : null}
                            {removing === p.id ? null : (
                              <span className="ml-auto flex shrink-0 gap-3.5 pl-1 text-[12.5px] text-white/55">
                                {me.open ? (
                                  <button type="button" onClick={() => setEditing(p)} disabled={busy} className={act}>
                                    고치기
                                  </button>
                                ) : null}
                                <button type="button" onClick={() => setRemoving(p.id)} disabled={busy} className={act}>
                                  지우기
                                </button>
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[13px] text-white/75">{birthText(p.birth)}</p>
                          {removing === p.id ? (
                            <div className="mt-2 flex items-center justify-between gap-2 text-[13px]" role="alertdialog" aria-label="지우기 확인">
                              <span className="leading-snug">{p.mine ? "지울까? 다음에 제자에게 물을 때 생일을 다시 넣으면 돼." : "목록에서 지울까?"}</span>
                              <span className="flex shrink-0 gap-2">
                                <button type="button" onClick={() => setRemoving(null)} disabled={busy} className="rounded-lg border border-white/25 px-3 py-1.5">
                                  그만두기
                                </button>
                                <button type="button" onClick={() => void remove(p)} disabled={busy} className="rounded-lg bg-red-300 px-3 py-1.5 font-semibold text-[#2B1E3F] disabled:opacity-50">
                                  지우기
                                </button>
                              </span>
                            </div>
                          ) : me.open ? (
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-white/75">
                              {p.concern ? (
                                <Link href="/lifetime" onClick={() => startWith({ ...p, concern: p.concern! }, browserStore(), true)} className={`text-[#E9D08A] ${act}`}>
                                  전체 사주 보기
                                </Link>
                              ) : (
                                <button type="button" onClick={() => setNaming(p)} className={`text-[#E9D08A] ${act}`}>
                                  전체 사주 보기
                                </button>
                              )}
                              {p.mine ? null : (
                                <button type="button" onClick={() => void saveBirth(p.birth).then(setNotice)} disabled={busy} className={act}>
                                  제자들에게 이 사주로 묻기
                                </button>
                              )}
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-[12px] leading-relaxed text-white/50">생일을 바꾸면 제자들은 다음 질문부터 새 생일로 봐.</p>
                  </>
                ) : (
                  <p className="mt-1.5 text-[13.5px] leading-relaxed break-keep text-white/80">아직 없어. 한 번 등록해 두면 전체 사주를 볼 때도, 제자에게 물을 때도 골라 쓸 수 있어.</p>
                )}
                {me.open ? (
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setAdding({ full: false });
                      window.scrollTo(0, 0);
                    }}
                    disabled={busy}
                    className="pressable mt-3 w-full rounded-xl border border-[#C9A35B]/60 py-3 text-[14.5px] font-semibold text-[#E9D08A] disabled:opacity-50"
                    data-testid="me-add-open"
                  >
                    사주 등록하기
                  </button>
                ) : null}
              </section>
            )}

            <section className={card}>
              <h2 className="text-[14.5px] font-semibold">오간 기록</h2>
              {member.log?.length ? (
                <ul className="mt-2 divide-y divide-white/10">
                  {[...member.log].reverse().map((l, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
                      <span>
                        {logText(l)}
                        <span className="block text-[11.5px] text-white/45">{when(l.at)}</span>
                      </span>
                      <span className={l.n > 0 ? "text-[#E9D08A]" : "text-white/70"}>{l.n > 0 ? `+${l.n}` : l.n}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[13px] text-white/60">아직 없어.</p>
              )}
            </section>

            <section className="space-y-3 px-1 pt-1 text-[13px] text-white/60">
              <div className="flex gap-4">
                <button type="button" onClick={() => void logout()} disabled={busy} className="underline underline-offset-4">
                  로그아웃
                </button>
                <button type="button" onClick={() => setLeaving(true)} disabled={busy} className="underline underline-offset-4">
                  탈퇴
                </button>
                <Link href="/member-terms" className="underline underline-offset-4">
                  회원 약관
                </Link>
              </div>
              {leaving ? (
                <div className="rounded-2xl border border-red-300/40 p-4 text-white/85" role="alertdialog" aria-label="탈퇴 확인">
                  <p className="leading-relaxed">
                    탈퇴하면 남은 복주머니 {member.balance}개와 사주 목록, 제자들과 나눈 대화가 바로 지워지고 되돌릴 수 없어. 다시 가입해도 가입 선물은 또 나가지 않아.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setLeaving(false)} className="flex-1 rounded-xl border border-white/25 py-2.5">
                      그만두기
                    </button>
                    <button type="button" onClick={() => void leave()} disabled={busy} className="flex-1 rounded-xl bg-red-300 py-2.5 font-semibold text-[#2B1E3F] disabled:opacity-50">
                      {busy ? "지우는 중" : "탈퇴하기"}
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>
      {naming ? <NameSheet row={naming} onClose={() => setNaming(null)} /> : null}
      <DealOffer me={me} on={Boolean(member) && !moving && !adding && !editing && !naming} />
    </main>
  );
}
