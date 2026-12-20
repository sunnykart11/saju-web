import { NextResponse } from "next/server";
import { CONCERNS, type Concern } from "@/lib/birth";
import { parseBirthInput } from "@/lib/birth-input";
import { resolveAsOf } from "@/lib/dev-asof";
import { computeChart } from "@/lib/saju/compute";
import { buildDataTable } from "@/lib/report-v2/data-table";
import { CHAT_SYSTEM, chatContext, turnInstruction } from "@/lib/chat/prompt";
import { checkQuestion } from "@/lib/chat/topics";
import { CHAT_CRISIS, CHAT_ERROR_MARK, CHAT_LIMIT, CHAT_UNAVAILABLE, chatOffTopic } from "@/lib/chat/lines";
import { streamChat } from "@/lib/chat/client";
import { addSpend, budgetLeft, chatEnabled, takeChatCall } from "@/lib/chat/limits";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";
import { isMockAi } from "@/lib/report-v2/mock";
import { chatConsentRequired } from "@/config/privacy-revision";

export const maxDuration = 60;

const fixed = (kind: string, text: string) => NextResponse.json({ kind, text }, { headers: { "Cache-Control": "no-store" } });

/**
 * 결제 전 무료 대화(2턴). 고정 문장으로 끝나는 경우(끔·한도·위기·다른 분야)는 JSON {kind,text}, AI 답은 글 그대로 스트리밍(text/plain).
 * 서버는 대화를 저장하지 않는다(두 번째 턴은 화면이 앞선 문답을 함께 보낸다). 로그에는 턴·시간·비용만.
 */
export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!(await allowPerMinute("chat", ip, 6))) return fixed("limit", CHAT_LIMIT);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const turn = body.turn === 2 ? 2 : body.turn === 1 ? 1 : null;
  const concern = CONCERNS.includes(body.concern as Concern) ? (body.concern as Concern) : null;
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 100) : "";
  const input = parseBirthInput(body.birth, resolveAsOf);
  const prevRaw = body.prev as { question?: unknown; answer?: unknown } | undefined;
  const prev =
    turn === 2 && typeof prevRaw?.question === "string" && typeof prevRaw?.answer === "string"
      ? { question: prevRaw.question.slice(0, 100), answer: prevRaw.answer.slice(0, 1200) }
      : undefined;
  if (!turn || !concern || !question || !input || (turn === 2 && !prev)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  // 처리방침 2차 개정 시행 전에는 대화 화면의 별도 동의가 있어야 AI로 보낸다(시행 뒤에는 처리방침 공개로 처리위탁)
  if (chatConsentRequired(new Date()) && body.consent !== true) return NextResponse.json({ error: "consent_required" }, { status: 400 });

  const check = checkQuestion(concern, question);
  if (check === "crisis") return fixed("crisis", CHAT_CRISIS);
  if (check === "off_topic") return fixed("off_topic", chatOffTopic(concern));
  if (!chatEnabled() || !(await budgetLeft())) return fixed("off", CHAT_UNAVAILABLE);
  if (!(await takeChatCall(ip))) return fixed("limit", CHAT_LIMIT);

  const chart = computeChart({ ...input, concern, question: turn === 1 ? question : (prev?.question ?? question) });
  const context = chatContext(buildDataTable(chart, new Date()), concern, chart.yearRoles.main);
  const user = turnInstruction({ turn, concern, question, prev });
  const enc = new TextEncoder();
  // MOCK_AI=1(개발 기본): AI를 부르지 않고 같은 형식의 가짜 답을 흘린다
  if (isMockAi()) {
    const mock = turn === 1 ? "[MOCK] 첫 질문에 대한 아씨의 답이야. 결론부터 말하면 지금은 기다리는 때야.\n---\n[MOCK] 이어서 물어볼 질문 하나\n[MOCK] 이어서 물어볼 질문 둘\n[MOCK] 이어서 물어볼 질문 셋" : "[MOCK] 두 번째 질문에 대한 아씨의 답이야.\n---\n일, 돈";
    return new Response(mock, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let sent = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await streamChat({
            system: CHAT_SYSTEM,
            context,
            user,
            onText: (t) => {
              sent = true;
              controller.enqueue(enc.encode(t));
            },
          });
          await addSpend(r.usd).catch(() => undefined);
          console.log("chat ok", `turn=${turn}`, `${r.ms}ms`, `$${r.usd.toFixed(4)}`, r.stopReason ?? "");
          controller.close();
          return;
        } catch (e) {
          console.error("chat failed", `turn=${turn}`, `attempt=${attempt + 1}`, e instanceof Error ? e.message.slice(0, 60) : "unknown");
          // 글을 이미 보내기 시작했으면 다시 부르지 않는다(같은 말이 두 번 나가지 않게)
          if (sent) break;
        }
      }
      controller.enqueue(enc.encode(CHAT_ERROR_MARK));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
