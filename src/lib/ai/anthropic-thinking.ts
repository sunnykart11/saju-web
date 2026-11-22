/**
 * Anthropic Messages API — thinking / effort 설정.
 *
 * 출처:
 * - Thinking: https://platform.claude.com/docs/en/build-with-claude/thinking
 * - Effort: https://platform.claude.com/docs/en/build-with-claude/effort
 * - Sonnet 5.5: 기본 adaptive ON. `disabled`는 400. 업프론트 사고 OFF는 `between_tools` (effort high 이하).
 * - Haiku 5.5: 기본 adaptive ON. `disabled`는 effort high 이하에서 허용.
 *
 * effort는 Messages API의 `output_config.effort`로 전달한다.
 */

export type AnthropicEffort = "low" | "medium" | "high";

/** 본문 Sonnet 5.5 — 업프론트 thinking OFF */
export const SECTION_THINKING = { type: "between_tools" } as const;
/** high 이하 필수. between_tools와 함께 명시 */
export const SECTION_EFFORT: AnthropicEffort = "medium";

/** Core Haiku 5.5 — thinking OFF */
export const CORE_THINKING = { type: "disabled" } as const;
/** high 이하 필수. disabled와 함께 명시 */
export const CORE_EFFORT: AnthropicEffort = "medium";
