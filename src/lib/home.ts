/**
 * 첫 화면(/)에 무엇을 보여 줄지(2026-12-31).
 *  - shop: 새 첫 화면(제자 셋 + 혜안아씨 전체 사주). 제자 상담소를 열었을 때(DISCIPLE_CHAT=1)만
 *  - reading: 혜안아씨 전체 사주의 지금 화면(= /lifetime)
 * 지금 돌고 있는 광고는 혜안아씨 이야기라 광고 표시(utm_*)가 붙은 주소로 오면 지금 화면을 그대로 본다.
 * 인스타그램 프로필 링크에 붙는 표시(link_in_bio)는 광고가 아니다. 초대 링크(?invite=)는 리포트를 받는 길이다.
 * 새 광고는 /ask를 쓴다(표시가 붙어도 늘 새 첫 화면).
 */
import type { DiscipleMode } from "@/config/disciples";

export type HomeKind = "shop" | "reading";
export type HomeQuery = Record<string, string | string[] | undefined>;

export function homeKind(mode: DiscipleMode, query: HomeQuery): HomeKind {
  if (mode !== "open" || query.invite !== undefined) return "reading";
  const fromAd = Object.keys(query).some((k) => k.startsWith("utm_")) && query.utm_content !== "link_in_bio";
  return fromAd ? "reading" : "shop";
}
