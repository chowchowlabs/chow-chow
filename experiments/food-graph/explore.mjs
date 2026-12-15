const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("en-US");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const meta = (n) =>
  n.host ||
  (n.freq ? fmt(n.freq) + (n.freq === 1 ? " occurrence" : " occurrences") : n.type + " " + (n.ref ?? ""));
const width = 5;
let graph,
  mode = "both",
  selected,
  rawPage = 0,
  inferredPage = 0,
  serial = 0,
  lookup = 0,
  searchPage = 0;
const request = async (path, params) => {
  const response = await fetch("/api/" + path + "?" + new URLSearchParams(params));
  if (!response.ok) throw Error("Couldn't load the graph. Try another search.");
  return response.json();
};
function closeSearch() {
  clearTimeout(timer);
  ++lookup;
  $("results").hidden = true;
}
async function search(page = 0, openFirst = false) {
  const q = $("query").value.trim(),
    scope = $("scope").value;
  if (!q) {
    closeSearch();
    return;
  }
  const token = ++lookup;
  try {
    const { items, more } = await request("search", { q, scope, page });
    if (token !== lookup) return;
    if (openFirst && items.length) {
      navigate(items[0].id);
      return;
    }
    searchPage = page;
    $("results").innerHTML =
      '<div class="between"><strong>' +
      (items.length ? "Select a record" : "No matching foods") +
      '</strong><button id="dismiss">Close</button></div>' +
      items
        .map(
          (n) =>
            '<button class="result" data-go="' +
            n.id +
            '"><span>' +
            esc(n.name) +
            "</span><span>" +
            esc(n.kind === "label" ? "Ingredient text · " + meta(n) : meta(n)) +
            "</span></button>",
        )
        .join("") +
      '<div class="between">' +
      (page ? '<button data-results="-1">Previous</button>' : "") +
      (more ? '<button data-results="1">More matches</button>' : "") +
      "</div>";
    $("results").hidden = false;
    $("results").scrollTop = 0;
  } catch (e) {
    if (token === lookup) $("feedback").textContent = e.message;
  }
}
function navigate(id) {
  closeSearch();
  $("query").value = "";
  const hash = "#" + id;
  if (location.hash === hash) load(id);
  else location.hash = hash;
}
async function load(id) {
  const token = ++serial;
  closeSearch();
  $("start").hidden = true;
  $("feedback").textContent = "Loading connections…";
  try {
    const data = await request("node", { id });
    if (token !== serial) return;
    graph = data;
    rawPage = inferredPage = 0;
    const { stats, center } = graph;
    $("feedback").textContent = "";
    $("total").textContent =
      fmt(stats.web) +
      " recipes · " +
      fmt(stats.nodes) +
      " nodes · " +
      fmt(stats.inferred) +
      " inferred links";
    $("version").textContent = "Release " + stats.release;
    $("coverage").textContent =
      "All " +
      fmt(stats.kinds.label) +
      " ingredient labels were checked for name matches. Context scoring covers " +
      fmt(stats.vocabulary) +
      " labels seen on at least " +
      stats.min_lines +
      " lines. It compares which other ingredients appear with each label and discounts common ones. A score is not a probability.";
    $("center").innerHTML =
      '<span class="eyebrow">' +
      esc(center.type) +
      "</span><h2>" +
      esc(center.name) +
      "</h2><p>" +
      esc(meta(center)) +
      "</p>" +
      (center.kind === "web" ? '<span class="meta">' + esc(center.ref) + "</span>" : "") +
      '<a id="open-native" target="_blank" rel="noopener noreferrer">Open in Ladybug ↗</a>';
    $("canvas").hidden = false;
    render();
  } catch (e) {
    if (token === serial) {
      $("feedback").textContent = e.message;
      $("canvas").hidden = true;
    }
  }
}
const sides = () => ({
  raw: graph.raw.items,
  inferred: graph.inferred.slice(inferredPage * width, (inferredPage + 1) * width),
});
function render() {
  for (const b of document.querySelectorAll("[data-mode]"))
    b.setAttribute("aria-pressed", b.dataset.mode === mode);
  if (!graph) return;
  const visible = sides();
  $("map-area").classList.toggle("single", mode !== "both");
  $("open-native").href = "http://127.0.0.1:18795/?" + new URLSearchParams({ food: graph.center.id, mode });
  for (const side of ["raw", "inferred"]) {
    const el = $(side),
      raw = side === "raw",
      page = raw ? rawPage : inferredPage;
    const more = raw ? graph.raw.more : graph.inferred.length > (page + 1) * width;
    el.hidden = mode !== "both" && mode !== side;
    const label = raw ? "Raw" : "Inferred";
    el.innerHTML =
      '<div class="branch"><h2>' +
      label +
      "</h2>" +
      (page || more
        ? '<button data-turn="' +
          side +
          '" data-step="-1" aria-label="Previous ' +
          side +
          ' connections" ' +
          (page ? "" : "disabled") +
          ">←</button><small>" +
          (page + 1) +
          '</small><button data-turn="' +
          side +
          '" data-step="1" aria-label="Next ' +
          side +
          ' connections" ' +
          (more ? "" : "disabled") +
          ">→</button>"
        : "") +
      "</div>" +
      (visible[side]
        .map(
          (e, i) =>
            '<button class="edge" data-side="' +
            side +
            '" data-index="' +
            i +
            '" title="' +
            esc(e.node.name) +
            '"><span>' +
            esc(e.node.name) +
            "</span><small>" +
            esc(e.relation + " · " + (e.node.host || e.node.type)) +
            "</small></button>",
        )
        .join("") ||
        '<p class="empty meta">' +
          (raw
            ? "No direct source links in this snapshot."
            : "No inferred matches for this record. Try another source or open a raw ingredient.") +
          "</p>");
  }
  const first =
    mode === "both" && graph.center.kind !== "label" && visible.raw.length
      ? "raw"
      : mode !== "raw" && visible.inferred.length
        ? "inferred"
        : mode !== "inferred" && visible.raw.length
          ? "raw"
          : mode;
  select(first, 0);
}
function select(side, index) {
  selected = side + index;
  const edge = sides()[side]?.[index];
  for (const b of document.querySelectorAll(".edge"))
    b.setAttribute("aria-pressed", b.dataset.side + b.dataset.index === selected);
  if (!edge) {
    $("evidence").textContent = "No connections in this view. Switch views or search for another food.";
    draw();
    return;
  }
  const target = edge.node;
  const evidence = edge.reasons ?? [{ title: edge.relation, why: edge.why }];
  $("evidence").innerHTML =
    '<div class="between"><div><span class="eyebrow">' +
    (side === "raw" ? "Source record" : "Suggested connection") +
    "</span><h2>" +
    esc(graph.center.name) +
    " ↔ " +
    esc(target.name) +
    "</h2><small>" +
    esc(meta(target)) +
    (target.kind === "web" ? " · " + esc(target.ref) : "") +
    '</small></div><button class="solid" data-go="' +
    target.id +
    '">Explore this food →</button></div>' +
    evidence
      .map(
        (r) =>
          "<p><strong>" +
          esc(r.title) +
          "</strong> · " +
          esc(r.why) +
          (r.source != null ? ' <a href="#' + r.source + '">Open source recipe</a>' : "") +
          "</p>",
      )
      .join("");
  draw();
}
function draw() {
  if (!graph || $("canvas").hidden) return;
  const rect = $("map-area").getBoundingClientRect(),
    c = $("center").getBoundingClientRect();
  const mobile = matchMedia("(max-width:760px)").matches;
  let html = "";
  for (const side of ["raw", "inferred"]) {
    if ($(side).hidden) continue;
    const list = mobile ? [$(side).querySelector(".branch")] : $(side).querySelectorAll(".edge");
    for (const b of list) {
      if (!$(side).querySelector(".edge")) continue;
      const r = b.getBoundingClientRect(),
        left = side === "raw";
      const x = (mobile ? c.x + c.width / 2 : left ? c.left : c.right) - rect.left;
      const y = (mobile ? c.bottom : c.y + c.height / 2) - rect.top;
      const dx = (mobile ? r.x + r.width / 2 : left ? r.right : r.left) - rect.left;
      const dy = (mobile ? r.top : r.y + r.height / 2) - rect.top;
      const mid = (x + dx) / 2;
      html +=
        '<path class="' +
        side +
        (b.dataset.side + b.dataset.index === selected ? " active" : "") +
        '" d="M ' +
        x +
        " " +
        y +
        " " +
        (mobile
          ? "L " + dx + " " + dy
          : "C " + mid + " " + y + " " + mid + " " + dy + " " + dx + " " + dy) +
        '"/>';
    }
  }
  $("lines").innerHTML = html;
}
new ResizeObserver(draw).observe($("map-area"));
document.fonts.ready.then(draw);
let timer;
$("query").oninput = () => {
  clearTimeout(timer);
  closeSearch();
  timer = setTimeout(() => search(), 210);
};
$("query").onkeydown = (e) => {
  if (e.key === "Escape") {
    clearTimeout(timer);
    closeSearch();
  }
};
$("scope").onchange = () => search();
$("search").onsubmit = (e) => {
  e.preventDefault();
  clearTimeout(timer);
  search();
};
for (const text of ["hummus", "haldi", "lentil curry with rice", "EVOO", "scallions", "catsup"]) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = () => {
    clearTimeout(timer);
    $("scope").value = "all";
    $("query").value = text;
    search(0, true);
  };
  $("examples").append(b);
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!e.target.closest("#find") && !e.target.closest("#examples")) {
    clearTimeout(timer);
    closeSearch();
  }
  if (!b) return;
  const d = b.dataset;
  if (b.id === "dismiss") closeSearch();
  if (d.go) navigate(d.go);
  if (d.results) search(searchPage + Number(d.results));
  if (d.mode) {
    mode = d.mode;
    render();
  }
  if (d.side) {
    select(d.side, Number(d.index));
    if (innerWidth <= 760) $("evidence").scrollIntoView({ block: "nearest" });
  }
  if (d.turn) {
    if (d.turn === "inferred") inferredPage += Number(d.step);
    else {
      const page = rawPage + Number(d.step),
        token = serial;
      try {
        const results = await request("raw", { id: graph.center.id, page });
        if (token !== serial || mode === "inferred") return;
        graph.raw = results;
        rawPage = page;
      } catch (e) {
        $("feedback").textContent = e.message;
        return;
      }
    }
    render();
    select(d.turn, 0);
  }
});
function route() {
  if (location.hash) load(location.hash.slice(1));
  else {
    ++serial;
    graph = null;
    closeSearch();
    $("canvas").hidden = true;
    $("start").hidden = false;
    $("feedback").textContent = "";
    $("query").value = "";
    $("query").focus();
  }
}
window.addEventListener("hashchange", route);
route();
