"use client";

import { useEffect, useRef, useState } from "react";
import { PROFILE_IMAGE } from "@/config/profile";
import { QUESTION_EXAMPLES } from "@/config/intake-lines";
import type { Product } from "@/config/products";
import { displayPrice, priceInfo, type PriceInfo } from "@/config/pricing";
import type { BirthFormValues, Concern } from "@/lib/birth";
import { checkQuestion } from "@/lib/chat/topics";
import { browserStore, chatUsedToday, markChatUsed } from "@/lib/chat/device";
import { trackChatStep } from "@/lib/analytics-events";
import { trackMetaAddToCartOnce } from "@/lib/metaPixel";
import { CHAT_ANSWER_CTA, CHAT_CRISIS, CHAT_CTA, CHAT_DEVICE_USED, CHAT_ERROR_MARK, CHAT_HOLD, CHAT_UNAVAILABLE, chatOffTopic, chatOpening } from "@/lib/chat/lines";
import { cleanExamples, splitChatOutput } from "@/lib/chat/prompt";
import { loadChatSnapshot, saveChatSnapshot, type ChatPhase } from "@/lib/chat/snapshot";
import { WordReveal } from "./WordReveal";

type Msg = { id: number; from: "ai" | "me"; text: string; streaming?: boolean };
/** hold: 두 번째 질문을 받아 둔 상태(답은 결제 후) — '아씨의 답변 보기' 버튼이 뜬다 */
type Phase = "ask1" | "wait1" | "ask2" | "hold" | "done";

type Props = {
  name: string;
  concern: Concern;
  /** 가격 버튼·Meta 장바구니 담기에 쓴다 */
  product: Product;
  productTitle: string;
  /** /api/chat에 보낼 생년월일 등(미리보기 요청 본문과 같은 모양) */
  birth: Record<string, unknown>;
  accent: string;
  /** 대화를 이 기기에 저장·복원할 때 쓰는 입력값(같은 사람·같은 고민인지) */
  values: BirthFormValues;
  /** 버튼 또는 건너뛰기: 리포트가 답할 질문(두 번째 질문 → 없으면 첫 질문 → 없으면 빈 문자열)을 넘긴다 */
  onFinish: (question: string) => void;
};

const MAX = 100;
const won = (n: number) => n.toLocaleString("ko-KR");

/** '아씨의 답변 보기' 버튼(두 번째 질문 뒤). 특가 중엔 정가 취소선 + 특가 금액(흰색, 폰 폭에 맞춰 축소·줄바꿈 없음), 아니면 금액 한 줄 */
export function ChatAnswerButton({ accent, price, onClick }: { accent: string; price: PriceInfo; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="pressable mt-2 w-full rounded-xl py-3 text-[15px] font-semibold text-[#2B1E3F]" style={{ background: accent }} data-testid="chat-answer-cta">
      <span className="flex flex-col items-center leading-tight">
        <span>{CHAT_ANSWER_CTA}</span>
        {price.listPrice != null ? (
          <span className="mt-1 flex flex-nowrap items-center gap-[clamp(4px,1.4vw,8px)] whitespace-nowrap">
            <s className="shrink-0 text-[clamp(11px,3.4vw,13.5px)] font-medium text-[#2B1E3F]/60">{won(price.listPrice)}원</s>
            <span className="shrink-0 text-[clamp(15px,4.8vw,20px)] font-bold text-white" style={{ textShadow: "0 1px 2px rgba(43,30,63,.45)" }}>
              {won(price.amount)}원
            </span>
          </span>
        ) : (
          <span className="mt-0.5 text-[13px] font-semibold">{won(price.amount)}원</span>
        )}
      </span>
    </button>
  );
}

/**
 * 결제 전 무료 대화(1턴, 메신저 모양, 2026-12-25). 아씨 말은 모두 한 어절씩 나타나고, 앞 말이 다 나온 뒤 다음 말이 나온다.
 * 흐름: 고정 첫 말 → 질문 → AI 답(스트리밍, 끝은 되묻는 한 문장) → 손님이 두 번째 질문을 쓰면 AI를 부르지 않고
 * 고정 한마디 + '아씨의 답변 보기'(가격) 버튼 → 결제 직전 화면(두 번째 질문이 리포트의 결론·답변 장이 된다).
 * 고른 분야 밖 질문·위기 표현은 AI를 부르지 않고 고정 문장으로 답한다(턴으로 세지 않는다).
 */
