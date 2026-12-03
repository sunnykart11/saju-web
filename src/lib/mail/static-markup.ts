/**
 * 훅 없는 순수 React 요소 트리를 HTML 문자열로 바꾼다.
 * Next 앱 라우트(send 작업)에서는 react-dom/server를 쓸 수 없어서 ReportDocument 같은 순수 컴포넌트만 이 함수로 그린다.
 * 지원: 함수 컴포넌트, Fragment, 문자열·숫자·배열, className/style/dangerouslySetInnerHTML/불리언 속성.
 */
import { Fragment, type ReactNode } from "react";

const VOID = new Set(["br", "hr", "img", "input", "meta", "link"]);

function esc(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function styleToCss(style: Record<string, string | number>): string {
  return Object.entries(style)
    .map(([k, v]) => {
      const prop = k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      const unitless = /^(flex|opacity|zIndex|lineHeight|fontWeight|order)$/.test(k);
      return `${prop}:${typeof v === "number" && !unitless ? `${v}px` : v}`;
    })
    .join(";");
}

type El = { type: unknown; props: Record<string, unknown> | null };

export function renderStatic(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string") return esc(node);
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(renderStatic).join("");
  const el = node as unknown as El;
  const props = el.props ?? {};
  if (el.type === Fragment) return renderStatic(props.children as ReactNode);
  if (typeof el.type === "function") return renderStatic((el.type as (p: unknown) => ReactNode)(props));
  const tag = String(el.type);
  let attrs = "";
  for (const [k, v] of Object.entries(props)) {
    if (k === "children" || k === "dangerouslySetInnerHTML" || k === "key" || v === undefined || v === null || v === false) continue;
    if (/^on[A-Z]/.test(k)) continue;
    const name = k === "className" ? "class" : k === "htmlFor" ? "for" : k;
    if (k === "style") attrs += ` style="${esc(styleToCss(v as Record<string, string | number>))}"`;
    else if (v === true) attrs += ` ${name}`;
    else attrs += ` ${name}="${esc(String(v))}"`;
  }
  if (VOID.has(tag)) return `<${tag}${attrs}>`;
  const html = props.dangerouslySetInnerHTML as { __html: string } | undefined;
  const inner = html ? html.__html : renderStatic(props.children as ReactNode);
  return `<${tag}${attrs}>${inner}</${tag}>`;
}
