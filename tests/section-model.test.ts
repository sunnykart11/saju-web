import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveSectionModel } from "../src/lib/ai/generate.ts";
import { HAIKU_MODEL, SONNET_MODEL } from "../src/lib/ai/types.ts";

describe("DEV_SECTION_MODEL", () => {
  it("미설정·기본은 Sonnet", () => {
    assert.equal(
      resolveSectionModel({ nodeEnv: "development", devSectionModel: "" }),
      SONNET_MODEL,
    );
  });

  it("개발에서 haiku로 바꿀 수 있다", () => {
    assert.equal(
      resolveSectionModel({ nodeEnv: "development", devSectionModel: "claude-haiku-5-5" }),
      HAIKU_MODEL,
    );
    assert.equal(
      resolveSectionModel({ nodeEnv: "development", devSectionModel: "haiku" }),
      HAIKU_MODEL,
    );
  });

  it("production에서는 DEV_SECTION_MODEL을 무시한다", () => {
    assert.equal(
      resolveSectionModel({ nodeEnv: "production", devSectionModel: "claude-haiku-5-5" }),
      SONNET_MODEL,
    );
  });
});
