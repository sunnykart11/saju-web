import { GET as meGET, type MeInfo } from "../../src/app/api/member/me/route.ts";
import { findOrCreateMember, type Member } from "../../src/lib/member/members.ts";
import { createSession, SESSION_COOKIE } from "../../src/lib/member/session.ts";

export const SITE = "https://www.hyeanassi.kr";

/** 응답이 심은 쿠키를 다음 요청에 싣는 작은 브라우저 */
export class Browser {
  jar = new Map<string, string>();
  constructor(readonly ip = "1.1.1.1") {}
  request(path: string, init: { method?: string; body?: unknown; origin?: string } = {}): Request {
    const headers: Record<string, string> = { "x-forwarded-for": this.ip };
    if (this.jar.size) headers.cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    if (init.origin) headers.origin = init.origin;
    if (init.body !== undefined) headers["content-type"] = "application/json";
    return new Request(`${SITE}${path}`, { method: init.method ?? (init.body !== undefined ? "POST" : "GET"), headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined });
  }
  take(res: Response): Response {
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(";");
      const i = pair.indexOf("=");
      const [name, value] = [pair.slice(0, i), pair.slice(i + 1)];
      if (!value || attrs.some((a) => /max-age=0/i.test(a))) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return res;
  }
  async me(query = ""): Promise<MeInfo> {
    return (await this.take(await meGET(this.request(`/api/member/me${query}`))).json()) as MeInfo;
  }
  /** 로그인 화면을 거치지 않고 바로 로그인한 상태로 만든다(가입 선물은 주지 않는다) */
  async login(number: string): Promise<Member> {
    const { member } = await findOrCreateMember("kakao", number, number);
    this.jar.set(SESSION_COOKIE, await createSession(member.userId));
    return member;
  }
}
