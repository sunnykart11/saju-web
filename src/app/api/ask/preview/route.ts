import { refuse } from "@/lib/member/api";

/** 2027-01-02 전에 열어 둔 화면이 부르던 가입 전 미리 듣기. 가입부터 권하게 답한다(새 화면은 /api/ask/guest를 쓴다) */
export function POST() {
  return refuse("join", 403);
}
