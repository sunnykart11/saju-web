import { NextResponse } from "next/server";
import { runWatchdog } from "@/lib/jobs/watchdog";
import { runHeldChecks } from "@/lib/jobs/release-gate";

export const maxDuration = 60;

function authorize(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${secret}`;
}

async function handler(request: Request) {
  if (!authorize(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await runWatchdog();
  const held = await runHeldChecks();
  console.log("watchdog done", result, "held", held);
  return NextResponse.json({ ...result, held });
}

export const GET = handler;
export const POST = handler;
