import { createViewer } from "./viewer.mjs";
import { growth } from "./growth.mjs";
import { embed } from "./embeddings.mjs";
import { buildGraph, calculate, interpret, normalize, literalPlan } from "./graph.mjs";

const $ = (id) => document.getElementById(id);
const release = await fetch("/reference.json");
$("all-foods").hidden = !release.headers.has("X-Graph-Explorer");
const data = await release.json();
const model = await (await fetch("/model")).json();
$("model").textContent = "Local language model · " + model + " · USDA SR Legacy";
const escape = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (x) => (x == null ? "Unknown" : x.toLocaleString("en-US", { maximumFractionDigits: 2 }));
const unit = (x, u) => (x == null ? "Unknown" : fmt(x) + " " + escape(u));
const stored = (k) => JSON.parse(localStorage.getItem("graph-lab-v1:" + k) ?? "[]");
const store = (k, v) => localStorage.setItem("graph-lab-v1:" + k, JSON.stringify(v));
let added = data.added ?? stored("snapshots"),
  personal = [],
  graph,
  scope = "both",
  current,
  servings = 1,
  focus,
  request = 0,
  observation = null;
const viewer = createViewer(data, escape, changeArchive, (recipe) => {
  clearAnswer();
  open(recipe);
  location.hash = "recipe";
});
function route() {
  const showing = location.hash === "#graph";
  $("journal").hidden = showing;
  $("viewer").hidden = !showing;
  $("expand").hidden = showing;
  $("switch-view").href = showing ? "#recipes" : "#graph";
  $("switch-view").textContent = showing ? "Back to recipes" : "Graph viewer";
  if (showing) viewer.show(added, personal);
  else viewer.stop();
  if (location.hash === "#recipe") $("detail").scrollIntoView();
  else window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
const rebuild = (highlight) => {
  graph = buildGraph(data, added, personal);
  if (!$("viewer").hidden) viewer.show(added, personal, highlight);
};
function button(text, action, id, cls = "link") {
  return (
    '<button class="' + cls + '" data-' + action + '="' + escape(id) + '">' + escape(text) + "</button>"
  );
}
function clearAnswer() {
  ++request;
  $("ask").querySelector("button").disabled = false;
  $("answer").hidden = true;
  $("status").textContent = "";
  observation = null;
}
function open(recipe, count = 1) {
  current = recipe;
  servings = count;
  focus = null;
  library();
  detail();
}
function selectProfile() {
  clearAnswer();
  lastAddition = null;
  watch = null;
  priorPersonal = null;
  personal = stored($("profile").value);
  scope = "both";
  $("filter").value = "";
  $("question").value = "";
  $("answer").replaceChildren();
  rebuild();
  lastAddition = graph.byId.get(added.at(-1)) ?? null;
  open(personal[0] ?? data.recipes[0]);
  extension();
}
function suggestions(query) {
  // Semantic similarity proposes navigation only. It never chooses what was eaten.
  const q = embed(query);
  const terms = graph.namesIn(query);
  return graph.recipes
    .map((recipe) => {
      const v = embed(recipe.title + " " + recipe.inputs.map((i) => i[0]).join(" "));
      const overlap = terms.filter((n) => graph.edges.get(n)?.has(recipe.id)).length;
      return { recipe, score: overlap + v.reduce((s, n, i) => s + n * q[i], 0) };
    })
    .filter((x) => x.score > 0.54)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
function library() {
  const q = normalize($("filter").value);
  $("stats").textContent = graph.recipes.length + " recipes · " + graph.edges.size + " foods";
  for (const b of $("layer").children) b.setAttribute("aria-pressed", String(b.dataset.scope === scope));
  const items = graph.recipes.filter(
    (r) =>
      (scope === "both" || (scope === "private") === !!r.private) &&
      normalize(
        [
          r.title,
          r.description ?? "",
          ...r.inputs.flatMap(([n]) => [n, ...(data.foods[n]?.aliases ?? [])]),
        ].join(" "),
      ).includes(q),
  );
  $("library").innerHTML =
    items
      .map(
        (r) =>
          '<button aria-current="' +
          (current.id === r.id) +
          '" data-open="' +
          escape(r.id) +
          '">' +
          escape(r.title) +
          "<small>" +
          escape(r.private ? "My version" : new URL(r.url).hostname.replace(/^www\./, "")) +
          "</small></button>",
      )
      .join("") || '<p class="meta">No recipes in this view.</p>';
}
let previewId = data.recipes[data.initialCount]?.id,
  lastAddition = null,
  watch = null,
  priorPersonal = null;
function extension() {
  const pending = data.recipes.slice(data.initialCount).filter((r) => !added.includes(r.id));
  let record = lastAddition ?? pending.find((r) => r.id === previewId) ?? pending[0];
  if (!record) {
    $("extension").hidden = true;
    return;
  }
  const ids = added.filter((id) => id !== record.id);
  const previous = record.private ? priorPersonal : personal;
  const { before, after, introduced, shared, connected, query } = growth(data, ids, previous, record);
  const active = !!lastAddition;
  const names = [...shared, ...introduced];
  if (!watch || watch.some((n) => !names.includes(n))) watch = query;
  const option = (label, value, isCurrent) =>
    '<option value="' +
    escape(value) +
    '" ' +
    (isCurrent ? "selected" : "") +
    ">" +
    escape(label) +
    "</option>";
  const label = (r) =>
    r.title +
    (r.private
      ? " · Mine"
      : data.recipes.filter((x) => x.title === r.title).length > 1
        ? " · " + new URL(r.url).hostname.replace("www.", "")
        : "");
  const answers = (g) =>
    g
      .filter(watch, [])
      .map(
        (r) =>
          '<div class="' +
          (r.id === record.id ? "joined" : "") +
          '">' +
          (r.id === record.id ? "+ " : "") +
          escape(label(r)) +
          "</div>",
      )
      .join("") || '<div class="meta">No matches yet</div>';
  const count = (g) => g.recipes.length + " recipes · " + g.edges.size + " ingredients";
  const chips = (items) =>
    items
      .map(
        (name) =>
          '<button data-watch="' +
          escape(name) +
          '" aria-pressed="' +
          (watch.length === 1 && watch[0] === name) +
          '">' +
          escape(name) +
          "</button>",
      )
      .join(" ");
  const controls = active
    ? '<div class="tools">' +
      button("Open recipe", "open", record.id) +
      (pending.length ? '<button id="next">Preview another</button>' : "") +
      "</div>"
    : '<div class="tools"><select id="candidate" aria-label="Next archive recipe">' +
      pending.map((r) => option(label(r), r.id, r.id === record.id)).join("") +
      '</select><button class="solid" data-add="' +
      record.id +
      '">Add recipe</button></div>';
  $("extension").innerHTML =
    '<div class="between"><div><span class="eyebrow">' +
    (active
      ? record.private
        ? "Saved to this profile"
        : "Added to the reference graph"
      : "Preview a new reference recipe") +
    "</span><h2>" +
    escape(record.title) +
    "</h2></div>" +
    controls +
    "</div>" +
    '<div class="growth"><div><p class="meta">' +
    shared.length +
    " existing ingredient" +
    (shared.length === 1 ? "" : "s") +
    " · " +
    connected.length +
    " connected recipe" +
    (connected.length === 1 ? "" : "s") +
    '</p><div class="pills">' +
    chips(shared) +
    '</div><p class="meta">' +
    introduced.length +
    " new ingredient" +
    (introduced.length === 1 ? "" : "s") +
    '</p><div class="pills">' +
    chips(introduced) +
    "</div></div>" +
    '<div><div class="between"><h3>Which recipes use ' +
    escape(watch.join(" and ")) +
    "?</h3>" +
    (watch.join("|") !== query.join("|") && query.length > 1 ? button("Show pair", "pair", "yes") : "") +
    "</div>" +
    '<div class="compare"><div><small>Before · ' +
    count(before) +
    "</small>" +
    answers(before) +
    "</div><div><small>" +
    (active ? "Now" : "After") +
    " · " +
    count(after) +
    "</small>" +
    answers(after) +
    "</div></div></div></div>" +
    '<div class="between"><span class="meta">' +
    (record.private
      ? "Only in " + escape($("profile").value)
      : "Common Crawl · " + escape(new URL(record.url).hostname) + " · Shared by both demo profiles") +
    "</span>" +
    (added.length ? button("Reset archive to " + data.initialCount, "reset", "all") : "") +
    "</div>";
  if ($("candidate"))
    $("candidate").onchange = (e) => {
      previewId = e.target.value;
      watch = null;
      extension();
      $("candidate").focus({ preventScroll: true });
    };
  if ($("next"))
    $("next").onclick = () => {
      lastAddition = null;
      watch = null;
      extension();
    };
}
function results(title, rows) {
  $("answer").hidden = false;
  $("answer").innerHTML =
    "<h2>" +
    escape(title) +
    "</h2>" +
    rows
      .map(
        ({ recipe: r, common, nutrient, value }) =>
          '<button class="result" data-open="' +
          escape(r.id) +
          '"><span>' +
          escape(r.title) +
          (r.private ? " · Mine" : "") +
          "</span><span>" +
          (nutrient
            ? unit(value, data.units[nutrient])
            : common
              ? escape(common.join(", "))
              : r.private
                ? "Saved here"
                : escape(new URL(r.url).hostname)) +
          "</span></button>",
      )
      .join("") +
    (!rows.length ? "<p>No matching records. The recipe below is still open.</p>" : "") +
    "<small>Based on listed ingredients only. Missing ingredients and cross-contact cannot be ruled out.</small>";
}
function lines(n, flip) {
  return (
    '<svg viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none">' +
    Array.from({ length: n }, (_, i) => {
      const y = ((i + 0.5) * 100) / n;
      return (
        '<path d="M0 ' +
        (flip ? y : 50) +
        " C45 " +
        (flip ? y : 50) +
        " 55 " +
        (flip ? 50 : y) +
        " 100 " +
        (flip ? 50 : y) +
        '" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke"/>'
      );
    }).join("") +
    "</svg>"
  );
}
function map() {
  const names = [...new Set(current.inputs.map((i) => i[0]))].sort(
    (a, b) => (graph.edges.get(b)?.size ?? 0) - (graph.edges.get(a)?.size ?? 0),
  );
  focus = names.includes(focus) ? focus : names[0];
  const linked = [...(graph.edges.get(focus) ?? [])]
    .filter((id) => id !== current.id)
    .map((id) => graph.byId.get(id));
  const buttons = names
    .map(
      (n) =>
        '<button aria-pressed="' +
        (n === focus) +
        '" data-focus="' +
        escape(n) +
        '">' +
        escape(n) +
        "</button>",
    )
    .join("");
  $("map").innerHTML =
    '<div class="node">' +
    escape(current.title) +
    "<small>" +
    names.length +
    " ingredients</small></div>" +
    lines(names.length, false) +
    "<div>" +
    buttons +
    "</div>" +
    '<svg preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">' +
    linked
      .map((r, i) => {
        const y = ((names.indexOf(focus) + 0.5) * 100) / names.length,
          z = ((i + 0.5) * 100) / linked.length;
        return (
          '<path d="M0 ' +
          y +
          " C50 " +
          y +
          " 50 " +
          z +
          " 100 " +
          z +
          '" stroke="currentColor" fill="none" vector-effect="non-scaling-stroke"/>'
        );
      })
      .join("") +
    "</svg><div>" +
    (linked.map((r) => button(r.title + (r.private ? " · Mine" : ""), "open", r.id, "neighbor")).join("") ||
      "<small>No other recipes list " + escape(focus) + ".</small>") +
    "</div>";
  $("connections").textContent = "Also using " + focus + " · " + linked.length;
}
function namesForExample() {
  return (
    [...graph.edges]
      .sort((a, b) => b[1].size - a[1].size)
      .find(([name]) => current.inputs.some(([n]) => name === n))?.[0] ?? ""
  );
}
function detail() {
  const r = current,
    source = r.source && graph.byId.get(r.source);
  const { rows, totals } = calculate(data, r, servings);
  const before = source ? calculate(data, source, servings).totals : null;
  const keys = [
    ...new Set(["Energy", "Protein", "Carbohydrate", "Fat", ...Object.keys(data.units)]),
  ].filter((k) => k in data.units);
  const totalText = (k) => unit(totals[k].value, data.units[k]);
  const coverage = totals.Energy;
  const draft = r.id === "draft";
  const origin = r.private
    ? draft
      ? "Private draft"
      : "My version"
    : "Common Crawl · " + r.hosts + " publisher hosts for this title";
  const facts = rows.map((row) => ({
    subject: r.title,
    relation: "contains",
    object: row.name,
    batch: [row.quantity, row.unit],
    gramsInPortion: row.portion,
    fdc: row.food?.fdc ?? null,
  }));
  $("detail").innerHTML =
    '<div class="between"><div><div class="eyebrow">' +
    escape(origin) +
    '</div><h2 class="dish">' +
    escape(r.title) +
    "</h2></div>" +
    (draft
      ? '<button class="solid" id="save">' +
        (personal.some((x) => normalize(x.title) === normalize(r.title))
          ? "Update my version"
          : "Save to my graph") +
        "</button>"
      : r.private
        ? button("Forget this version", "delete", r.id)
        : button("Find similar dishes", "similar", r.id)) +
    "</div>" +
    (r.description ? "<p>“" + escape(r.description) + "”</p>" : "") +
    (source
      ? '<p class="meta">Compared with ' + button(source.title + " · archive", "open", source.id) + "</p>"
      : "") +
    '<div class="between"><p class="meta">' +
    r.servings +
    " servings per batch" +
    (r.url
      ? ' · <a target="_blank" rel="noopener noreferrer" href="' +
        escape(r.url) +
        '">' +
        escape(new URL(r.url).hostname) +
        "</a>"
      : "") +
    '</p><label class="portion">Servings <input id="portions" type="number" min="0.01" step="any" value="' +
    servings +
    '"></label></div>' +
    '<div class="summary">' +
    keys
      .slice(0, 4)
      .map(
        (k) =>
          "<div><small>" +
          escape(k) +
          "</small><b>" +
          totalText(k) +
          "</b>" +
          (totals[k].complete ? "" : "<small>Partial</small>") +
          "</div>",
      )
      .join("") +
    "</div>" +
    '<p class="meta">' +
    coverage.known +
    " of " +
    rows.length +
    " ingredients counted for energy. " +
    (coverage.complete
      ? "Estimated from ingredient inputs."
      : "Known subtotal only. Check the missing weights below.") +
    " No cooking losses modeled.</p>" +
    (r.note || source?.note ? '<p class="meta">' + escape(r.note || source.note) + "</p>" : "") +
    '<section class="panel"><div class="between"><h2>Ingredient links</h2><span id="connections" class="meta"></span></div><div class="map" id="map"></div><small>Select an ingredient to follow its connections to other recipes.</small></section>' +
    "<section><h2>Portion breakdown</h2><table><thead><tr><th>Ingredient · batch</th><th>Portion</th><th>kcal</th><th>Protein (g)</th></tr></thead><tbody>" +
    rows
      .map(
        (x) =>
          "<tr><td>" +
          escape(x.name) +
          "<small>" +
          unit(x.quantity, x.unit) +
          "</small></td><td>" +
          unit(x.portion, "g") +
          "</td><td>" +
          fmt(x.values.Energy) +
          "</td><td>" +
          fmt(x.values.Protein) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></section>" +
    "<section><h2>" +
    (before ? "My version vs. archive" : "Nutrient estimates") +
    "</h2><table><thead><tr><th>Nutrient</th><th>Portion</th><th>" +
    (before ? "Archive" : "Counted") +
    "</th></tr></thead><tbody>" +
    keys
      .map(
        (k) =>
          "<tr><td>" +
          escape(k) +
          "</td><td>" +
          totalText(k) +
          (totals[k].complete ? "" : "*") +
          "</td><td>" +
          (before
            ? unit(before[k].value, data.units[k]) + (before[k].complete ? "" : "*")
            : totals[k].known + " / " + rows.length) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table><small>* Partial sum. Missing amounts or nutrients remain unknown.</small></section>" +
    '<details><summary>Food matches and source records</summary><p class="meta">USDA SR Legacy · April 2018. Generic matches and household weights are estimates. Volumes use food-specific measures. Greek yogurt uses a plain yogurt cup proxy.</p>' +
    rows
      .map(
        ({ name, food }) =>
          "<p>" +
          escape(name) +
          " · " +
          (food
            ? '<a rel="noopener noreferrer" target="_blank" href="https://fdc.nal.usda.gov/food-details/' +
              food.fdc +
              '/nutrients">' +
              escape(food.description) +
              " · " +
              food.fdc +
              "</a>"
            : "No reference") +
          "</p>",
      )
      .join("") +
    "</details>" +
    "<details><summary>Inspect the graph and interpretation</summary><pre>" +
    escape(
      JSON.stringify(
        { observation, release: data.release, record: r.id, source: r.source, servings, edges: facts },
        null,
        2,
      ),
    ) +
    "</pre></details>";
  map();
  $("portions").onchange = (e) => {
    const n = e.target.valueAsNumber;
    if (n > 0 && Number.isFinite(n)) {
      servings = n;
      detail();
    } else e.target.value = servings;
  };
  if (draft)
    $("save").onclick = () => {
      const saved = { ...r, id: crypto.randomUUID() };
      priorPersonal = personal;
      personal = [saved, ...personal.filter((x) => normalize(x.title) !== normalize(saved.title))];
      store($("profile").value, personal);
      clearAnswer();
      rebuild();
      scope = "both";
      open(saved);
      lastAddition = saved;
      watch = null;
      $("extension").hidden = false;
      $("expand").setAttribute("aria-expanded", "true");
      extension();
      $("extension").scrollIntoView({ block: "nearest" });
      $("status").textContent = "Saved in " + $("profile").value + " on this browser. Archive unchanged.";
    };
  const change = r.inputs.find((i) => i[1] > 0);
  const related = graph.related(r).find((x) => x.recipe.title !== r.title);
  const sample = [
    "Which dishes have " + namesForExample() + "?",
    "Which has the most protein?",
    ...(related ? ["What do " + r.title + " and " + related.recipe.title + " share?"] : []),
    ...(change ? ["My " + r.title + " uses half the " + change[0]] : []),
  ];
  $("examples").innerHTML = sample.map((q) => button(q, "ask", q, "query")).join("");
}
$("profile").onchange = selectProfile;
$("filter").oninput = library;
$("expand").onclick = () => {
  $("extension").hidden = !$("extension").hidden;
  $("expand").setAttribute("aria-expanded", String(!$("extension").hidden));
  extension();
};
let updating = false;
async function changeArchive(id) {
  if (updating) return;
  updating = true;
  const owner = $("profile").value;
  try {
    const replay =
      observation?.plan && ["rank", "search"].includes(observation.plan.intent) ? observation : null;
    clearAnswer();
    if (data.backend) {
      const response = await fetch("/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { add: id } : { reset: true }),
      });
      if (!response.ok) throw Error("Archive update failed.");
      const snapshot = await response.json();
      Object.assign(data, snapshot);
      added = snapshot.added;
    } else {
      added = id ? [...new Set([...added, id])] : [];
      store("snapshots", added);
    }
    rebuild(id);
    scope = "both";
    lastAddition = graph.byId.get(id) ?? null;
    if (!id) watch = null;
    extension();
    open(lastAddition ?? data.recipes[0]);
    if (replay && owner === $("profile").value) {
      try {
        const answer = interpret(data, graph, current, replay.question, replay.plan);
        observation = replay;
        results(answer.title, answer.rows);
        detail();
      } catch {
        $("answer").hidden = true;
      }
    }
    $("status").textContent =
      "Reference view updated. " +
      graph.recipes.length +
      " recipes connect to " +
      graph.edges.size +
      " distinct ingredients.";
  } catch (error) {
    const message = "Could not update the local archive. Reload to check its state.";
    $("status").textContent = message;
    $("delta").textContent = message;
    console.error(error);
  } finally {
    updating = false;
  }
}
document.addEventListener("click", (event) => {
  const b = event.target.closest("button");
  if (!b) return;
  const a = b.dataset;
  if (a.scope) {
    scope = a.scope;
    library();
  }
  if (a.watch || a.pair) {
    watch = a.watch ? [a.watch] : null;
    extension();
    [...$("extension").querySelectorAll("[data-watch]")]
      .find((b) => b.dataset.watch === a.watch)
      ?.focus({ preventScroll: true });
  }
  if (a.focus) {
    focus = a.focus;
    map();
    $("map").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
  }
  if (a.ask) {
    $("question").value = a.ask;
    $("ask").requestSubmit();
  }
  if (a.open) {
    clearAnswer();
    open(graph.byId.get(a.open));
    if (innerWidth < 761 || b.closest("#extension")) $("detail").scrollIntoView();
  }
  if (a.similar) {
    clearAnswer();
    results("Shared ingredients with " + current.title, graph.related(current));
  }
  if (a.add || a.reset) changeArchive(a.add);
  if (a.delete) {
    personal = personal.filter((x) => x.id !== a.delete);
    store($("profile").value, personal);
    selectProfile();
  }
});
$("ask").onsubmit = async (e) => {
  e.preventDefault();
  const question = $("question").value.trim();
  if (!question) return;
  clearAnswer();
  const token = request;
  $("ask").querySelector("button").disabled = true;
  $("status").textContent = "Reading your question locally…";
  try {
    let plan = literalPlan(graph, data, question);
    if (!plan) {
      const response = await fetch("/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipes: graph.recipes.map((r) => r.title),
          ingredients: [...new Set([...graph.edges.keys(), ...Object.keys(data.foods)])],
          nutrients: Object.keys(data.units),
          current: current.title,
          question,
        }),
      });
      if (!response.ok)
        throw Error("Local model unavailable. Start Ollama with " + model + " or use library search.");
      plan = await response.json();
    }
    if (request !== token) return;
    const result = interpret(data, graph, current, question, plan);
    observation = { question, plan };
    $("status").textContent = "";
    if (result.rows) {
      results(result.title, result.rows);
      detail();
    } else {
      open(result.recipe, result.servings);
      $("status").textContent =
        result.warnings?.join(" ") || "Check the recipe match and serving size below.";
    }
  } catch (error) {
    if (request !== token) return;
    $("status").textContent = error.message;
    results("Possible matches · choose one", suggestions(question));
  } finally {
    if (request === token) $("ask").querySelector("button").disabled = false;
  }
};
selectProfile();
route();
