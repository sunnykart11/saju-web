/** 장별 맛보기 후보 전체를 표로 정리한다(AI 0회): npx tsx scripts/teasers-doc.ts → docs/compare/ui/teasers.md */
import fs from "node:fs";
import path from "node:path";
import { CHAPTER_TEASERS, MONTH_TEASERS, describeWhen } from "../src/config/chapter-teasers";
import { SECTION_ORDER, SECTION_TITLES } from "../src/lib/saju/preview";

const out = path.resolve(__dirname, "..", "docs", "compare", "ui", "teasers.md");
const lines: string[] = [
  "# 장별 맛보기 후보 (src/config/chapter-teasers.ts)",
  "",
  "- 문구를 고치려면 `src/config/chapter-teasers.ts`의 `text`를 바꾸면 돼. 이 표의 `id`로 찾는다.",
  "- `[월]` `[연도]` `[분야]` `[핵심 단어]`는 화면에서 가짜 글자(■)+자물쇠 칩으로 가려진다. 실제 값은 어디에도 없다. 한 묶음에 최대 2개.",
  "- `{mainYear}`는 신년 연도, `{concern}`은 고른 고민(돈·일·사랑·건강·가족·방향)으로 바뀐다.",
  "- 같은 고객은 입력값 해시로 같은 문장을 본다. 조건이 맞는 후보 중에서만 뽑는다.",
  "- 월 문장은 열두 달 표에 실제로 있는 \"좋은 달·조심할 달\"만 가리킨다(재물·직업 장은 달을 따로 배정받지 않기 때문).",
  "",
];
for (const id of SECTION_ORDER) {
  const list = CHAPTER_TEASERS[id] ?? [];
  lines.push(`## ${SECTION_ORDER.indexOf(id) + 1}. ${SECTION_TITLES[id].replace("{main}", "○○○○")} (${id}, 후보 ${list.length}개)`, "", "| id | 쓸 수 있는 조건 | 문장 |", "| --- | --- | --- |");
  for (const t of list) lines.push(`| ${t.id} | ${describeWhen(t.when)} | ${t.text.replaceAll("|", "\|")} |`);
  lines.push("");
}
lines.push("## 열두 달 표 한 줄 (별점 최고 달·최저 달에만)", "", "| 종류 | 쓰는 때 | 문장 |", "| --- | --- | --- |");
lines.push(`| best | 최고 별점 달이 별 4개 이상 | ${MONTH_TEASERS.best} |`, `| warm | 최고 별점 달이 별 3개 이하 | ${MONTH_TEASERS.warm} |`, `| worst | 최저 별점 달이 별 2개 이하(최고와 별점이 다를 때) | ${MONTH_TEASERS.worst} |`, "");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join("\n"), "utf8");
console.log(`저장: ${path.relative(process.cwd(), out)}`);
