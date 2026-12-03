/**
 * 리포트 문서의 작은 동작: 목차 누르면 그 장을 펼치고 이동, 모두 펼치기·접기, 인쇄 때 모두 펼침.
 * 화면(useEffect)과 메일 첨부(<script>에 함수 본문을 그대로 넣음)가 같은 함수를 쓰므로
 * 이 함수는 바깥 값을 쓰지 않는 자기 완결형이어야 한다(타입 표기만 허용).
 */
export function installReportDocBehavior(doc: Document): () => void {
  const root = doc.querySelector("[data-rd-root]");
  if (!root) return () => undefined;
  const all = () => Array.prototype.slice.call(root.querySelectorAll("details.rd-ch")) as HTMLDetailsElement[];
  let saved: boolean[] | null = null;

  function openHash() {
    const id = decodeURIComponent((doc.defaultView?.location.hash ?? "").slice(1));
    if (!id) return;
    const el = doc.getElementById(id);
    if (el && el.tagName === "DETAILS") (el as HTMLDetailsElement).open = true;
  }

  function onClick(e: Event) {
    const t = e.target as Element | null;
    if (!t || !t.closest) return;
    const allBtn = t.closest("[data-rd-all]");
    if (allBtn) {
      const open = allBtn.getAttribute("data-rd-all") === "open";
      all().forEach((d) => {
        d.open = open;
      });
      return;
    }
    if (t.closest("[data-rd-print]")) {
      doc.defaultView?.print();
      return;
    }
    const a = t.closest('a[href^="#rd-"]');
    if (a) {
      const el = doc.getElementById((a.getAttribute("href") ?? "").slice(1));
      if (el && el.tagName === "DETAILS") {
        e.preventDefault();
        (el as HTMLDetailsElement).open = true;
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  function beforePrint() {
    saved = all().map((d) => d.open);
    all().forEach((d) => {
      d.open = true;
    });
  }
  function afterPrint() {
    if (!saved) return;
    const s = saved;
    all().forEach((d, i) => {
      d.open = s[i];
    });
    saved = null;
  }

  const win = doc.defaultView;
  doc.addEventListener("click", onClick);
  win?.addEventListener("beforeprint", beforePrint);
  win?.addEventListener("afterprint", afterPrint);
  win?.addEventListener("hashchange", openHash);
  openHash();
  return () => {
    doc.removeEventListener("click", onClick);
    win?.removeEventListener("beforeprint", beforePrint);
    win?.removeEventListener("afterprint", afterPrint);
    win?.removeEventListener("hashchange", openHash);
  };
}
