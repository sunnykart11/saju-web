"use client";

import { useEffect, useRef, useState } from "react";
import { PROFILE_IMAGE } from "@/config/profile";
import { QUESTION_EXAMPLES } from "@/config/intake-lines";
import type { Concern } from "@/lib/birth";
import { checkQuestion } from "@/lib/chat/topics";
import { browserStore, chatUsedToday, markChatUsed } from "@/lib/chat/device";
import { chatConsentRequired } from "@/config/privacy-revision";
import { CHAT_CONSENT_ITEMS, CHAT_CONSENT_TITLE, CHAT_CRISIS, CHAT_CTA, CHAT_DEVICE_USED, CHAT_ERROR_MARK, CHAT_UNAVAILABLE, chatOffer, chatOffTopic, chatOpening, chatTeaser } from "@/lib/chat/lines";
import { splitChatOutput, teaserAreasFrom } from "@/lib/chat/prompt";
import { WordReveal } from "./WordReveal";

type Msg = { id: number; from: "ai" | "me"; text: string; streaming?: boolean };
type Phase = "ask1" | "wait1" | "ask2" | "wait2" | "done";

type Props = {
  name: string;
  concern: Concern;
  mainYear: number;
  /** /api/chat에 보낼 생년월일 등(미리보기 요청 본문과 같은 모양) */
  birth: Record<string, unknown>;
  accent: string;
  /** "응, 알려줘" 또는 건너뛰기: 첫 질문(없으면 빈 문자열)을 넘긴다 */
  onFinish: (firstQuestion: string) => void;
};

const MAX = 100;

/**
 * 결제 전 무료 대화(2턴, 메신저 모양). 아씨 말은 모두 한 어절씩 나타나고, 앞 말이 다 나온 뒤 다음 말이 나온다.
 * 1턴: 고정 첫 말 → 질문 → AI 답(스트리밍) → 고정 제안 + AI 예시 3개. 2턴: 질문 → AI 답 → 고정 궁금증 문장 + [응, 알려줘].
 * 고른 분야 밖 질문·위기 표현은 AI를 부르지 않고 고정 문장으로 답한다(턴으로 세지 않는다).
 */
