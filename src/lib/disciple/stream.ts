/** 제자의 답을 흘려보내는 응답(글 그대로, 한 줄이 말풍선 하나) */
import { after, NextResponse } from "next/server";

export type Push = (text: string) => void;

/** 손님이 화면을 닫아도 하던 일을 끝까지 하게 한다. 테스트처럼 요청 밖에서 부르면 할 일이 없다 */
function keepAlive(work: Promise<unknown>): void {
  try {
    after(work);
  } catch {
    // 요청 밖
  }
}

/** work가 push로 넘긴 글을 보낸다. 손님이 나가거나 work가 close를 부르면 보내기만 끝내고, 하던 일은 마저 한다 */
export function streamText(work: (push: Push, close: () => void) => Promise<unknown>, headers: Record<string, string> = {}): NextResponse {
  const enc = new TextEncoder();
  let going: Promise<unknown> = Promise.resolve();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const attempt = (send: () => void) => {
        if (!open) return;
        try {
          send();
        } catch {
          open = false;
        }
      };
      const close = () => {
        attempt(() => controller.close());
        open = false;
      };
      going = work((text) => attempt(() => controller.enqueue(enc.encode(text))), close).finally(close);
    },
  });
  keepAlive(going);
  return new NextResponse(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers } });
}
