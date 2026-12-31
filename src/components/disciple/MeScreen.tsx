"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DISCIPLES } from "@/config/disciples";
import { browserStore } from "@/lib/chat/device";
import { dropKept, keep } from "@/lib/disciple/keep";
import { BIRTH_FAIL, birthText } from "@/lib/member/birth-form";
import type { MemberBirth } from "@/lib/member/members";
import type { PouchLog } from "@/lib/member/pouch";
import { changeSaved, dropPeople, MY_ROW, peopleRows, type PersonRow } from "@/lib/people";
import { BirthForm } from "./BirthForm";
import { DisciplesHeader } from "./DisciplesHeader";
import { LoginPanel } from "./LoginPanel";
import { LOGIN_RESULT_TEXT, takeLoginResult } from "./login-result";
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

/** 내 정보: 복주머니 잔액, 사주 목록, 오간 기록, 로그아웃, 탈퇴. 로그인하지 않았으면 가입 화면 */
export function MeScreen() {
  const { me, failed, load } = useMe(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [resume, setResume] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** 생일을 고치는 사람 / 지울지 한 번 더 묻는 사람 */
  const [editing, setEditing] = useState<PersonRow | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<{ unlinked: boolean } | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      const result = takeLoginResult();
      setResume(result === "again");
      void load().then((info) => {
        // 이미 로그인해 둔 브라우저로 돌아왔으면 더 할 일이 없다
        if (result && !info?.member) setNotice(LOGIN_RESULT_TEXT[result]);
      });
    });
  }, [load]);

  async function post(url: string, body: unknown = {}) {
    if (busy) return {};
    setBusy(true);
    setNotice(null);
    const r = await postJson<{ unlinked: boolean }>(url, body);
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
    const r = await post("/api/member/delete");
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
        ) : !me ? (
          <p className="py-10 text-center text-[13.5px] text-white/60" role="status">불러오는 중</p>
        ) : !member ? (
          <section className={card}>
            <h2 className="text-[17px] font-semibold">{me.open ? "가입하면 복주머니 1개를 줄게" : "지금은 제자 상담소를 쉬고 있어"}</h2>
            <p className="mt-1 mb-4 text-[13.5px] leading-relaxed text-white/70">
              {me.open ? "복주머니 하나로 제자에게 질문 하나를 할 수 있어. 전에 가입했으면 그대로 이어져." : "새로 가입은 받지 않아. 전에 가입했으면 들어와서 남은 복주머니를 보거나 탈퇴할 수 있어."}
            </p>
            <LoginPanel methods={me} back="/me" accent={ACCENT} resume={resume} onDone={() => { setNotice(null); void load(); }} />
          </section>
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
                          <p className="flex items-center gap-2">
                            <b className="min-w-0 truncate text-[14.5px] font-semibold">{p.name}</b>
                            {p.mine ? <span className="shrink-0 rounded-full bg-[#C9A35B]/20 px-2 py-0.5 text-[11px] text-[#ECCF94]">제자들이 보는 사주</span> : null}
                          </p>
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
                          ) : (
                            <div className="mt-1.5 flex gap-4 text-[12.5px] text-white/55">
                              {me.open ? (
                                <button type="button" onClick={() => setEditing(p)} disabled={busy} className={act}>
                                  고치기
                                </button>
                              ) : null}
                              <button type="button" onClick={() => setRemoving(p.id)} disabled={busy} className={act}>
                                지우기
                              </button>
                              {me.open && !p.mine ? (
                                <button type="button" onClick={() => void saveBirth(p.birth).then(setNotice)} disabled={busy} className={act}>
                                  제자들에게 이 사주로 묻기
                                </button>
                              ) : null}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-[12px] leading-relaxed text-white/50">혜안아씨에게 등록한 사람도 여기에 모여. 생일을 바꾸면 제자들은 다음 질문부터 새 생일로 봐.</p>
                  </>
                ) : (
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/80">아직 없어. 제자에게 처음 묻거나 혜안아씨에게 사주를 등록하면 여기에 모여.</p>
                )}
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
    </main>
  );
}
