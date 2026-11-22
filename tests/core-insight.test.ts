import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CORE_INSIGHT_JSON_SCHEMA, validateCoreInsight } from "../src/lib/ai/core-schema.ts";
import { NonRetryableJobError, isNonRetryableJobError } from "../src/lib/ai/errors.ts";
import { CORE_OUTPUT_MODE, parseAndValidateCore, redactForLog } from "../src/lib/ai/generate.ts";
import {
  CORE_MISSING_FIELDS,
  CORE_TRUNCATED_JSON,
  CORE_VALID,
  CORE_WITH_PROSE,
} from "./fixtures/core-insight-bad.ts";

describe("CoreInsight structured output", () => {
  it("방식은 structured outputs json_schema", () => {
    assert.equal(CORE_OUTPUT_MODE, "structured_outputs_json_schema");
    assert.equal(CORE_INSIGHT_JSON_SCHEMA.type, "object");
    assert.equal(CORE_INSIGHT_JSON_SCHEMA.additionalProperties, false);
  });

  it("유효한 JSON은 통과", () => {
    const r = parseAndValidateCore(CORE_VALID);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.months.length, 36);
      assert.equal(r.value.keywords.length, 3);
    }
  });

  it("앞뒤 설명문·코드펜스는 실패 (자유 텍스트 파싱 한계)", () => {
    const r = parseAndValidateCore(CORE_WITH_PROSE);
    assert.equal(r.ok, false);
    if (!r.ok) {
      // 앞 설명 때문에 parse 실패하거나, 펜스만 벗겨도 months 등 검증 실패
      assert.ok(
        r.issues.some(
          (i) =>
            i.path === "months" ||
            i.path === "" ||
            /JSON parse failed/i.test(i.reason),
        ),
      );
    }
  });

  it("잘린 JSON은 parse 실패 이슈", () => {
    const r = parseAndValidateCore(CORE_TRUNCATED_JSON);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.issues.some((i) => /JSON parse failed/i.test(i.reason)));
    }
  });

  it("필드 누락·잘못된 타입은 경로와 이유를 남긴다", () => {
    const r = parseAndValidateCore(CORE_MISSING_FIELDS);
    assert.equal(r.ok, false);
    if (!r.ok) {
      const paths = r.issues.map((i) => i.path);
      assert.ok(paths.includes("keywords") || paths.some((p) => p.startsWith("keywords")));
      assert.ok(paths.includes("strength") || paths.includes("months"));
      assert.ok(r.issues.every((i) => i.reason.length > 0));
    }
  });

  it("validateCoreInsight도 동일하게 이슈를 반환", () => {
    const r = validateCoreInsight({ oneLine: "x" });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.issues.length >= 3);
    }
  });
});

describe("redactForLog", () => {
  it("이름·날짜·이메일을 가린다", () => {
    const out = redactForLog("홍길동 1990-05-15 test@example.com 안녕", ["홍길동"]);
    assert.equal(out.includes("홍길동"), false);
    assert.match(out, /\[REDACTED\]/);
    assert.match(out, /\[DATE\]/);
    assert.match(out, /\[EMAIL\]/);
  });
});

describe("NonRetryableJobError", () => {
  it("검증 실패는 non-retryable로 구분", () => {
    const err = new NonRetryableJobError("invalid CoreInsight", "핵심 해석 JSON 검증 실패");
    assert.equal(isNonRetryableJobError(err), true);
    assert.equal(err.userMessage.includes("검증"), true);
  });
});
