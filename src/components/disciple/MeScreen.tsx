"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { MeInfo } from "@/app/api/member/me/route";
import { DISCIPLES } from "@/config/disciples";
import type { PouchLog } from "@/lib/member/pouch";
import { DisciplesHeader } from "./DisciplesHeader";
import { LoginPanel } from "./LoginPanel";
import { LOGIN_RESULT_TEXT, takeLoginResult } from "./login-result";

const ACCENT = "#C9A35B";
const when = (iso: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** 오간 기록 한 줄 */
export function logText(l: PouchLog): string {
  const who = l.who ? DISCIPLES[l.who].name : "제자";
  if (l.kind === "gift") return "가입 선물";
  if (l.kind === "buy") return "복주머니 샀어";
  if (l.kind === "use") return `${who}에게 질문`;
  if (l.kind === "back") return `${who}의 답이 오지 않아 돌려줬어`;
  return "환불";
}

/** 내 복주머니: 잔액과 오간 기록, 로그아웃, 탈퇴. 로그인하지 않았으면 가입 화면 */
export function MeScreen() {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<{ unlinked: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/member/me?log=1", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setMe((await res.json()) as MeInfo);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      const result = takeLoginResult();
      if (result) setNotice(LOGIN_RESULT_TEXT[result]);
      void load();
    });
  }, [load]);

  async function post(url: string): Promise<Record<string, unknown> | null> {
    if (busy) return null;
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as Record<string, unknown>;
    } catch {
      setNotice("잠깐 문제가 생겼어. 조금 뒤에 다시 눌러 줘.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (await post("/api/auth/logout")) await load();
  }
  async function leave() {
    const r = await post("/api/member/delete");
    if (r) setLeft({ unlinked: r.unlinked === true });
  }

  const card = "rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4";
  const member = me?.member;

  return (
    <main className="mx-auto min-h-dvh max-w-[375px] bg-[#2B1E3F] pb-10 text-[#F7EFDC]" data-testid="me">
      <DisciplesHeader title="내 복주머니" />
      <div className="space-y-4 px-4">
        {notice ? <p className="rounded-xl bg-white/8 px-3.5 py-3 text-[13.5px] leading-relaxed" role="status">{notice}</p> : null}

        {left ? (
          <section className={card} data-testid="left">
            <p className="text-[16px] font-semibold">탈퇴했어. 회원 정보와 대화는 모두 지웠어.</p>
            {left.unlinked ? null : <p className="mt-2 text-[13.5px] leading-relaxed text-white/75">카카오에 남은 연결은 네가 직접 끊을 수 있어. 카카오계정의 &lsquo;연결된 서비스 관리&rsquo;에서 혜안아씨를 찾아 연결을 끊어 줘.</p>}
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
            <h2 className="text-[17px] font-semibold">가입하면 복주머니 1개를 줄게</h2>
            <p className="mt-1 mb-4 text-[13.5px] leading-relaxed text-white/70">복주머니 하나로 제자에게 질문 하나를 할 수 있어. 전에 가입했으면 그대로 이어져.</p>
            <LoginPanel methods={me} back="/me" accent={ACCENT} onDone={() => { setNotice(null); void load(); }} />
          </section>
        ) : (
          <>
            <section className={card}>
              <p className="text-[13px] text-white/60">{member.label}</p>
              <p className="mt-1 text-[24px] font-semibold" data-testid="me-balance">
                복주머니 {member.balance}개
              </p>
              {member.gift === "device" ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/60">가입 선물은 이 폰에서 이미 한 번 나가서 이번에는 주지 못했어.</p> : null}
              {member.gift === "later" ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/60">오늘 선물이 다 나갔어. 내일 다시 들어오면 넣어 줄게.</p> : null}
            </section>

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
                    탈퇴하면 남은 복주머니 {member.balance}개와 제자들과 나눈 대화가 바로 지워지고 되돌릴 수 없어. 산 지 7일이 안 된 복주머니는 먼저 환불받아.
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
