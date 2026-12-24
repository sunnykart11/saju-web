"use client";

import { useState } from "react";
import { trackEmailEntered } from "@/lib/analytics-events";
import { emailProblem, isValidEmail } from "@/lib/email-check";
import { useInAppGuide } from "./InAppGuide";

type MailState = { email: string | null; sent: boolean };

/**
 * 결제 뒤 이메일 칸(2026-12-24): "PDF로도 보내줄게". 완성 전에 적으면 다 만든 직후에, 완성 뒤에 적으면 바로 보낸다.
 * 메일은 한 번만 간다(서버가 막는다). 보낸 뒤에는 주소만 보여 준다. 형식이 틀리면 칸 바로 아래에 이유를 보여 준다
 */
export function MailBox({ orderId, viewToken, initial, done }: { orderId: string; viewToken: string; initial: MailState | null | undefined; done: boolean }) {
  const [input, setInput] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ email: string; state: "saved" | "sending" | "sent" } | null>(null);
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const known = saved ?? (initial?.email ? { email: initial.email, state: initial.sent ? ("sent" as const) : ("saved" as const) } : null);
  const problem = emailProblem(input, touched || tried);

  async function submit() {
    setTried(true);
    setErr(null);
    if (!isValidEmail(input.trim())) return;
    setBusy(true);
    try {
      const res = await fetch("/api/order/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, t: viewToken, email: input.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; state?: "saved" | "sending" | "sent"; email?: string; error?: string };
      if (!res.ok || !data.ok || !data.state) {
        setErr(res.status === 429 ? "잠깐 뒤에 다시 눌러 줘." : data.error === "invalid_email" ? "이메일 형식이 맞지 않아. 예: name@gmail.com" : "저장하지 못했어. 잠시 뒤 다시 눌러 줘.");
        return;
      }
      trackEmailEntered();
      setSaved({ email: data.email ?? "", state: data.state });
      setEditing(false);
    } catch {
      setErr("저장하지 못했어. 잠시 뒤 다시 눌러 줘.");
    } finally {
      setBusy(false);
    }
  }

  if (known && !editing) {
    const line =
      known.state === "sent"
        ? `${known.email}으로 PDF를 보냈어. 메일함을 확인해 줘.`
        : done || known.state === "sending"
          ? `${known.email}으로 PDF를 보내고 있어.`
          : `${known.email}으로 다 만들면 바로 PDF를 보낼게.`;
    return (
      <section className="border-b border-white/10 px-4 py-3 text-[13px]" data-testid="mail-box" data-state={known.state}>
        <p className="text-white/80">{line}</p>
        {known.state === "saved" && !done ? (
          <button type="button" onClick={() => setEditing(true)} className="mt-1 text-[12px] text-white/50 underline underline-offset-2">
            이메일 바꾸기
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <section className="border-b border-white/10 px-4 py-3" data-testid="mail-box" data-state="empty">
      <label className="block">
        <span className="text-[13px] font-medium">PDF로도 보내줄게</span>
        <span className="mt-0.5 block text-[12px] text-white/55">이메일을 적어 두면 {done ? "바로" : "다 만든 직후"} 리포트 PDF를 보내 줄게. 안 적어도 이 화면에서 볼 수 있어.</span>
        <div className="mt-2 flex gap-2">
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onBlur={() => input.trim() && setTouched(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
            placeholder="you@example.com"
            aria-invalid={Boolean(problem)}
            className={`min-w-0 flex-1 rounded-xl border bg-white/5 px-3 py-2.5 text-[14px] outline-none focus:border-white/35 ${problem ? "border-red-300/70" : "border-white/15"}`}
            data-testid="mail-input"
          />
          <button type="button" onClick={() => void submit()} disabled={busy} className="pressable shrink-0 rounded-xl bg-[#C9A35B] px-4 text-[14px] font-semibold text-[#2B1E3F] disabled:opacity-60" data-testid="mail-submit">
            {busy ? "저장 중" : "보내줘"}
          </button>
        </div>
      </label>
      {problem || err ? (
        <p className="mt-1.5 text-[12px] text-red-300" role="alert" data-testid="mail-error">
          {problem ?? err}
        </p>
      ) : null}
    </section>
  );
}

/** 웹 [PDF로 받기]: 메일 첨부와 같은 A4 PDF. 서버가 만드는 데 몇 초 걸려 누른 뒤 잠깐 안내한다 */
export function PdfDownload({ href }: { href: string }) {
  const [making, setMaking] = useState(false);
  const inApp = useInAppGuide();
  return (
    <div className="my-3" data-testid="pdf-download">
      <a
        href={href}
        onClick={(e) => {
          // 앱 안 브라우저(인스타 등)는 바로 받지 못하고 "웹사이트에서 나갑니다" 창이 뜬다 → 크롬·사파리로 열기 안내
          if (inApp.kind) {
            e.preventDefault();
            inApp.ask({ what: "PDF", hereHref: href });
            return;
          }
          setMaking(true);
          setTimeout(() => setMaking(false), 15000);
        }}
        className="pressable block w-full rounded-xl border border-[#C9A35B]/60 py-3 text-center text-[14px] font-semibold text-[#E9D08A]"
      >
        리포트 PDF로 받기
      </a>
      {making ? <p className="mt-1.5 text-center text-[12px] text-white/55">PDF를 만드는 중이야. 10초쯤 걸려.</p> : null}
    </div>
  );
}
