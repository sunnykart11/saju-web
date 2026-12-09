import Link from "next/link";
import { WaitingPanel } from "@/components/WaitingPanel";
import { ELEMENT_ORDER, WAITING_LINE_MS, waitingLines, type ElementKey } from "@/config/waiting-lines";

/**
 * 개발 전용: 주문·AI 호출 없이 결제 후 리포트 대기 화면(영상 + 말풍선 + 진행 표시)을 띄워 둔다. 프로덕션에서는 dev 레이아웃이 404.
 * ?el=목,화,토,금,수 개수(예: 2,0,1,2,3) · ?el=none(명식 없음, 4~11번만) · ?ms=문구 간격(1000~20000) · ?step=끝난 단계(0~4)
 */
type Props = { searchParams: Promise<{ el?: string | string[]; ms?: string | string[]; step?: string | string[] }> };

const SAMPLE: Record<ElementKey, number> = { wood: 2, fire: 0, earth: 1, metal: 2, water: 3 };

const PRESETS: { label: string; el: string }[] = [
  { label: "물 강·불 약(기본)", el: "2,0,1,2,3" },
  { label: "나무 강·쇠 약", el: "4,1,2,0,1" },
  { label: "불 강·물 약", el: "1,4,2,1,0" },
  { label: "동률(전부 2)", el: "2,2,2,2,2" },
  { label: "명식 없음", el: "none" },
];

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function parseElements(raw: string | undefined): Record<ElementKey, number> | null {
  if (raw === "none") return null;
  if (!raw) return SAMPLE;
  const nums = raw.split(",").map((s) => Number(s.trim()));
  if (nums.length !== ELEMENT_ORDER.length || nums.some((n) => !Number.isFinite(n) || n < 0)) return SAMPLE;
  return Object.fromEntries(ELEMENT_ORDER.map((k, i) => [k, nums[i]])) as Record<ElementKey, number>;
}

function clampInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(raw));
  return raw && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export default async function DevWaitingPage({ searchParams }: Props) {
  const sp = await searchParams;
  const elRaw = first(sp.el);
  const elementCount = parseElements(elRaw);
  const lineMs = clampInt(first(sp.ms), 1000, 20000, WAITING_LINE_MS);
  const step = clampInt(first(sp.step), 0, 4, 1);
  const lines = waitingLines(elementCount);
  const query = (patch: Record<string, string>) => {
    const q = new URLSearchParams({ ...(elRaw ? { el: elRaw } : {}), ms: String(lineMs), step: String(step), ...patch });
    return `/dev/waiting?${q.toString()}`;
  };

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
        <WaitingPanel key={`${elRaw ?? ""}-${lineMs}`} elementCount={elementCount} completedJobs={step} totalJobs={4} lineMs={lineMs} />
      </div>

      {/* 아래는 개발용 조절판(고객 화면에는 없다) */}
      <div className="mx-auto mt-4 w-full max-w-[375px] space-y-3 px-4 pb-10 text-[13px] text-white/80">
        <p className="text-xs text-[#C9A35B]">개발 전용 미리보기 · 주문·AI 호출 없음</p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Link key={p.el} href={query({ el: p.el })} className={`rounded-full border px-3 py-1 ${(elRaw ?? "2,0,1,2,3") === p.el ? "border-[#C9A35B] text-[#C9A35B]" : "border-white/20"}`}>
              {p.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {[2000, 4000, WAITING_LINE_MS].map((ms) => (
            <Link key={ms} href={query({ ms: String(ms) })} className={`rounded-full border px-3 py-1 ${lineMs === ms ? "border-[#C9A35B] text-[#C9A35B]" : "border-white/20"}`}>
              {ms / 1000}초마다{ms === WAITING_LINE_MS ? "(실제)" : ""}
            </Link>
          ))}
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-white/60">
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
