const $ = (s) => document.querySelector(s);
function el(type, text) {
  const item = document.createElement(type);
  item.textContent = text;
  return item;
}
let selected,
  mode = "both",
  ticket = 0;
function preset(value) {
  mode = value;
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(mode === b.dataset.mode)),
    );
  $("#native").href =
    "http://127.0.0.1:18797/?layer=4&food=" + selected + "&mode=" + mode;
  $("#native").textContent =
    {
      raw: "View raw graph",
      inferred: "View inferred graph",
      both: "View combined graph",
    }[mode] + " ↗";
}
document
  .querySelectorAll("[data-mode]")
  .forEach((b) => (b.onclick = () => preset(b.dataset.mode)));
function show(facts, trace = []) {
  if (!facts.length) {
    $("#status").textContent = "No matching food in this snapshot.";
    return;
  }
  selected = trace.find((v) => v.id)?.id || facts[0].ids[0];
  $("#panel").hidden = false;
  $("#heading").textContent = selected ? facts[0].text : "No verified answer";
  $("#native").hidden = !selected;
  $(".view-switch").hidden = !selected;
  preset(mode);
  $("#trace").textContent = trace.length
    ? "Retrieval path · " +
      trace.map((t) => t.tool + " (" + (t.name || t.term) + ")").join(" → ")
    : "Each record number opens its own evidence. The tabs choose which relationships open in Ladybug.";
  const list = $("#facts");
  list.replaceChildren();
  for (const f of facts.slice(selected ? 1 : 0)) {
    const li = el("li", "");
    li.append(el("p", f.text));
    for (const id of f.ids) {
      const a = el("a", "#" + id);
      a.href = "?food=" + id;
      li.append(a);
    }
    if (f.url && /^https?:\/\//.test(f.url)) {
      const a = el("a", "Original source ↗");
      a.href = f.url;
      a.target = "_blank";
      a.rel = "noreferrer";
      li.append(a);
    }
    list.append(li);
  }
  if (selected && facts[0].url) {
    const a = el("a", "Original source ↗");
    a.href = facts[0].url;
    a.target = "_blank";
    a.rel = "noreferrer";
    $("#trace").append(" · ", a);
  }
  if (!list.children.length)
    list.append(
      el(
        "li",
        "No additional profile is available. Open the graph to inspect the source relationships.",
      ),
    );
  $("#heading").focus({ preventScroll: true });
}
async function load(path, body) {
  const id = ++ticket;
  $("#results").replaceChildren();
  $("#panel").hidden = true;
  $("#status").textContent = body
    ? "Looking up evidence with the local model…"
    : "Looking up food records…";
  try {
    const response = await fetch(
      path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    const data = await response.json();
    if (id !== ticket) return;
    if (!response.ok) throw Error(data.error || "Lookup unavailable.");
    $("#status").textContent = "";
    if (body) show(data.facts, data.trace);
    else if (path.startsWith("/food")) show(data);
    else {
      $("#status").textContent = data.length
        ? "Select a record to see its evidence."
        : "No matching foods.";
      for (const [key, name, kind] of data) {
        const b = el("button", name);
        b.append(el("span", kind + " · #" + key));
        b.onclick = () => {
          history.pushState(null, "", "?food=" + key);
          load("/food?id=" + key);
        };
        $("#results").append(b);
      }
    }
  } catch (e) {
    if (ticket === id) $("#status").textContent = e.message;
  }
}
$("#question").onsubmit = (e) => {
  e.preventDefault();
  load("/ask", { question: $("#q").value });
};
$("#search").onsubmit = (e) => {
  e.preventDefault();
  const q = encodeURIComponent($("#s").value);
  history.pushState(null, "", "?q=" + q);
  load("/search?q=" + q);
};
for (const [label, q] of [
  ["Inside hummus", "What goes into the USDA formula for flavored hummus?"],
  ["Haldi and turmeric", "Why do you think haldi means turmeric powder?"],
  ["A cup of flour", "How many grams are in a cup of all-purpose flour?"],
  ["Whole milk", "Does the published Wang score agree for whole milk?"],
  [
    "Two sugar brands",
    "Where have you seen Dixie Crystals Extra Fine Granulated Sugar swapped in a recipe?",
  ],
  [
    "Check a barcode",
    "I scanned 084380958748. Why do the calorie labels disagree?",
  ],
  [
    "Missing dressing",
    "Can I trust the total for Chickpea bowl with house dressing?",
  ],
]) {
  const b = el("button", label);
  b.onclick = () => {
    $("#q").value = q;
    $("#question").requestSubmit();
  };
  $("#examples").append(b);
}
function openPage() {
  const params = new URLSearchParams(location.search);
  if (params.has("food"))
    load("/food?id=" + encodeURIComponent(params.get("food")));
  else if (params.has("q")) {
    $("#s").value = params.get("q");
    load("/search?q=" + encodeURIComponent($("#s").value));
  } else load("/food?id=101879700");
}
window.onpopstate = openPage;
openPage();
