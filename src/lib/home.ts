/**
 * 첫 화면(/)에 무엇을 보여 줄지(2026-12-31).
 *  - shop: 새 첫 화면(제자 셋 + 혜안아씨 전체 사주). 제자 상담소를 열었을 때(DISCIPLE_CHAT=1)만
 *  - reading: 혜안아씨 전체 사주의 첫 화면(= /lifetime)
 * 연 뒤에는 광고(utm_*)로 온 손님도 새 첫 화면을 본다. 초대 링크(?invite=)만 리포트를 받는 길이라 reading이다.
 * 전체 사주로 바로 보내고 싶은 광고는 주소를 /lifetime으로 쓴다.
 */
import type { DiscipleMode } from "@/config/disciples";

export type HomeKind = "shop" | "reading";
export type HomeQuery = Record<string, string | string[] | undefined>;

export function homeKind(mode: DiscipleMode, query: HomeQuery): HomeKind {
  return mode === "open" && query.invite === undefined ? "shop" : "reading";
}
