/**
 * 개발 환경 전용: 리포트 전체 생성이 끝나면(발송 처리 직후) 감사와 --proofread를 자동으로 돌려
 * docs/audit/<주문 앞 8자>.md 에 저장한다. 운영(NODE_ENV=production)과 MOCK_AI에서는 돌지 않는다.
 * 로그에는 주문 앞 8자만 남기고, 결과 파일은 이름·생년월일·질문을 마스킹한다(scripts/audit.ts).
 * DEV_AUTO_AUDIT=0 이면 끈다.
 */
import { spawn } from "node:child_process";

export function shouldAutoAudit(env: Record<string, string | undefined> = process.env): boolean {
  // next dev(NODE_ENV=development)에서만. 테스트·운영·빌드에서는 돌지 않는다
  if (env.NODE_ENV !== "development") return false;
  if (env.NODE_TEST_CONTEXT) return false;
  if (env.MOCK_AI === "1" || env.MOCK_AI === "true") return false;
  return env.DEV_AUTO_AUDIT !== "0";
}

export function maybeSpawnDevAudit(orderId: string): boolean {
  if (!shouldAutoAudit()) return false;
  try {
    const short = orderId.slice(0, 8);
    const child = spawn("npx", ["tsx", "scripts/audit.ts", short, "--proofread"], {
      cwd: process.cwd(),
      detached: true,
      stdio: "ignore",
      shell: process.platform === "win32",
      env: process.env,
    });
    child.unref();
    console.log("dev audit started", short);
    return true;
  } catch {
    console.warn("dev audit failed to start");
    return false;
  }
}