export function FreeChat({ name, concern, product, productTitle, birth, accent, values, onFinish }: Props) {
  // 이 사람·이 고민으로 이 기기에서 나눈 대화가 있으면 그대로 다시 보여 준다(AI를 다시 부르지 않는다, 뒤로 가기·다시 접속)
  const [saved] = useState(() => loadChatSnapshot(browserStore(), values));
  // 저장된 대화가 없고 이 기기에서 오늘 이미 무료 대화를 했으면 바로 안내 + [응, 알려줘](개발 서버에서는 세지 않는다 — 화면 확인용)
  const [usedToday] = useState(() => !saved && process.env.NODE_ENV === "production" && chatUsedToday(browserStore()));
  const [msgs, setMsgs] = useState<Msg[]>(() => saved?.msgs ?? [{ id: 1, from: "ai", text: usedToday ? CHAT_DEVICE_USED : chatOpening(name, concern) }]);
  /** 끝까지 다 나온 아씨 말(앞 아씨 말이 다 나와야 다음 말을 그린다). 저장된 말은 처음부터 다 나온 것으로 */
  const [doneIds, setDoneIds] = useState<Set<number>>(() => new Set(saved ? saved.msgs.map((m) => m.id) : []));
  /** 저장본에서 가져온 말(애니메이션 없이 바로 보인다) */
  const [restoredIds] = useState<Set<number>>(() => new Set(saved ? saved.msgs.map((m) => m.id) : []));
  const [phase, setPhase] = useState<Phase>(saved?.phase ?? (usedToday ? "done" : "ask1"));
  const [examples, setExamples] = useState<string[]>(saved?.examples ?? QUESTION_EXAMPLES[concern]);
  const [input, setInput] = useState("");
  const [first, setFirst] = useState<{ question: string; answer: string } | null>(saved?.first ?? null);
  /** 두 번째 질문(답은 결제 후 리포트에서) */
  const [question2, setQuestion2] = useState<string>(saved?.question2 ?? "");
  const nextId = useRef(saved ? Math.max(...saved.msgs.map((m) => m.id)) + 1 : 2);
  const bottomRef = useRef<HTMLDivElement>(null);
  // 가격(화면을 그리는 시각 기준 — 특가가 끝나면 다음 화면부터 정가). 실제 주문 금액은 어차피 서버가 정한다
  const price = displayPrice(priceInfo(product.id) ?? { amount: product.price, listPrice: null, promoLabel: null, promoEndsAt: null, discountPercent: null });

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

  // 대화가 한 번이라도 오가면, 답을 기다리는 중이 아닐 때마다 이 기기에 저장한다(뒤로 가기·다시 접속 때 그대로 복원)
  useEffect(() => {
    if (usedToday || msgs.length < 2 || msgs.some((m) => m.streaming) || phase === "wait1") return;
    saveChatSnapshot(browserStore(), values, {
      msgs: msgs.map(({ id, from, text }) => ({ id, from, text })),
      phase: phase as ChatPhase,
      examples,
      first,
      question2: question2 || null,
    });
  }, [msgs, phase, examples, first, question2, usedToday, values]);

  /** 대화를 떠나 결제 직전 화면으로(두 버튼 공용): 세션당 1회 chat_cta + Meta 장바구니 담기 */
  const leaveToPrepay = (question: string) => {
    trackChatStep("chat_cta");
    trackMetaAddToCartOnce(productTitle, price.amount);
    onFinish(question);
  };

  async function send(raw: string) {
    const q = raw.trim().slice(0, MAX);
    if (!q || !canAsk) return;
    setInput("");
    push({ from: "me", text: q });
    if (phase === "ask2") {
      // 두 번째 질문: AI를 부르지 않는다(위기 표현만 거른다. 분야 밖이어도 리포트는 전 분야를 다루니 받는다)
      if (checkQuestion(concern, q) === "crisis") {
        push({ from: "ai", text: CHAT_CRISIS });
        return;
      }
      setQuestion2(q);
      push({ from: "ai", text: CHAT_HOLD });
      // 두 번째 질문을 적어 보냄(2026-12-25부터 이 뜻 — 답변은 결제 후)
      trackChatStep("chat_turn2");
      setPhase("hold");
      return;
    }
    const check = checkQuestion(concern, q);
    if (check !== "ok") {
      push({ from: "ai", text: check === "crisis" ? CHAT_CRISIS : chatOffTopic(concern) });
      return;
    }
    setPhase("wait1");
    markChatUsed(browserStore());
    const aiId = push({ from: "ai", text: "", streaming: true });
    let acc = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turn: 1, concern, question: q, birth }),
      });
      if ((res.headers.get("content-type") ?? "").includes("application/json")) {
        const d = (await res.json()) as { kind?: string; text?: string };
        patchMsg(aiId, { text: d.text ?? CHAT_UNAVAILABLE, streaming: false });
        if (d.kind === "off_topic" || d.kind === "crisis") setPhase("ask1");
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
    // 대화 단계 집계(AI 답을 실제로 받았을 때만, 질문 내용은 보내지 않는다)
    trackChatStep("chat_turn1");
    setFirst({ question: q, answer });
    const ex = cleanExamples(tail);
    setExamples(ex.length === 3 ? ex : QUESTION_EXAMPLES[concern]);
    // 답 끝의 되묻는 문장이 두 번째 질문을 부른다(별도 고정 제안 없음). 실패했으면 더 묻지 않고 끝낸다
    setPhase(failed ? "done" : "ask2");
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
                <WordReveal text={m.text} msPerWord={90} hold={Boolean(m.streaming)} instant={restoredIds.has(m.id)} reserve={false} onDone={() => markDone(m.id)} />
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
          <p className="text-right text-[11px] text-white/40">
            {input.length}/{MAX}
          </p>
        </div>
      ) : null}

      {/* 두 번째 질문을 받아 둠: 답 대신 '아씨의 답변 보기'(가격) → 결제 직전 화면 */}
      {phase === "hold" && allShown ? <ChatAnswerButton accent={accent} price={price} onClick={() => leaveToPrepay(question2)} /> : null}

      {phase === "done" && allShown ? (
        <button type="button" onClick={() => leaveToPrepay(first?.question ?? "")} className="pressable mt-2 w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F]" style={{ background: accent }} data-testid="chat-cta">
          {CHAT_CTA}
        </button>
      ) : null}
      {phase !== "done" && phase !== "hold" ? (
        <button
          type="button"
          onClick={() => {
            // 첫 답을 받기 전에 건너뛰면 '대화 없이 건너뜀'
            if (!first) trackChatStep("chat_skip");
            onFinish(first?.question ?? "");
          }}
          className="block w-full pt-1 text-center text-[12px] text-white/45 underline underline-offset-2"
        >
          건너뛰고 내 사주 보기
        </button>
      ) : null}
      <div ref={bottomRef} />
    </div>
  );
}
