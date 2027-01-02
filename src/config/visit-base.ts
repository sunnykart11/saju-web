/**
 * 제자마다 대화창에 들어온 사람을 세기 전에 이미 다녀간 사람.
 * 2027-01-01 22시 11분에 Vercel 방문 통계(운영, 최근 7일 — 대화창은 2026-12-31 밤에 열렸다)에서 읽은 쪽별 방문자 수: /ask/hong 106, /ask/daon 34, /ask/baek 19.
 * 세기 시작할 때 대화 기록이 있던 회원 수(lib/online.ts roomBase)가 더 크면 그 수를 쓴다
 */
export const ROOM_BASE = { hong: 106, daon: 34, baek: 19 } as const;
