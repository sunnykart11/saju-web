"use client";

import { useEffect, useState } from "react";
import { isLoginEmail } from "@/lib/email-check";
import { trackMemberJoin } from "@/lib/analytics-events";
import { trackMetaRegistration } from "@/lib/metaPixel";
import { postJson } from "./post";

export type LoginMethods = { kakao: boolean; email: boolean };

type Props = {
  methods: LoginMethods;
  /** 카카오에서 돌아올 화면 */
  back: string;
  accent: string;
  /** 카카오로 넘어가기 직전에 할 일(질문 맡기기). 못 하면 false */
  beforeKakao?: () => Promise<boolean>;
  /** 카카오톡을 거쳐 다른 브라우저로 돌아온 손님(login=again). 동의와 질문 맡기기는 떠나기 전에 마쳤으므로 한 번만 누르면 된다 */
  resume?: boolean;
  /** created: 로그인이 아니라 새로 가입했다 */
  onDone: (created: boolean) => void;
};

/** 카카오로 넘긴다. 화면이 아니라 API라 화면 이동(router)이 아니라 브라우저가 직접 연다 */
function openKakao(back: string): void {
  const start = new URL("/api/auth/kakao/start", window.location.origin);
  start.searchParams.set("back", back);
  window.location.assign(start);
}

const AGREEMENTS = [
  { id: "age", label: "만 14세 이상이야 (필수)", href: null },
  { id: "terms", label: "회원 약관에 동의해 (필수)", href: "/member-terms" },
  { id: "privacy", label: "개인정보 수집·이용과 국외 이전에 동의해 (필수)", href: "/privacy" },
] as const;

const FAIL: Record<string, string> = {
  wait: "방금 보냈어. 30초 뒤에 다시 받을 수 있어.",
  limit: "오늘은 이메일로 더 보낼 수 없어. 내일 다시 해 줘.",
  mail: "메일을 보내지 못했어. 주소가 맞는지 보고 다시 눌러 줘.",
  email: "이메일 주소를 다시 확인해 줘. 예: name@gmail.com",
  wrong: "번호가 달라. 메일에 온 6자리를 다시 넣어 줘.",
  expired: "번호를 쓸 수 있는 시간이 지났어. 새로 받아 줘.",
  busy: "너무 자주 눌렀어. 1분 뒤에 다시 해 줘.",
  none: "이 주소로 가입한 적이 없어. 지금은 새로 가입을 받지 않아.",
};
/** 제자가 AI라는 안내 */
export const AI_NOTICE = "제자들은 AI야. 답은 재미와 참고로만 봐 줘.";

const failText = (reason?: string) => FAIL[reason ?? ""] ?? "잠깐 문제가 생겼어. 조금 뒤에 다시 눌러 줘.";

