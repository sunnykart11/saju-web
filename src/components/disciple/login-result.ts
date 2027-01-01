"use client";

import { trackMemberJoin } from "@/lib/analytics-events";
import { trackMetaRegistration } from "@/lib/metaPixel";

export type LoginResult = "new" | "ok" | "none" | "cancel" | "fail" | "again";
const RESULTS: readonly string[] = ["new", "ok", "none", "cancel", "fail", "again"];

/** 카카오에서 돌아온 결과(?login=)를 한 번 읽고 주소에서 지운다. 새로 가입했으면 가입 이벤트를 보낸다 */
export function takeLoginResult(): LoginResult | null {
  const v = new URLSearchParams(window.location.search).get("login");
  if (!v || !RESULTS.includes(v)) return null;
  window.history.replaceState(null, "", window.location.pathname);
  if (v === "new") {
    trackMemberJoin();
    void trackMetaRegistration();
  }
  return v as LoginResult;
}

/** 주소의 ?{name}=1을 한 번 읽고 지운다 */
function takeFlag(name: string): boolean {
  if (new URLSearchParams(window.location.search).get(name) !== "1") return false;
  window.history.replaceState(null, "", window.location.pathname);
  return true;
}
/** 복주머니 결제를 마치고 돌아왔는가(?paid=1). 개수는 서버가 알려 주는 잔액으로만 말한다 */
export const takePaid = (): boolean => takeFlag("paid");
/** 첫 화면의 혜안아씨 카드에서 사주를 등록하러 왔는가(?add=1) */
export const takeAdd = (): boolean => takeFlag("add");

/** 손님에게 보여 줄 말(가입·로그인에 성공했으면 없음) */
export const LOGIN_RESULT_TEXT: Record<LoginResult, string | null> = {
  new: null,
  ok: null,
  none: "이 카카오 계정으로 가입한 적이 없어. 지금은 새로 가입을 받지 않아.",
  cancel: "카카오 가입을 멈췄어. 다시 하고 싶으면 아래를 눌러 줘.",
  fail: "카카오로 가입하지 못했어. 다시 해 보고, 또 안 되면 이메일로 해 줘.",
  again: "카카오톡을 거치면서 창이 바뀌었어. 아래를 한 번만 더 누르면 바로 이어져.",
};

/** 결제를 마치고 로그인이 안 된 창(카드사 앱을 거쳐 다른 브라우저)으로 돌아온 손님에게. 결제가 안 된 줄 알고 또 사지 않게 한다 */
export const PAID_ELSEWHERE = { title: "결제는 끝났어", sub: "창이 바뀌어서 로그인이 풀렸을 뿐이야. 결제할 때 쓴 방법으로 들어오면 복주머니가 채워져 있어." };
