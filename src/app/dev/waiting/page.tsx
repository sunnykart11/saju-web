import Link from "next/link";
import { WaitingPanel } from "@/components/WaitingPanel";
import { WaitingMessageCard } from "@/components/WaitingMessageCard";
import { WAITING_LINE_MS, WAITING_LINES } from "@/config/waiting-lines";
import { computeChart } from "@/lib/saju/compute";
import { reportNow } from "@/lib/now";
import { buildWaitingMessage } from "@/lib/saju/waiting-message";

/**
 * 개발 전용: 주문·AI 호출 없이 결제 후 리포트 대기 화면(영상 + 말풍선 + 진행 표시 + 혜안아씨 문구)을 띄워 둔다. 프로덕션에서는 dev 레이아웃이 404.
 * ?ms=말풍선 간격(1000~20000) · ?step=끝난 단계(0~4) · ?wms=문구 어절 간격(100~2000)
 * ?q=none(질문 없음 → 고민 분야) · ?ss=도화,귀문관살(원국 신살을 이걸로 바꿔 보기, none=신살 없음 → 오행 한 줄) · ?r=다시 보기
 */
type Q = string | string[] | undefined;
type Props = { searchParams: Promise<{ ms?: Q; step?: Q; wms?: Q; q?: Q; ss?: Q; r?: Q }> };

/** /api/dev/start와 같은 테스트 생일 */
const SAMPLE = { name: "테스트", gender: "M" as const, calendar: "solar" as const, year: 1990, month: 5, day: 15, hour: 10, minute: 30, concern: "방향", question: "올해 이직해도 될까?", maritalStatus: "single" as const };

const PRESETS: { label: string; patch: Record<string, string> }[] = [
  { label: "테스트 생일 그대로", patch: { q: "", ss: "" } },
  { label: "도화·귀문관살", patch: { q: "", ss: "도화,귀문관살" } },
  { label: "신살 3개", patch: { q: "", ss: "도화,역마,천을귀인" } },
  { label: "신살 없음(오행)", patch: { q: "", ss: "none" } },
  { label: "질문 없음", patch: { q: "none", ss: "" } },
];

function first(v: Q): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function clampInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(raw));
  return raw && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export default async function DevWaitingPage({ searchParams }: Props) {
  const sp = await searchParams;
  const lineMs = clampInt(first(sp.ms), 1000, 20000, WAITING_LINE_MS);
  const step = clampInt(first(sp.step), 0, 4, 1);
  const wordMs = clampInt(first(sp.wms), 100, 2000, 600);
  const q = first(sp.q) ?? "";
  const ss = first(sp.ss) ?? "";
  const r = first(sp.r) ?? "0";
  const chart = computeChart({ ...SAMPLE, question: q === "none" ? null : SAMPLE.question, asOf: reportNow().toISOString() });
  const sinsal = ss === "none" ? [] : ss ? ss.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  const message = buildWaitingMessage(chart, sinsal);
  const current: Record<string, string> = { ms: String(lineMs), step: String(step), wms: String(wordMs), q, ss };
  const query = (patch: Record<string, string>) => {
    const p = { ...current, ...patch };
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== ""));
    return `/dev/waiting?${qs.toString()}`;
  };
  const chip = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-[#C9A35B] text-[#C9A35B]" : "border-white/20"}`;

  return (
    <div className="min-h-dvh bg-[#0F0A18]">
      {/* 고객 화면과 같은 폭·헤더 */}
      <div className="mx-auto flex w-full max-w-[375px] flex-col bg-[#1A1228] pb-6 text-[#F5F0E8]">
        <header className="border-b border-white/10 px-4 py-3">
          <p className="text-xs tracking-wide text-[#C9A35B]">혜안아씨 리포트</p>
          <p className="mt-1 text-sm font-medium">아씨가 네 리포트를 쓰는 중이야</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-[#C9A35B]" style={{ width: `${(step / 4) * 100}%` }} />
          </div>
        </header>
        <WaitingPanel key={lineMs} completedJobs={step} totalJobs={4} lineMs={lineMs} />
        <WaitingMessageCard key={`${r}-${wordMs}-${message.join("|")}`} sentences={message} msPerWord={wordMs} />
      </div>

      {/* 아래는 개발용 조절판(고객 화면에는 없다) */}
      <div className="mx-auto mt-4 w-full max-w-[375px] space-y-3 px-4 pb-10 text-[13px] text-white/80">
        <p className="text-xs text-[#C9A35B]">개발 전용 미리보기 · 주문·AI 호출 없음 · 테스트 생일 1990-05-15 10:30 남</p>
        <p className="text-white/60">혜안아씨 문구</p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Link key={p.label} href={query(p.patch)} className={chip(q === p.patch.q && ss === p.patch.ss)}>
              {p.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {[350, 600, 800].map((ms) => (
            <Link key={ms} href={query({ wms: String(ms) })} className={chip(wordMs === ms)}>
              어절 {ms / 1000}초{ms === 600 ? "(실제)" : ""}
            </Link>
          ))}
          <Link href={query({ r: String(Number(r) + 1) })} className={chip(false)}>
            처음부터 다시
          </Link>
        </div>
        <p className="text-white/60">말풍선</p>
        <div className="flex flex-wrap gap-2">
          {[1000, 2000, WAITING_LINE_MS].map((ms) => (
            <Link key={ms} href={query({ ms: String(ms) })} className={chip(lineMs === ms)}>
              {ms / 1000}초마다{ms === WAITING_LINE_MS ? "(실제)" : ""}
            </Link>
          ))}
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-white/60">
          {WAITING_LINES.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
