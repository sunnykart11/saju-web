import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CORE_INSIGHT_JSON_SCHEMA, validateCoreInsight } from "../src/lib/ai/core-schema.ts";
import {
  NonRetryableJobError,
  RetryableJobError,
  isNonRetryableJobError,
  isRetryableJobError,
} from "../src/lib/ai/errors.ts";
import {
  CORE_OUTPUT_MODE,
  EMPTY_SECTION_CONDITION,
  parseAndValidateCore,
  redactForLog,
} from "../src/lib/ai/generate.ts";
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

  it("유효한 JSON은 통과 · months에 line 없음", () => {
    const r = parseAndValidateCore(CORE_VALID);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.months.length, 24);
      assert.equal(r.value.yearThemes.length, 2);
      assert.equal(r.value.keywords.length, 3);
      assert.equal("line" in r.value.months[0], false);
      assert.ok(r.value.months[0].ym && r.value.months[0].score && r.value.months[0].tag);
    }
    const monthSchema = CORE_INSIGHT_JSON_SCHEMA.properties.months.items;
    assert.deepEqual(monthSchema.required, ["ym", "tag", "grade"]);
    assert.equal("line" in monthSchema.properties, false);
    assert.equal("score" in monthSchema.properties, false);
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

describe("재시도 정책", () => {
  it("검증·빈 응답은 retryable, 400/401만 non-retryable", () => {
    const retry = new RetryableJobError("invalid CoreInsight after repair", 500);
    assert.equal(isRetryableJobError(retry), true);
    assert.equal(isNonRetryableJobError(retry), false);

    const empty = new RetryableJobError("anthropic empty section", 500);
    assert.equal(isRetryableJobError(empty), true);

    const auth = new NonRetryableJobError("anthropic 401: …", "AI 호출 실패 (401)");
    assert.equal(isNonRetryableJobError(auth), true);
  });

  it("빈 섹션 판정 조건 문자열이 코드와 맞다", () => {
    assert.match(EMPTY_SECTION_CONDITION, /type === "text"/);
    assert.match(EMPTY_SECTION_CONDITION, /trim/);
  });
});
