// A tap opens the metric. A vertical drag lifts the card in its existing stack.
export function enableCardDragging(doc, move) {
  let drag = null, suppressClick = false, frame = 0;
  const view = doc.defaultView;
  function arrange() {
    if (!drag?.active) return;
    const { cards, source, from, startY, clientY, scrollY } = drag;
    const dy = clientY - startY + view.scrollY - scrollY;
    const rect = cards[from].rect;
    const offset = Math.max(cards[0].rect.top - rect.top, Math.min(cards.at(-1).rect.bottom - rect.bottom, dy));
    source.style.transform = `translateY(${offset}px)`;
    const center = rect.top + rect.height / 2 + dy;
    drag.to = cards.filter(({ rect }, i) =>
      i !== from && center >= rect.top + rect.height * (i < from ? 0.75 : 0.25)).length;
    const shift = rect.height + cards[1].rect.top - cards[0].rect.bottom;
    cards.forEach(({ el }, i) => {
      if (i === from) return;
      const amount = i > from && i <= drag.to ? -shift : i < from && i >= drag.to ? shift : 0;
      el.style.transform = `translateY(${amount}px)`;
    });
  }
  function autoScroll() {
    frame = 0;
    if (!drag?.active) return;
    const y = drag.clientY, edge = 48, remaining = view.innerHeight - y;
    const amount = y < edge ? -Math.min(14, (edge-y)/3) : remaining < edge ? Math.min(14, (edge-remaining)/3) : 0;
    if (!amount) return;
    const before = view.scrollY;
    view.scrollBy(0, amount);
    if (view.scrollY !== before) { arrange(); frame = view.requestAnimationFrame(autoScroll); }
  }
  function finish(commit) {
    const current = drag;
    drag = null;
    view.cancelAnimationFrame(frame);
    frame = 0;
    if (!current?.active) return;
    suppressClick = true;
    current.stack.classList.remove("sorting");
    current.source.classList.remove("lifted");
    for (const { el } of current.cards) el.style.removeProperty("transform");
    if (current.source.hasPointerCapture(current.id)) current.source.releasePointerCapture(current.id);
    if (commit && current.source.isConnected && current.from !== current.to) move(current.source.dataset.healthCard, current.to);
  }
  doc.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    suppressClick = false;
    const source = event.target.closest("[data-health-card]");
    if (!source || event.target.closest("select,label,input,.health-selected,.health-card-tools button")) return;
    if (event.pointerType !== "mouse" && !event.target.closest("[data-health-grip],.health-card-head")) return;
    const stack = source.parentElement;
    const cards = [...stack.querySelectorAll("[data-health-card]")].map(el => ({ el, rect: el.getBoundingClientRect() }));
    if (cards.length < 2) return;
    const from = cards.findIndex(({ el }) => el === source);
    drag = { source, stack, cards, from, to: from, id: event.pointerId, startY: event.clientY,
      startX: event.clientX, clientY: event.clientY, scrollY: view.scrollY, active: false };
  });
  doc.addEventListener("pointermove", event => {
    if (!drag && event.pointerType === "mouse") {
      const drawing = event.target.closest("[data-health-card] .health-drawing");
      const stack = doc.querySelector(".health-cards");
      if (drawing && stack) {
        const rect = drawing.getBoundingClientRect();
        stack.style.setProperty("--hover-time", Math.max(0, Math.min(100, 100 * (event.clientX - rect.left) / rect.width)) + "%");
        stack.setAttribute("data-hover", "");
      } else stack?.removeAttribute("data-hover");
    }
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.source.isConnected) return finish(false);
    drag.clientY = event.clientY;
    if (!drag.active) {
      const dy = Math.abs(event.clientY - drag.startY);
      if (dy < 6 || dy < Math.abs(event.clientX - drag.startX)) return;
      drag.source.setPointerCapture(event.pointerId);
      drag.active = true;
      drag.stack.removeAttribute("data-hover");
      drag.source.classList.add("lifted");
      drag.stack.classList.add("sorting");
    }
    event.preventDefault();
    arrange();
    if (!frame) frame = view.requestAnimationFrame(autoScroll);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    doc.addEventListener(type, event => {
      if (drag?.id !== event.pointerId || (type === "lostpointercapture" && event.target !== drag.source)) return;
      finish(type === "pointerup");
    });
  }
  doc.addEventListener("click", event => {
    if (suppressClick && event.detail) { event.preventDefault(); event.stopImmediatePropagation(); }
    suppressClick = false;
  }, true);
  doc.addEventListener("keydown", event => {
    if (drag?.active && event.key === "Escape") return finish(false);
    const grip = event.target.closest("[data-health-grip]");
    if (!grip || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const cards = [...grip.closest(".health-cards").children];
    const index = cards.indexOf(grip.closest("[data-health-card]"));
    move(grip.dataset.healthGrip, index + (event.key === "ArrowUp" ? -1 : 1));
  });
}
