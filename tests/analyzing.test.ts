import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { POST } from "../src/app/api/preview/route.ts";
import { AnalyzingView } from "../src/components/AnalyzingLoader.tsx";
import {
  ANALYZING_ERROR_MESSAGE,
  ANALYZING_RETRY_LABEL,
  canLeaveAnalyzing,
  isAnalyzingTimedOut,
  nextAnalyzingLineIndex,
} from "../src/lib/analyzing.ts";
import type { ComputeInput } from "../src/lib/saju/compute.ts";

const fixtures = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8")) as {
  cases: { id: string; input: ComputeInput }[];
};

function byId(id: string): ComputeInput {
  const found = fixtures.cases.find((c) => c.id === id);
  assert.ok(found, id);
  return found.input;
}

describe("/api/preview fixtures", () => {
  for (const id of ["solar-1995-m", "unknown-time-1992", "leap-2020-04"] as const) {
    it(`${id} → 200 + previewText`, async () => {
      const req = new Request("http://localhost/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(byId(id)),
      });
      const res = await POST(req);
      assert.equal(res.status, 200);
      const json = (await res.json()) as { previewText?: string; error?: string };
      assert.equal(json.error, undefined);
      assert.equal(typeof json.previewText, "string");
      assert.ok((json.previewText as string).length > 0);
    });
  }
});

describe("analyzing timing helpers", () => {
  it("문구 인덱스는 마지막에서 멈춘다", () => {
    assert.equal(nextAnalyzingLineIndex(0), 1);
    assert.equal(nextAnalyzingLineIndex(1), 2);
    assert.equal(nextAnalyzingLineIndex(2), 2);
  });

  it("API와 3초가 둘 다 끝나야 떠난다", () => {
    assert.equal(
      canLeaveAnalyzing({ previewSettled: false, startedAt: 0, now: 5000 }),
      false,
    );
    assert.equal(
      canLeaveAnalyzing({ previewSettled: true, startedAt: 0, now: 2000 }),
      false,
    );
    assert.equal(
      canLeaveAnalyzing({ previewSettled: true, startedAt: 0, now: 3000 }),
      true,
    );
  });

  it("10초면 타임아웃", () => {
    assert.equal(isAnalyzingTimedOut({ startedAt: 0, now: 9999 }), false);
    assert.equal(isAnalyzingTimedOut({ startedAt: 0, now: 10_000 }), true);
  });
});

describe("S3 오류 화면", () => {
  it("실패 phase면 아씨 안내와 다시 시도 버튼이 보인다", () => {
    const html = renderToStaticMarkup(
      createElement(AnalyzingView, {
        productTitle: "테스트 상품",
        characterName: "혜안아씨",
        accent: "#C9A35B",
        phase: "error",
        line: "자, 눈 떠봐…",
      }),
    );
    assert.match(html, new RegExp(ANALYZING_ERROR_MESSAGE));
    assert.match(html, new RegExp(ANALYZING_RETRY_LABEL));
    assert.match(html, /data-analyzing-phase="error"/);
    assert.doesNotMatch(html, /자, 눈 떠봐/);
  });

  it("loading phase면 연출 문구가 보인다", () => {
    const html = renderToStaticMarkup(
      createElement(AnalyzingView, {
        productTitle: "테스트 상품",
        characterName: "혜안아씨",
        accent: "#C9A35B",
        phase: "loading",
        line: "자, 눈 떠봐…",
      }),
    );
    assert.match(html, /자, 눈 떠봐/);
    assert.doesNotMatch(html, new RegExp(ANALYZING_ERROR_MESSAGE));
  });
});
