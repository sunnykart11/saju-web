import type { ChartFacts } from "../saju/compute";
import type { IljuProfile } from "../saju/ilju";
import { isMockAi, mockCoreInsight, mockSectionMarkdown } from "./mock";
import { postprocessSection } from "./postprocess";
import { buildCoreUserPrompt, buildSectionUserPrompt, SYSTEM_PROMPT } from "./prompts";
import type { SectionJob } from "./sections";
import { HAIKU_MODEL, SONNET_MODEL, type CoreInsight } from "./types";

const CALL_TIMEOUT_MS = 150_000;

async function anthropicText(args: {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
}): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY missing");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: args.model,
        max_tokens: args.maxTokens,
        system: [
          {
            type: "text",
            text: args.system,
            cache_control: { type: "ephemeral" },
          },
        ],
        messages: [{ role: "user", content: args.user }],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`anthropic ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      content?: { type: string; text?: string }[];
    };
    const text = data.content?.find((c) => c.type === "text")?.text;
    if (!text) throw new Error("anthropic empty content");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function parseCoreJson(raw: string): CoreInsight {
  const trimmed = raw.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const parsed = JSON.parse(trimmed) as CoreInsight;
  if (!parsed.oneLine || !Array.isArray(parsed.months)) {
    throw new Error("invalid CoreInsight");
  }
  return parsed;
}

export async function generateCore(args: {
  chart: ChartFacts;
  ilju: IljuProfile;
  previewText: string;
}): Promise<{ core: CoreInsight; durationMs: number }> {
  const started = Date.now();
  if (isMockAi()) {
    const core = await mockCoreInsight(args.chart);
    return { core, durationMs: Date.now() - started };
  }
  const user = buildCoreUserPrompt(args.chart, args.ilju, args.previewText);
  const raw = await anthropicText({
    model: HAIKU_MODEL,
    system: SYSTEM_PROMPT,
    user,
    maxTokens: 8000,
  });
  return { core: parseCoreJson(raw), durationMs: Date.now() - started };
}

export async function generateSection(args: {
  chart: ChartFacts;
  core: CoreInsight;
  ilju: IljuProfile;
  previewText: string;
  job: SectionJob;
}): Promise<{ markdown: string; durationMs: number }> {
  const started = Date.now();
  let markdown: string;
  if (isMockAi()) {
    markdown = await mockSectionMarkdown(args.chart, args.job);
  } else {
    const user = buildSectionUserPrompt(args);
    markdown = await anthropicText({
      model: SONNET_MODEL,
      system: SYSTEM_PROMPT,
      user,
      maxTokens: 8000,
    });
  }
  markdown = postprocessSection(markdown, args.chart.age);
  return { markdown, durationMs: Date.now() - started };
}
