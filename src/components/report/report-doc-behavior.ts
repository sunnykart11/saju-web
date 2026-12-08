/**
 * 리포트 문서의 작은 동작: 목차 누르면 그 장을 펼치고 이동, 모두 펼치기·접기, 인쇄 때 모두 펼침,
 * 용어(점선 밑줄)를 누르면 그 글자 바로 아래에 풀이 창(용어·한자·풀이는 그 글자의 data 속성에서 읽는다).
 * 화면(useEffect)과 메일 첨부(<script>에 함수 본문을 그대로 넣음)가 같은 함수를 쓰므로
 * 이 함수는 바깥 값을 쓰지 않는 자기 완결형이어야 한다(타입 표기만 허용).
 */
export function installReportDocBehavior(doc: Document): () => void {
  // 리포트 문서는 생성이 끝난 뒤에야 화면에 나타날 수 있다 — 설치 때가 아니라 쓸 때마다 찾는다
  const all = () => {
    const root = doc.querySelector("[data-rd-root]");
    return root ? (Array.prototype.slice.call(root.querySelectorAll("details.rd-ch")) as HTMLDetailsElement[]) : [];
  };
  let saved: boolean[] | null = null;

  function openHash() {
    const id = decodeURIComponent((doc.defaultView?.location.hash ?? "").slice(1));
    if (!id) return;
    const el = doc.getElementById(id);
    if (el && el.tagName === "DETAILS") (el as HTMLDetailsElement).open = true;
  }

  function closeGloss() {
    const g = doc.querySelector(".rd-gloss");
    if (g && g.parentNode) g.parentNode.removeChild(g);
  }

  function openGloss(el: Element) {
    closeGloss();
    const box = doc.createElement("div");
    box.className = "rd-gloss";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "용어 풀이");
    const head = doc.createElement("p");
    head.className = "rd-gloss-head";
    const name = doc.createElement("b");
    name.textContent = el.getAttribute("data-rd-term") || "";
    const hanja = doc.createElement("span");
    hanja.textContent = el.getAttribute("data-hanja") || "";
    const x = doc.createElement("button");
    x.type = "button";
    x.className = "rd-gloss-x";
    x.setAttribute("data-rd-gloss-close", "");
    x.setAttribute("aria-label", "닫기");
    x.textContent = "×";
    head.appendChild(name);
    head.appendChild(hanja);
    head.appendChild(x);
    const desc = doc.createElement("p");
    desc.textContent = el.getAttribute("data-desc") || "";
    box.appendChild(head);
    box.appendChild(desc);
    // body에 붙이고 누른 글자 바로 아래(공간이 모자라면 위)에 둔다
    (doc.body || doc.documentElement).appendChild(box);
    const win = doc.defaultView;
    const vw = doc.documentElement.clientWidth || (win ? win.innerWidth : 375);
    const vh = win ? win.innerHeight : 700;
    const sx = win ? win.scrollX : 0;
    const sy = win ? win.scrollY : 0;
    const r = el.getBoundingClientRect();
    const w = Math.min(320, vw - 24);
    box.style.width = `${w}px`;
    const center = r.left + r.width / 2;
    const left = Math.max(12, Math.min(center - w / 2, vw - w - 12));
    box.style.left = `${left + sx}px`;
    box.style.setProperty("--ax", `${Math.max(14, Math.min(center - left, w - 14))}px`);
    const h = box.offsetHeight;
    const up = r.bottom + 10 + h > vh && r.top - 10 - h > 0;
    if (up) box.classList.add("rd-gloss-up");
    box.style.top = `${(up ? r.top - 10 - h : r.bottom + 10) + sy}px`;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      closeGloss();
      return;
    }
    const t = e.target as Element | null;
    if ((e.key === "Enter" || e.key === " ") && t && t.closest && t.closest("[data-rd-term]")) {
      e.preventDefault();
      openGloss(t.closest("[data-rd-term]") as Element);
    }
  }

  function onClick(e: Event) {
    const t = e.target as Element | null;
    if (!t || !t.closest) return;
    const term = t.closest("[data-rd-term]");
    if (term) {
      openGloss(term);
      return;
    }
    if (t.closest("[data-rd-gloss-close]") || !t.closest(".rd-gloss")) closeGloss();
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
  doc.addEventListener("keydown", onKey);
  win?.addEventListener("beforeprint", beforePrint);
  win?.addEventListener("afterprint", afterPrint);
  win?.addEventListener("hashchange", openHash);
  openHash();
  return () => {
    doc.removeEventListener("click", onClick);
    doc.removeEventListener("keydown", onKey);
    closeGloss();
    win?.removeEventListener("beforeprint", beforePrint);
    win?.removeEventListener("afterprint", afterPrint);
    win?.removeEventListener("hashchange", openHash);
  };
}