/** 가입·로그인: 필수 동의 → 카카오 또는 이메일 인증번호. 처음이면 가입, 다시 오면 로그인이다(손님은 구분하지 않아도 된다) */
export function LoginPanel({ methods, back, accent, beforeKakao, resume = false, onDone }: Props) {
  const [agreed, setAgreed] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"pick" | "code">("pick");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** 번호를 다시 받을 수 있을 때까지 남은 초 */
  const [wait, setWait] = useState(0);
  /** 이어서 하기 대신 처음부터 고르겠다고 했는가 */
  const [restart, setRestart] = useState(false);
  const allAgreed = agreed.length === AGREEMENTS.length;

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // 카카오 화면에서 뒤로 가기로 돌아오면 멈춘 화면이 그대로 나온다. 다시 누를 수 있게 푼다
  useEffect(() => {
    const wake = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, []);

  const toggle = (id: string) => {
    setNotice(null);
    setAgreed((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  };
  /** 동의하지 않았으면 알려 주고 멈춘다 */
  const ready = () => {
    if (busy) return false;
    if (allAgreed) return true;
    setNotice("먼저 위의 '모두 동의할게'에 체크해 줘.");
    return false;
  };

  async function kakao() {
    if (!ready()) return;
    setBusy(true);
    setNotice(null);
    if (beforeKakao && !(await beforeKakao())) {
      setBusy(false);
      setNotice(failText());
      return;
    }
    openKakao(back);
  }

  async function sendCode() {
    if (!ready()) return;
    if (!isLoginEmail(email.trim())) return setNotice(FAIL.email);
    setBusy(true);
    setNotice(null);
    const r = await postJson("/api/auth/email/send", { email: email.trim(), agreed: true });
    setBusy(false);
    // 방금 보낸 번호가 있으면 그 번호를 넣는 화면으로 간다
    if (!r.ok && r.reason !== "wait") return setNotice(r.reason === "limit" && methods.kakao ? "오늘은 이메일로 더 보낼 수 없어. 카카오로 시작하거나 내일 다시 해 줘." : failText(r.reason));
    setCode("");
    setStep("code");
    setWait(30);
  }

  async function verify(value: string) {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setNotice(null);
    const r = await postJson<{ created: boolean }>("/api/auth/email/verify", { email: email.trim(), code: value });
    if (!r.ok) {
      setBusy(false);
      setCode("");
      return setNotice(failText(r.reason));
    }
    if (r.created) {
      trackMemberJoin();
      void trackMetaRegistration();
    }
    onDone(r.created === true);
  }

  const field = "w-full rounded-xl border border-white/20 bg-white/5 px-3.5 py-3 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-[var(--accent)]";

  if (resume && !restart && methods.kakao) {
    return (
      <div className="space-y-3" data-testid="login-resume">
        <button
          type="button"
          onClick={() => {
            setBusy(true);
            openKakao(back);
          }}
          disabled={busy}
          className="pressable w-full rounded-xl bg-[#FEE500] py-3.5 text-[15px] font-semibold text-black/85 disabled:opacity-60"
        >
          여기서 이어서 하기
        </button>
        <button type="button" onClick={() => setRestart(true)} disabled={busy} className="w-full text-center text-[13px] text-white/60 underline underline-offset-4">
          다른 방법으로 가입하기
        </button>
      </div>
    );
  }

  if (step === "code") {
    return (
      <div className="space-y-3" style={{ "--accent": accent } as React.CSSProperties} data-testid="login-code">
        <p className="text-[14px] leading-relaxed text-white/85">
          <b className="font-semibold text-white">{email.trim()}</b>로 6자리 번호를 보냈어. 10분 안에 넣어 줘. 안 보이면 스팸함도 봐 줘.
        </p>
        <input
          className={`${field} text-center text-[22px] tracking-[0.4em]`}
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            if (v.length === 6) void verify(v);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          placeholder="000000"
          aria-label="인증번호 6자리"
        />
        {notice ? <p className="text-[13px] text-red-300" role="alert">{notice}</p> : null}
        <button type="button" onClick={() => void verify(code)} disabled={busy || code.length !== 6} className="pressable w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] disabled:opacity-40" style={{ background: accent }}>
          {busy ? "확인하는 중" : "확인"}
        </button>
        <div className="flex justify-center gap-4 text-[13px] text-white/60">
          <button type="button" onClick={() => void sendCode()} disabled={busy || wait > 0} className="underline underline-offset-4 disabled:no-underline disabled:opacity-60">
            {wait > 0 ? `다시 받기 (${wait}초)` : "번호 다시 받기"}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep("pick");
              setNotice(null);
            }}
            className="underline underline-offset-4"
          >
            이메일 고치기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" style={{ "--accent": accent } as React.CSSProperties} data-testid="login-pick">
      <div className="rounded-xl bg-white/5 px-3.5 py-3">
        <label className="flex items-center gap-2.5 text-[14.5px] font-semibold text-white">
          <input type="checkbox" className="h-4 w-4" checked={allAgreed} onChange={() => { setNotice(null); setAgreed(allAgreed ? [] : AGREEMENTS.map((a) => a.id)); }} />
          모두 동의할게
        </label>
        <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
          {AGREEMENTS.map((a) => (
            <div key={a.id} className="flex items-start justify-between gap-2 text-[12.5px] leading-snug text-white/70">
              <label className="flex items-start gap-2.5">
                <input type="checkbox" className="mt-0.5" checked={agreed.includes(a.id)} onChange={() => toggle(a.id)} />
                <span className="break-keep">{a.label}</span>
              </label>
              {a.href ? (
                <a href={a.href} target="_blank" rel="noopener noreferrer" className="shrink-0 text-white/50 underline underline-offset-2">
                  보기
                </a>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      {/* 제자가 AI라는 안내는 가입하는 자리에서 한다(2027-01-01 사용자 결정: 첫 화면과 대화창에서는 뺐다. 회원 약관 제2조·제10조에도 있다) */}
      <p className="text-center text-[11.5px] text-white/50" data-testid="ai-notice">
        {AI_NOTICE}
      </p>

      {notice ? <p className="text-center text-[13px] text-red-300" role="alert">{notice}</p> : null}

      {methods.kakao ? (
        <button type="button" onClick={() => void kakao()} disabled={busy} className="pressable flex w-full items-center justify-center gap-2 rounded-xl bg-[#FEE500] py-3.5 text-[15px] font-semibold text-black/85 disabled:opacity-60" data-testid="login-kakao">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path fill="#000" d="M12 3.5c-5 0-9 3.1-9 7 0 2.5 1.7 4.7 4.2 6l-.9 3.3c-.1.4.3.6.6.4l3.9-2.6c.4 0 .8.1 1.2.1 5 0 9-3.1 9-7.2s-4-7-9-7Z" />
          </svg>
          카카오로 시작하기
        </button>
      ) : null}

      {methods.email ? (
        <div className="space-y-2">
          {methods.kakao ? <p className="pt-1 text-center text-[12px] text-white/45">또는 이메일로</p> : null}
          <input className={field} value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void sendCode(); }} type="email" inputMode="email" autoComplete="email" placeholder="name@gmail.com" aria-label="이메일" />
          <button type="button" onClick={() => void sendCode()} disabled={busy} className="pressable w-full rounded-xl border border-white/25 py-3 text-[14.5px] text-white/90 disabled:opacity-60">
            {busy ? "잠깐만" : "인증번호 받기"}
          </button>
        </div>
      ) : null}

      {!methods.kakao && !methods.email ? <p className="text-center text-[13.5px] text-white/70">지금은 가입을 받지 못하고 있어. 조금 뒤에 다시 와 줘.</p> : null}
    </div>
  );
}
