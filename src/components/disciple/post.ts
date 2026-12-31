"use client";

/** 우리 API에 보내고 답(JSON)을 읽는다. 연결이 안 되면 {ok:false} */
export async function postJson<T extends object = object>(url: string, body: unknown = {}): Promise<Partial<T> & { ok?: boolean; reason?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as Partial<T> & { ok?: boolean; reason?: string };
  } catch {
    return { ok: false } as Partial<T> & { ok?: boolean };
  }
}
