import { after } from "next/server";
import { isDiscipleId } from "@/config/disciples";
import { isCrisis } from "@/lib/chat/topics";
import { startAsk } from "@/lib/disciple/ask";
import { ASK_CRISIS } from "@/lib/disciple/lines";
import { isBlank } from "@/lib/disciple/question";
import { recentTalk } from "@/lib/disciple/talk";
import { json, readPost, refuse } from "@/lib/member/api";
import { parseMemberBirth } from "@/lib/member/members";
import { readMember } from "@/lib/member/session";

/** AI를 두 번까지 부르고(한 번에 50초) 저장까지 마칠 시간 */
export const maxDuration = 120;

/** 손님이 화면을 닫아도 답을 끝까지 받아 저장하게 한다. 테스트처럼 요청 밖에서 부르면 할 일이 없다 */
function keepAlive(work: Promise<unknown>): void {
  try {
    after(work);
  } catch {
    // 요청 밖
  }
}

/**
 * 제자에게 묻기(복주머니 1개). 답은 글 그대로 흘려보내고(text/plain, 한 줄이 말풍선 하나), 남은 복주머니 수는 X-Pouch-Left로 알린다.
 * 답이 없는 경우는 JSON: {ok:false, reason} · 상담 전화를 안내할 때는 {ok:true, kind:"crisis", text}(가입·복주머니를 따지지 않는다).
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const { who } = r.body;
  const question = typeof r.body.question === "string" ? r.body.question.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  if (!isDiscipleId(who) || !question) return refuse("invalid", 400);
  if (isCrisis(question)) return json({ ok: true, kind: "crisis", text: ASK_CRISIS });
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const typed = r.body.birth ? parseMemberBirth(r.body.birth) : null;
  if (typed && !typed.ok) return refuse(typed.reason === "age" ? "age" : "birth", 400);
  if (isBlank(question, false) && (isBlank(question, true) || !(await recentTalk(member.userId, who, 1)).length)) return refuse("blank", 400);

  const start = await startAsk({ userId: member.userId, who, question, birth: typed?.birth });
  if (!start.ok) return refuse(start.reason, { busy: 409, login: 401, birth: 400, pouch: 402 }[start.reason]);
  const enc = new TextEncoder();
  let work: Promise<unknown> = Promise.resolve();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      // 손님이 나가면 보내기만 멈춘다
      const attempt = (send: () => void) => {
        if (!open) return;
        try {
          send();
        } catch {
          open = false;
        }
      };
      work = start
        .answer((text) => attempt(() => controller.enqueue(enc.encode(text))))
        .catch((e) => console.error("ask not settled", who, e instanceof Error ? e.message.slice(0, 60) : "unknown"))
        .finally(() => attempt(() => controller.close()));
    },
  });
  keepAlive(work);
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Pouch-Left": String(start.left) } });
}
