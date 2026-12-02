/**
 * QStash failureCallback / callback 본문에서 원래 publish JSON을 꺼낸다.
 * 공식 필드: sourceBody (base64). 구형·변형: sourceMessage.body 도 허용.
 * @see https://upstash.com/docs/qstash/features/callbacks
 */
export type ExtractedJobPayload = {
  orderId?: string;
  jobId?: string;
  publishedAt?: string;
  stepFromUrl?: string;
};

function tryDecodeBase64Json(encoded: string): Record<string, unknown> | null {
  try {
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const parsed = JSON.parse(decoded) as unknown;
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  return null;
}

function pickPayload(obj: Record<string, unknown>): ExtractedJobPayload {
  return {
    orderId: typeof obj.orderId === "string" ? obj.orderId : undefined,
    jobId: typeof obj.jobId === "string" ? obj.jobId : undefined,
    publishedAt: typeof obj.publishedAt === "string" ? obj.publishedAt : undefined,
  };
}

function stepFromCallbackUrl(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  const parts = url.split("/").filter(Boolean);
  const last = parts[parts.length - 1];
  if (last === "core" || last === "section" || last === "regen" || last === "send" || last === "failed") return last;
  return undefined;
}

/** failureCallback POST body → 원래 작업 payload */
export function extractJobPayloadFromFailureCallback(
  body: Record<string, unknown>,
): ExtractedJobPayload {
  let fromSource: ExtractedJobPayload = {};

  if (typeof body.sourceBody === "string" && body.sourceBody) {
    const parsed = tryDecodeBase64Json(body.sourceBody);
    if (parsed) fromSource = pickPayload(parsed);
  }

  if (!fromSource.orderId && body.sourceMessage && typeof body.sourceMessage === "object") {
    const src = body.sourceMessage as { body?: string };
    if (typeof src.body === "string") {
      const parsed = tryDecodeBase64Json(src.body);
      if (parsed) fromSource = { ...fromSource, ...pickPayload(parsed) };
    }
  }

  // 콜백 루트에 이미 펼쳐진 경우
  if (!fromSource.orderId) {
    fromSource = { ...fromSource, ...pickPayload(body) };
  }

  return {
    ...fromSource,
    stepFromUrl: stepFromCallbackUrl(body.url),
  };
}
