// One divider preference per orientation. Only layout numbers are stored on the device.
export function createLibrarySplit() {
  const root = document.createElement("div");
  root.className = "ap-split";
  root.innerHTML = `<div class="ap-content" id="ap-split-content"></div>
    <div class="ap-divider" role="separator" tabindex="0" aria-label="Recipe pane size"
      aria-controls="ap-split-content" aria-orientation="vertical" aria-valuemin="28" aria-valuemax="72" aria-valuenow="60">
      <span></span>
    </div>
    <section class="ap-conversation" aria-labelledby="ap-conversation-title">
      <h2 id="ap-conversation-title">Conversation</h2>
      <p class="ap-thread-empty">Search for a recipe below. You can ask follow-up questions here.</p>
      <div class="ap-transcript" role="log" aria-label="Library conversation" aria-relevant="additions"></div>
    </section>`;
  const content = root.querySelector(".ap-content");
  const divider = root.querySelector(".ap-divider");
  const log = root.querySelector(".ap-transcript");
  const empty = root.querySelector(".ap-thread-empty");
  const bounds = value => Math.max(28, Math.min(72, Math.round(value)));
  const ratios = {vertical: 60, horizontal: 50};
  for (const key of Object.keys(ratios)) {
    try {
      const saved = parseInt(localStorage.getItem("avocado-library-split-" + key), 10);
      if (Number.isFinite(saved)) ratios[key] = bounds(saved);
    } catch { /* Storage can be disabled. */ }
  }
  function orientation() {
    return getComputedStyle(divider).cursor === "row-resize" ? "horizontal" : "vertical";
  }
  function resize(value, persist = false) {
    const axis = orientation();
    if (Number.isFinite(value)) ratios[axis] = bounds(value);
    const share = ratios[axis];
    root.style.setProperty("--recipe-share", share + "fr");
    root.style.setProperty("--conversation-share", (100 - share) + "fr");
    divider.setAttribute("aria-orientation", axis);
    divider.setAttribute("aria-valuenow", share);
    divider.setAttribute("aria-valuetext", share + "% recipes, " + (100 - share) + "% conversation");
    if (persist) {
      try { localStorage.setItem("avocado-library-split-" + axis, String(share)); } catch { /* Optional preference. */ }
    }
  }
  new ResizeObserver(() => { if (root.isConnected) resize(); }).observe(root);
  let drag;
  divider.onpointerdown = event => {
    if (drag || event.button !== 0) return;
    event.preventDefault(); // A moving divider can expose a draggable recipe link beneath the pointer.
    const stacked = orientation() === "horizontal";
    const box = divider.getBoundingClientRect();
    drag = {id: event.pointerId, stacked, inset: stacked ? event.clientY - box.top : event.clientX - box.left};
    divider.setPointerCapture(event.pointerId);
    divider.focus({preventScroll: true});
  };
  divider.onpointermove = event => {
    if (event.pointerId !== drag?.id) return;
    const box = root.getBoundingClientRect();
    const span = drag.stacked ? box.height - divider.offsetHeight : box.width - divider.offsetWidth;
    const position = drag.stacked ? event.clientY - box.top : event.clientX - box.left;
    if (span > 0) resize(100 * (position - drag.inset) / span);
  };
  divider.onlostpointercapture = () => { drag = null; resize(undefined, true); };
  divider.onkeydown = event => {
    const axis = orientation(), share = ratios[axis];
    const arrows = axis === "horizontal" ? {ArrowUp: share - 5, ArrowDown: share + 5} : {ArrowLeft: share - 5, ArrowRight: share + 5};
    const value = {Home: 28, End: 72, ...arrows}[event.key];
    if (value === undefined) return;
    event.preventDefault();
    resize(value, true);
  };

  let displayed, count = 0, scrollOnMount = false;
  function showTurns(turns, renderTurn) {
    const changedThread = displayed !== turns;
    const follow = changedThread || log.scrollHeight - log.clientHeight - log.scrollTop < 24 || turns.at(-1)?.who === "user";
    if (changedThread) { log.replaceChildren(); displayed = turns; count = 0; }
    const added = count < turns.length;
    while (count < turns.length) log.append(renderTurn(turns[count++]));
    empty.hidden = turns.length > 0;
    if (added && follow) {
      log.scrollTop = log.scrollHeight;
      scrollOnMount = !log.isConnected;
    }
  }
  function mount(parent, child) {
    if (content.firstChild !== child) content.replaceChildren(child);
    parent.append(root);
    resize();
    if (scrollOnMount) { log.scrollTop = log.scrollHeight; scrollOnMount = false; }
  }
  return {root, content, mount, showTurns};
}