export function FreeChat({ name, concern, mainYear, birth, accent, onFinish }: Props) {
  // 이 기기에서 오늘 이미 무료 대화를 했으면 바로 안내 + [응, 알려줘](개발 서버에서는 세지 않는다 — 화면 확인용)
  const [usedToday] = useState(() => process.env.NODE_ENV === "production" && chatUsedToday(browserStore()));
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ id: 1, from: "ai", text: usedToday ? CHAT_DEVICE_USED : chatOpening(name, concern) }]);
  /** 끝까지 다 나온 아씨 말(앞 아씨 말이 다 나와야 다음 말을 그린다) */
  const [doneIds, setDoneIds] = useState<Set<number>>(() => new Set());
  const [phase, setPhase] = useState<Phase>(usedToday ? "done" : "ask1");
  const [examples, setExamples] = useState<string[]>(QUESTION_EXAMPLES[concern]);
  const [input, setInput] = useState("");
  /** 결제 전 무료 상담 국외 이전 동의: 처리방침 2차 개정 시행 전에만 받는다(시행 뒤에는 안내 한 줄) */
  const [needConsent] = useState(() => chatConsentRequired(new Date()));
  const [consent, setConsent] = useState(false);
  const [consentNotice, setConsentNotice] = useState(false);
  const [first, setFirst] = useState<{ question: string; answer: string } | null>(null);
  const nextId = useRef(2);
  const bottomRef = useRef<HTMLDivElement>(null);

  const push = (m: Omit<Msg, "id">) => {
    const id = nextId.current++;
    setMsgs((ms) => [...ms, { ...m, id }]);
    return id;
  };
  const patchMsg = (id: number, p: Partial<Msg>) => setMsgs((ms) => ms.map((m) => (m.id === id ? { ...m, ...p } : m)));

  // 그릴 말: 아직 다 나오지 않은 아씨 말까지(그 뒤 말은 기다린다)
  const visible: Msg[] = [];
  for (const m of msgs) {
    visible.push(m);
    if (m.from === "ai" && !doneIds.has(m.id)) break;
  }
  const allShown = msgs.every((m) => m.from === "me" || doneIds.has(m.id));
  const canAsk = allShown && (phase === "ask1" || phase === "ask2");
  const markDone = (id: number) => setDoneIds((d) => (d.has(id) ? d : new Set(d).add(id)));

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, doneIds, canAsk]);

  async function send(raw: string) {
    const q = raw.trim().slice(0, MAX);
    if (!q || !canAsk) return;
    if (needConsent && !consent) {
      setConsentNotice(true);
      return;
    }
    const turn = phase === "ask1" ? 1 : 2;
    setInput("");
    push({ from: "me", text: q });
    const check = checkQuestion(concern, q);
    if (check !== "ok") {
      push({ from: "ai", text: check === "crisis" ? CHAT_CRISIS : chatOffTopic(concern) });
      return;
    }
    setPhase(turn === 1 ? "wait1" : "wait2");
    if (turn === 1) markChatUsed(browserStore());
    const aiId = push({ from: "ai", text: "", streaming: true });
    let acc = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turn, concern, question: q, birth, prev: turn === 2 ? first : undefined, consent: true }),
      });
      if ((res.headers.get("content-type") ?? "").includes("application/json")) {
        const d = (await res.json()) as { kind?: string; text?: string };
        patchMsg(aiId, { text: d.text ?? CHAT_UNAVAILABLE, streaming: false });
        if (d.kind === "off_topic" || d.kind === "crisis") setPhase(turn === 1 ? "ask1" : "ask2");
        else setPhase("done");
        return;
      }
      if (!res.ok || !res.body) throw new Error(String(res.status));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        patchMsg(aiId, { text: splitChatOutput(acc.replace(CHAT_ERROR_MARK, "")).answer });
      }
    } catch {
      acc += CHAT_ERROR_MARK;
    }
    const failed = acc.includes(CHAT_ERROR_MARK);
    const { answer, tail } = splitChatOutput(acc.replace(CHAT_ERROR_MARK, ""));
    if (!answer) {
      patchMsg(aiId, { text: CHAT_UNAVAILABLE, streaming: false });
      setPhase("done");
      return;
    }
    patchMsg(aiId, { text: answer, streaming: false });
    if (turn === 1) {
      setFirst({ question: q, answer });
      const ex = tail.map((l) => l.replace(/^[-•\d.)\s]+/, "").trim()).filter((l) => l && l.length <= 40).slice(0, 3);
      setExamples(ex.length === 3 ? ex : QUESTION_EXAMPLES[concern]);
      push({ from: "ai", text: chatOffer(name, concern) });
      setPhase(failed ? "done" : "ask2");
    } else {
      push({ from: "ai", text: chatTeaser(name, mainYear, teaserAreasFrom(tail, concern)) });
      setPhase("done");
    }
  }

  return (
    <div className="space-y-3" data-testid="free-chat">
      {visible.map((m) =>
        m.from === "ai" ? (
          <div key={m.id} className="flex items-start gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- 정적 얼굴 이미지 */}
            <img src={PROFILE_IMAGE} alt="" width={32} height={32} className="mt-0.5 h-8 w-8 shrink-0 rounded-full object-cover" />
            <div className="max-w-[82%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[14.5px] leading-relaxed" style={{ background: "rgba(247,239,220,0.96)", color: "#2B1E3F" }}>
              {m.text ? (
                <WordReveal text={m.text} msPerWord={90} hold={Boolean(m.streaming)} onDone={() => markDone(m.id)} />
              ) : (
                <span className="inline-flex gap-1 py-1" aria-label="아씨가 사주를 보는 중">
                  {[0, 1, 2].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 rounded-full bg-[#2B1E3F]/50" style={{ animation: `dot-pulse 1.2s ${d * 0.2}s infinite` }} />
                  ))}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div key={m.id} className="flex justify-end">
            <p className="max-w-[78%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-[14.5px] leading-relaxed text-[#2B1E3F]" style={{ background: accent }}>
              {m.text}
            </p>
          </div>
        ),
      )}

      {canAsk ? (
        <div className="space-y-2 pt-1">
          {phase === "ask1" && needConsent ? (
            <div className={`rounded-xl border px-3 py-2.5 text-[12px] leading-relaxed text-white/75 ${consentNotice && !consent ? "border-red-300/70" : "border-white/15"}`} data-testid="chat-consent">
              <label className="flex items-start gap-2 font-medium text-white/90">
                <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => { setConsent(e.target.checked); setConsentNotice(false); }} />
                <span>{CHAT_CONSENT_TITLE}</span>
              </label>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-6 marker:text-white/35">
                {CHAT_CONSENT_ITEMS.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              {consentNotice && !consent ? <p className="mt-1.5 text-red-300" role="alert">질문을 보내려면 위 동의에 체크해 줘.</p> : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {examples.map((q) => (
              <button key={q} type="button" onClick={() => void send(q)} className="rounded-full border border-white/25 px-3 py-1.5 text-left text-[13px] text-white/85">
                {q}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, MAX))}
              maxLength={MAX}
              rows={2}
              placeholder="직접 물어봐도 돼 (100자)"
              aria-label="아씨에게 묻기"
              className="min-h-[52px] flex-1 resize-none rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-[14.5px] text-white outline-none focus:border-[var(--accent)]"
            />
            <button type="button" onClick={() => void send(input)} disabled={!input.trim()} className="pressable h-[52px] shrink-0 rounded-xl px-4 text-[14px] font-semibold text-[#2B1E3F] disabled:opacity-40" style={{ background: accent }}>
              보내기
            </button>
          </div>
          <p className="flex justify-between gap-2 text-[11px] text-white/40">
            <span data-testid="chat-transfer-note">
              질문은 답변 작성을 위해 Anthropic(미국)으로 보내져요(이름·이메일 제외).{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                자세히
              </a>
            </span>
            <span className="shrink-0">
              {input.length}/{MAX}
            </span>
          </p>
        </div>
      ) : null}

      {phase === "done" && allShown ? (
        <button type="button" onClick={() => onFinish(first?.question ?? "")} className="pressable mt-2 w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F]" style={{ background: accent }} data-testid="chat-cta">
          {CHAT_CTA}
        </button>
      ) : null}
      {phase !== "done" ? (
        <button type="button" onClick={() => onFinish(first?.question ?? "")} className="block w-full pt-1 text-center text-[12px] text-white/45 underline underline-offset-2">
          건너뛰고 내 사주 보기
        </button>
      ) : null}
      <div ref={bottomRef} />
    </div>
  );
}
