"use client";

import { trackMemberJoin } from "@/lib/analytics-events";
import { trackMetaRegistration } from "@/lib/metaPixel";

export type LoginResult = "new" | "ok" | "cancel" | "fail" | "again";
const RESULTS: readonly string[] = ["new", "ok", "cancel", "fail", "again"];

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

/** 손님에게 보여 줄 말(가입·로그인에 성공했으면 없음) */
export const LOGIN_RESULT_TEXT: Record<LoginResult, string | null> = {
  new: null,
  ok: null,
  cancel: "카카오 가입을 멈췄어. 다시 하고 싶으면 아래를 눌러 줘.",
  fail: "카카오로 가입하지 못했어. 다시 해 보고, 또 안 되면 이메일로 해 줘.",
  again: "카카오톡에서 다른 창으로 돌아왔어. 여기서 한 번만 더 누르면 바로 이어져.",
};
