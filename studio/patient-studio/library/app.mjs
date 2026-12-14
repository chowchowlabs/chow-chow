import { askFoodCompanion, foodChatSession, rememberFoodChat } from "./food-companion.mjs";
import { catalogRequest, calculateServing } from "./database-client.mjs";
import { extract, keys, names, updatePhrase, label } from "./facets.mjs";
import { searchCatalog, norm } from "./search.mjs";
import {
  roles,
  isSwap,
  swapRequest,
  foodRecipe,
  substituteOptions,
} from "./swaps.mjs";
import {
  newRecipe as readSourceRecipe,
  calculateRecipe,
  getUnits,
  ingredientAmount,
  findIngredient,
  recipeInflammation,
} from "../../web/inflammation/recipe-model.mjs";
import { potassiumByCode } from "../../web/inflammation/potassium-data.mjs";
import { factors } from "../../web/inflammation/catalog.mjs";
import { foodsByCode, catalog, registerReferenceFood } from "../../web/inflammation/model.mjs";
import {
  nutrientBreakdown,
  nutrientComponent,
} from "../../web/inflammation/recipe-nutrients.mjs";
import { mountNutrientGraph } from "./nutrient-graph.mjs";
import { bowl, sources, seeds, item } from "./recipes.mjs";

import samplePhoto from "../assets/chickpea-bowl.jpg";
import { renderIcons } from "./icons.mjs";
import { createDiscovery } from "./discovery.mjs";
import { libraryCatalogRecipe } from "./journal-adapter.mjs";
import { recipeHash } from "./recipe-route.mjs";
import { inflammationIntent, inflammationSource, requestedMethod } from "./inflammation-search.mjs";
import { recipeMethods } from "./recipe-method-model.mjs";
export function mountLibrary(root, host) {
  const main = root.querySelector("[data-main]");
  let dialog = root.querySelector("dialog");

  const clone = structuredClone,
    esc = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
  const fmt = (v, d = 1) =>
    Number(v)
      .toLocaleString("en-US", { maximumFractionDigits: d })
      .replace("-", "−");
  const signed = (v, d = 3) => (v > 0 ? "+" : "") + fmt(v, d);
  const icon = (name) =>
    '<i aria-hidden="true" data-lucide="' + name + '"></i>';
  const btn = (text, act, kind = "av-btn", value = "", glyph = "") =>
    `<button type="button" class="${kind}" data-act="${act}" data-v="${esc(value)}">${glyph ? icon(glyph) : ""}${esc(text)}</button>`;
  const row = (title, desc, act, val, glyph) =>
    `<button type="button" class="av-item" data-act="${act}" data-v="${esc(val)}">${glyph ? `<span class="av-iconbox">${icon(glyph)}</span>` : ""}<span><strong>${esc(title)}</strong><small>${esc(desc)}</small></span>${icon("chevron-right")}</button>`;
  const announce = (t) => {
    root.querySelector(".av-announce").textContent = t;
  };
  let saved = Object.fromEntries(host.recipes.map((r) => [r.id, r])),
    bookmarks = host.preferences.bookmarks || [],
    scope = host.preferences.scope || "all",
    query = "",
    screen = "library",
    currentId = "bowl",
    portion = 1,
    step = 0,
    checks = new Set(),
    draft = null,
    editorFrom = "",
    pickerIndex = -1,
    foodQuery = "",
    selectedFood = 0,
    foodBack = "",
    assistantQuestion = "",
    assistantReply = null,
    change = null,
    notice = "";
  let recipeRoute, recipeReturn, recipeBackLabel, recipeStatus, recipeSection, request;
  let activeLog = null;
  let questions = [];
  let questionPending = false;
  const referenceRecipes = new Map();
  const catalogFavorites = {...host.preferences.catalogFavorites};
  const collection = host.starters || seeds;
  const all = () => [
    ...Object.values(saved),
    ...collection.filter((r) => !saved[r.id]),
  ];
  const get = (id = currentId) => referenceRecipes.get(id) || all().find((x) => x.id === id);
  const id = () =>
    "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const isMine = (r) => !!saved[r.id] || bookmarks.includes(r.id);
  const isOriginal = (r) => referenceRecipes.has(r.id) || collection.some((s) => s.id === r.id);
  const ids = factors.map((f) => f[0]).concat([1092]);
  const components = ids
    .map(nutrientComponent)
    .sort((a, b) => a.name.localeCompare(b.name));
  const analyze = (r, n = 1) => calculateRecipe({ ...r, servings: n });
  const nutrient = (r, a, k) =>
    nutrientBreakdown(r.ingredients, a.partsByRow, k);
  const ready = (r) => !!analyze(r).ready;
  const number = (r, a, k) => nutrient(r, a, k).total;
  const metric = (r, a, k, d = 1) => {
    const n = nutrient(r, a, k);
    return n.total == null
      ? "Unknown"
      : fmt(n.total, d) +
          " " +
          n.component.unit +
          (n.missing ? " (partial)" : "");
  };
  const smallMeta = (r) => [r.kind, r.time].filter(Boolean).join(" · ");
  const titleBlock = (heading, meta = "") =>
    `<div class="av-heading-meta">${meta ? `<div class="av-kicker">${esc(meta)}</div>` : ""}<h1>${esc(heading)}</h1></div>`;
  const back = (to, label) => btn(label, to, "av-back", "", "arrow-left");
  const link = (url, label) =>
    /^https:\/\//i.test(url)
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`
      : esc(label);
  const empty = (a, b) =>
    `<div class="av-note"><strong>${esc(a)}</strong><br>${esc(b)}</div>`;
  const photoFor = (r) => r.image || (r.photo ? samplePhoto : null);
  function persist() {
    host.savePreferences({ bookmarks, catalogFavorites, scope, recents });
  }
  function recipeList(rs) {
    return rs
      .map((r) =>
        row(
          r.title,
          [r.origin, smallMeta(r), r.draft ? "Draft" : ""]
            .filter(Boolean)
            .join(" · "),
          "recipe",
          r.id,
          r.draft ? "pencil-line" : r.source ? "book-open" : "notebook-pen",
        ),
      )
      .join("");
  }
  function foodMatches(q) {
    return q.trim()
      ? findIngredient(q.trim(), 14)
      : [41302080, 57602100, 56205018, 11411410, 41305020, 82104000];
  }
  let expanded = false,
    foodLimit = 3,
    currentSwap = null,
    swapTarget = 0,
    swapCandidate = 0,
    swapFrom = "library",
    swapQuestion = "",
    swapSpecified = null;
  let recents = host.preferences.recents || [];
  function viewed(r) {
    recents = [r.id, ...recents.filter((v) => v !== r.id)].slice(0, 8);
  }
  const exampleQuestion = "What can I use instead of rice in my chickpea bowl?";
  function heading(s) {
    return '<h2 class="av-listhead">' + esc(s) + "</h2>";
  }
  function section(s, html) {
    return (
      '<section class="av-searchsection">' + heading(s) + html + "</section>"
    );
  }
  function recentRow(r) {
    const img = photoFor(r);
    return `<button class="av-recent" data-act="recipe" data-v="${esc(r.id)}">${img ? `<img src="${esc(img)}" alt="">` : ""}<span><strong>${esc(r.title)}</strong><small>${esc([r.kind, r.time].filter(Boolean).join(" · "))}</small></span>${icon("chevron-right")}</button>`;
  }
  function recipesFound(rs, intent) {
    return rs
      .map((o) => {
        const r = o.r;
        const meta = [r.kind, r.time, r.origin];
        if (intent.low && Number.isFinite(o.rank))
          meta.push("Index " + fmt(o.rank));
        if (o.protein != null)
          meta.push(fmt(o.protein) + " g protein / serving");
        if (o.fiber != null) meta.push(fmt(o.fiber) + " g fiber / serving");
        if (o.energy != null) meta.push(fmt(o.energy, 0) + " kcal / serving");
        if (intent.high)
          meta.push(
            fmt(o.nutrient) +
              " g " +
              (intent.sortK === 1003 ? "protein" : "fiber") +
              " per serving",
          );
        return row(r.title, meta.filter(Boolean).join(" · "), "recipe", r.id);
      })
      .join("");
  }
  let filterStart = "",
    filterPending = "",
    focusFacet = "",
    canSuggest = null;
  const demoFilter = "Vegetarian lunch under 20 minutes";
  function activeEntries(q) {
    const { vals } = extract(q);
    const swap = isSwap(q);
    return Object.entries(vals)
      .filter(
        ([key]) =>
          !swap ||
          ["diet", "exclude", "dairy", "gluten", "keepProtein"].includes(key),
      )
      .sort(([a], [b]) => keys.indexOf(a) - keys.indexOf(b));
  }
  function chips(q) {
    const entries = activeEntries(q);
    if (!entries.length) return "";
    return `<div class="rf-chips" aria-label="Applied search filters">${entries
      .slice(0, 3)
      .map(
        ([k, v]) =>
          `<span class="rf-chip"><button type="button" data-act="filters" data-v="${k}" aria-label="Edit ${esc(label(k, v))}">${esc(label(k, v))}</button><button type="button" aria-label="Remove ${esc(label(k, v))}" data-act="unfilter" data-v="${k}">${icon("x")}</button></span>`,
      )
      .join(
        "",
      )}${entries.length > 3 ? btn("+" + (entries.length - 3) + " more", "filters", "av-quiet") : ""}</div>`;
  }
  function countFor(q) {
    if (isSwap(q)) {
      const req = swapRequest(
        extract(q).rest,
        all().filter((r) => scope !== "mine" || isMine(r)),
      );
      if (!req.code || req.missingInRecipe || req.unmatchedRecipe) return null;
      if (scope === "mine" && !req.recipe) return null;
      const r = req.recipe || foodRecipe(req.code),
        idx = r.ingredients.findIndex((it) => it.code === req.code);
      return {
        n: substituteOptions(r, idx, q, req.replacement).options.length,
        type: "swap",
      };
    }
    if (!q.trim())
      return {
        n: all().filter((r) => scope !== "mine" || isMine(r)).length,
        type: "recipe",
      };
    const res = searchCatalog(q, all(), isMine, scope === "mine");
    const n = res.recipes.length + res.ingredients.length;
    return {
      n,
      type: res.ingredients.length
        ? res.recipes.length
          ? "match"
          : "ingredient"
        : "recipe",
    };
  }
  function countLabel(c) {
    if (!c) return "Show results";
    return (
      "Show " +
      fmt(c.n, 0) +
      " " +
      c.type +
      (c.n === 1 ? "" : c.type === "match" ? "es" : "s")
    );
  }
  function suggestion(q, res) {
    canSuggest = null;
    const v = extract(q).vals,
      n = res.recipes.length;
    if (
      n === 0 &&
      res.ingredients.length === 0 &&
      v.time &&
      ["up to", "under"].includes(v.time.op)
    ) {
      // Try changing just the time. Keep every other condition.
      for (const m of [10, 15, 20, 30, 45, 60]) {
        if (m < v.time.n || (m === v.time.n && v.time.op === "up to")) continue;
        const next = updatePhrase(q, "time", { op: "up to", n: m }),
          c = countFor(next);
        if (c?.n) {
          canSuggest = next;
          return btn(
            "Allow " +
              m +
              " min · " +
              c.n +
              " " +
              (c.n === 1 ? "match" : "matches"),
            "suggest-change",
            "rf-suggestion",
            "",
            "clock",
          );
        }
      }
    }
    if (n > 1 && !v.time) {
      const next = updatePhrase(q, "time", { op: "up to", n: 20 }),
        c = countFor(next);
      if (c?.n > 0 && c.n < n) {
        canSuggest = next;
        return btn(
          "Ready in 20 min · " + c.n + " " + (c.n === 1 ? "recipe" : "recipes"),
          "suggest-change",
          "rf-suggestion",
          "",
          "sliders-horizontal",
        );
      }
    }
    return "";
  }
  function choose(k, title, options, v) {
    return `<label class="av-field rf-field">${esc(title)}<select data-filter="${k}">${options.map(([val, txt]) => `<option value="${esc(val)}" ${(v || "") === val ? "selected" : ""}>${esc(txt)}</option>`).join("")}</select></label>`;
  }
  const comparisonLabels = {
    under: "Under",
    "up to": "Up to",
    over: "Over",
    "at least": "At least",
  };
  function quant(k, v, def, unit) {
    const opts = Object.entries(comparisonLabels);
    return `<fieldset class="rf-quantity"><legend>${names[k]} <small>${unit}</small></legend><div><select aria-label="${names[k]} comparison" data-op="${k}">${opts.map(([val, txt]) => `<option value="${val}" ${(v?.op || def) === val ? "selected" : ""}>${txt}</option>`).join("")}</select><input aria-label="${names[k]} value" data-filter="${k}" type="number" min="0" step="any" placeholder="Any" value="${v?.n ?? ""}"></div></fieldset>`;
  }
  function filtersScreen() {
    const q = filterPending,
      { vals: v } = extract(q),
      swap = isSwap(filterStart);
    const diet = choose(
      "diet",
      swap ? "Replacement eating pattern" : "Eating pattern",
      [
        ["", "Any"],
        ["vegetarian", "Vegetarian"],
        ["vegan", "Vegan"],
      ],
      v.diet,
    );
    const exclude = `<label class="av-field rf-field">Exclude named ingredients<input data-filter="exclude" value="${esc(v.exclude?.join(", ") || "")}" maxlength="100" placeholder="e.g. milk, onions"></label>`;
    const check = (k, s) =>
      `<label class="rf-check"><input type="checkbox" data-filter="${k}" ${v[k] ? "checked" : ""}>${s}</label>`;
    const nutrition =
      ["energy", "protein", "fiber"].includes(focusFacet) ||
      !!(v.protein || v.fiber || v.energy);
    const ingredients =
      ["exclude", "dairy", "gluten"].includes(focusFacet) ||
      !!(v.exclude || v.gluten || v.dairy);
    const foodFilters = `<div class="rf-grid">${choose(
      "meal",
      "Meal",
      [
        ["", "Any"],
        ["breakfast", "Breakfast"],
        ["lunch", "Lunch"],
        ["dinner", "Dinner"],
        ["main", "Lunch or dinner"],
        ["drink", "Drink"],
        ["snack", "Snack"],
      ],
      v.meal,
    )}${quant("time", v.time, "up to", "min")}${diet}${choose(
      "sort",
      "Sort by",
      [
        ["", "Best match"],
        ["index", "Lower index first"],
        ["protein", "Higher protein first"],
        ["fiber", "Higher fiber first"],
      ],
      v.sort,
    )}</div>
 <details class="rf-detail" ${nutrition ? "open" : ""}><summary>Nutrition per serving</summary><div class="rf-grid">${quant("protein", v.protein, "at least", "g")}${quant("fiber", v.fiber, "at least", "g")}${quant("energy", v.energy, "up to", "kcal")}</div></details>`;
    const ingredientFields = `<div class="av-stack">${exclude}<div class="av-row">${check("dairy", "Exclude dairy")}${check("gluten", "Exclude gluten ingredients")}</div><small>Matches the recorded ingredient names.</small></div>`;
    return `<div class="av-library-head"><h1>Filters</h1>${btn("Cancel", "filter-cancel", "av-quiet", "", "x")}</div>
 ${filterStart ? `<p class="rf-original">“${esc(filterStart)}”</p>` : ""}
 <small role="status" data-words-feedback></small>
 ${
   swap
     ? `<div class="av-stack">${diet}${ingredientFields}${check("keepProtein", "Keep or increase protein")}</div>`
     : foodFilters +
       `<details class="rf-detail" ${ingredients ? "open" : ""}><summary>Ingredients to exclude</summary>${ingredientFields}</details><details class="rf-detail" ${focusFacet === "source" || v.source ? "open" : ""}><summary>Recipe source</summary>${choose(
         "source",
         "Source",
         [
           ["", "All sources"],
           ["hero", "Food Hero"],
           ["kitchen", "My kitchen"],
         ],
         v.source,
       )}</details>`
 }
 <div class="av-spread rf-footer">${btn("Clear filters", "filter-clear", "av-quiet")}<button type="button" class="av-btn av-primary" data-act="filter-apply" data-count>${countLabel(countFor(filterPending))}</button></div>`;
  }
  function openFilters(k = "") {
    filterStart = query;
    filterPending = query;
    focusFacet = k;
    go("filters");
    if (k)
      main
        .querySelector('[data-filter="' + k + '"]')
        ?.focus({ preventScroll: true });
    else
      main
        .querySelector("[data-act=filter-cancel]")
        ?.focus({ preventScroll: true });
  }
  function pendingValue(el) {
    const k = el.dataset.filter || el.dataset.op;
    const field = main.querySelector('[data-filter="' + k + '"]');
    if (!field) return;
    const comp = main.querySelector('[data-op="' + k + '"]');
    let v = field.value;
    if (comp) {
      if (!field.validity.valid) {
        main.querySelector("[data-count]").disabled = true;
        return;
      }
      v =
        field.value !== "" ? { op: comp.value, n: Number(field.value) } : null;
    } else if (field.type === "checkbox") v = field.checked || null;
    else if (k === "exclude") {
      v = v
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      if (!v.length) v = null;
    }
    filterPending = updatePhrase(filterPending, k, v);
    const apply = main.querySelector("[data-count]");
    apply.disabled = !!main.querySelector("input:invalid");
    apply.textContent = countLabel(countFor(filterPending));
  }
  function commitQuery(q, browse = false) {
    query = q;
    foodLimit = 3;
    expanded = browse;
    go("library");
    host.focusDiscoveryComposer();
    announce("Search results updated.");
  }

  async function interpretSearch(question) {
    const target = main.querySelector("[data-interpretation]");
    if (!target || !host.onlineRecipes || question.trim().split(/\s+/).length < 4) return;
    target.textContent = "Interpreting search…";
    try {
      const result = await catalogRequest("interpret", {question});
      if (!target.isConnected || query !== question) return;
      target.innerHTML = result.query.toLowerCase() === question.toLowerCase() ? "" :
        btn("Search for “" + result.query + "”", "interpreted-search", "av-quiet", result.query);
    } catch {
      if (target.isConnected) target.textContent = "";
    }
  }
  function queryResults() {
    return (
      '<div data-interpretation aria-live="polite"></div>' + localResults() +
      (host.onlineRecipes &&
      scope !== "mine" &&
      query.trim() &&
      !isSwap(query) &&
      !Object.keys(extract(query).vals).length &&
      !/\bmy (?:saved |own )?recipes?\b/i.test(query)
        ? "<div data-database-foods></div>"
        : "")
    );
  }
  function localResults() {
    const q = query.trim(),
      mine = scope === "mine";
    if (!q) {
      if (!discovery) return '<div class="local-recipe-cards">' + all().filter(r => !mine || isMine(r)).map(recentRow).join("") + "</div>";
      if (mine || expanded) {
        const rs = all().filter((r) => !mine || isMine(r));
        return section(
          mine ? "Saved and created by you" : "All recipes",
          recipeList(rs),
        );
      }
      const r = recents.map(get).find(Boolean) || bowl;
      return `<div class="av-recentsection"><div class="av-spread">${heading(recents.length ? "Recently opened" : "From the library")}${btn("Browse recipes", "browse", "av-quiet", "", "arrow-right")}</div>${recentRow(r)}</div>`;
    }
    if (isSwap(q)) return querySwap(q);
    const found = searchCatalog(q, all(), isMine, mine),
      parts = [],
      tip = suggestion(q, found);
    if (found.recipes.length)
      parts.push(section("Recipes", !discovery ? '<div class="local-recipe-cards">' + found.recipes.map(hit => recentRow(hit.r)).join("") + "</div>" : recipesFound(found.recipes, found.intent)));
    if (found.ingredients.length) {
      const rs = found.ingredients
        .slice(0, foodLimit)
        .map((o) => row(o.f.name, "USDA · " + o.f.code, "food", o.f.code))
        .join("");
      parts.push(
        section(
          "Ingredients",
          rs +
            (found.ingredients.length > foodLimit
              ? btn(
                  "More ingredient matches",
                  "morefoods",
                  "av-quiet",
                  "",
                  "chevron-down",
                )
              : ""),
        ),
      );
    }
    const external =
      host.onlineRecipes && !found.mine && !Object.keys(extract(q).vals).length
        ? btn(
            "Search Food Hero for more recipes",
            "source-search",
            "av-quiet",
            "",
            "search",
          ) + '<div data-source-results aria-live="polite"></div>'
        : "";
    if (!parts.length)
      return (
        empty(
          found.mine ? "No matches in your recipes" : "No matches found",
          found.mine
            ? "Clear My recipes to search the whole library."
            : "Try a different ingredient, a shorter description or a wider time limit.",
        ) +
        tip +
        external
      );
    return parts.join("") + tip + external;
  }
  function library() {
    const mine = scope === "mine" || /\bmy (?:saved )?recipes\b/i.test(query);
    return `${discovery ? back("favorites", "Back to Favorites") + titleBlock("My kitchen & USDA") : libraryNav("discover")}
 <div class="av-searcharea"><div class="rf-tools"><button class="av-scope" aria-pressed="${mine}" data-act="mine" type="button">${icon(mine ? "check" : "bookmark")}My recipes</button><button class="rf-button" data-act="filters" type="button">${icon("sliders-horizontal")}Filters</button></div>
 <div data-active-filters>${chips(query)}</div><div class="rf-choices" data-search-example ${query ? "hidden" : ""}><button data-act="example" class="av-example">${icon("sparkles")}Find a swap for rice ${icon("arrow-up-right")}</button><button class="av-example" data-act="filter-demo">Try a lunch search ${icon("arrow-up-right")}</button></div></div>
 <div class="av-results" data-results>${queryResults()}</div>`;
  }
  function libraryNav(active) {
    const tabs = [
      ["discover", "Discover", "search"],
      ["favorites", "Favorites", "bookmark"],
      ["new", "Create recipe", "plus"],
    ];
    return `<header class="av-library-nav"><h1>Library</h1><nav class="view-switch" aria-label="Library sections">${tabs.map(([action, name, glyph]) => `<button type="button" data-act="${action}"${action === active ? ' aria-current="page"' : ""}>${icon(glyph)}${name}</button>`).join("")}</nav></header>`;
  }
  let favoriteQuery = "", favoritePending = false, favoriteNote;
  const favoriteDetails = new Map();
  async function searchFavorites(text) {
    favoriteQuery = text.trim();
    favoriteNote = null;
    if (favoriteQuery) {
      const missing = Object.keys(catalogFavorites).filter(key => !favoriteDetails.has(key));
      favoritePending = true;
      syncSceneComposer();
      // Older bookmarks contain only a title. Load their ingredients and times on demand.
      for (let i = 0; i < missing.length; i += 4) {
        await Promise.all(missing.slice(i, i + 4).map(async key => {
          try {
            const recipe = await discovery.loadRecipe(key);
            if (recipe) favoriteDetails.set(key, libraryCatalogRecipe(recipe));
          } catch {
            favoriteNote = {text: "Some saved recipes could only be searched by title."};
          }
        }));
      }
      favoritePending = false;
    }
    if (screen === "favorites" && root.isConnected) draw(false);
  }
  function favoritesScreen() {
    const catalogRecipes = Object.entries(catalogFavorites).map(([key, title]) =>
      favoriteDetails.get(key) || {id: "catalog:" + key, catalogId: key, title, ingredients: [], steps: [], origin: "Recipe catalog"});
    const books = collection.filter(r => bookmarks.includes(r.id) && !Object.hasOwn(catalogFavorites, r.id));
    const owned = Object.values(saved);
    const matches = favoriteQuery && new Set(searchCatalog(favoriteQuery, [...catalogRecipes, ...books, ...owned], () => true, true).recipes.map(hit => hit.r.id));
    const visible = rs => matches ? rs.filter(r => matches.has(r.id)) : rs;
    const favorites = visible(catalogRecipes).map(r => row(r.title, "Recipe catalog", "catalog-favorite", r.catalogId, "bookmark")).join("") +
      recipeList(visible(books));
    const mine = recipeList(visible(owned));
    const search = favoriteQuery ? btn(favoriteQuery + " ×", "clear-favorite-search", "av-quiet") : "";
    return search + (favoriteQuery && !favorites && !mine ? empty("No matching saved recipes", "Try another search or clear the filter.") :
      (favorites || !favoriteQuery ? section("Saved recipes", favorites || empty("No favorites yet", "Save a recipe from Discover to find it here.")) : "") +
      (mine || !favoriteQuery ? section("My recipes", mine || empty("No recipes created yet", "Start with a recipe you cook at home.")) : "")) +
      (discovery ? btn("My kitchen & USDA", "personal-library", "av-quiet", "", "search") : "");
  }
  function querySwap(q) {
    const mine = scope === "mine" || /\bmy (?:saved )?recipes\b/i.test(q),
      rs = all().filter((r) => !mine || isMine(r));
    const req = swapRequest(extract(q).rest, rs);
    if (req.unmatchedRecipe)
      return empty(
        "Which recipe did you mean?",
        "Try the recipe title, or ask for the ingredient swap on its own.",
      );
    if (req.missingInRecipe)
      return section(
        "Choose the ingredient",
        row(
          req.recipe.title,
          "Open the ingredient list to select a swap.",
          "recipe",
          req.recipe.id,
        ),
      );
    if (!req.code)
      return `<div class="av-stack">${heading("Which ingredient would you like to replace?")}<p class="av-small">Try rice, chickpeas, butter or yogurt. Each suggestion compares foods with a similar use in the kitchen.</p>${rs
        .slice(0, 3)
        .map((r) =>
          row(
            r.title,
            "Choose an ingredient from this recipe",
            "startswap",
            r.id,
          ),
        )
        .join("")}</div>`;
    if (mine && !req.recipe) {
      const recipes = rs.filter((r) =>
        r.ingredients.some(
          (it) =>
            it.code === req.code ||
            roles.get(it.code)?.aliases.includes(norm(req.selectedText)),
        ),
      );
      return recipes.length
        ? section(
            "Choose a saved recipe",
            recipes
              .map((r) =>
                row(
                  r.title,
                  "Compare the swap in this recipe",
                  "scope-swap",
                  r.id + ":" + req.code,
                ),
              )
              .join(""),
          )
        : empty(
            "No saved recipe uses that ingredient",
            "Clear My recipes to compare ingredients on their own.",
          );
    }
    const r = req.recipe || foodRecipe(req.code),
      i = r.ingredients.findIndex((it) => it.code === req.code);
    const outcome = substituteOptions(r, i, q, req.replacement);
    if (!outcome.options.length)
      return `<div class="av-stack">${heading("Lower-index substitutes")}${empty("No qualifying swap found", outcome.reason)}</div>`;
    const best = outcome.options[0];
    return section(
      "Suggested substitute",
      compactSwap(best, req.recipe) +
        `<div>${btn(req.recipe ? "Compare in recipe" : "Compare ingredients", "open-query-swap", "av-btn av-primary", "", "arrow-right")}</div>`,
    );
  }
  function compactSwap(opt, inRecipe) {
    const subtitle = inRecipe ? "Recipe index" : "Ingredient index";
    return `<div class="av-swapanswer"><h3>${esc(opt.candidate.name)} <span>in place of</span> ${esc(opt.original.name.toLowerCase())}</h3>
 <p class="av-small">${esc(opt.original.tip)}</p><div class="av-scorerow"><span>${subtitle} <small>/ 100</small></span><strong>${fmt(opt.before.index.rank)} ${icon("arrow-right")} ${fmt(opt.after.index.rank)}</strong></div><p class="av-small">${inRecipe ? esc(inRecipe.title) + " · " + fmt(opt.grams) + " g replaced in the batch" : "Equal weight · 100 g of each ingredient"}</p></div>`;
  }
  function startSwap(r, code, from, q = "", specific = null) {
    currentSwap = r?.id || null;
    swapQuestion = q;
    swapFrom = from;
    swapSpecified = specific;
    swapCandidate = 0;
    if (r) {
      currentId = r.id;
      const exact = r.ingredients.findIndex((it) => it.code === code);
      let i = exact;
      if (i < 0 && code) {
        const f = roles.get(code);
        i = r.ingredients.findIndex(
          (it) => f && roles.get(it.code)?.family === f.family,
        );
      }
      if (i < 0)
        i = r.ingredients.findIndex(
          (it, idx) =>
            roles.has(it.code) &&
            substituteOptions(r, idx, q, specific).options.length,
        );
      if (i < 0) i = 0;
      swapTarget = i;
    } else swapTarget = code;
    go("swap");
  }
  function getSwap() {
    const r = currentSwap ? get(currentSwap) : foodRecipe(swapTarget),
      i = currentSwap ? swapTarget : 0;
    const result = substituteOptions(r, i, swapQuestion, swapSpecified);
    const choice =
      result.options.find((o) => o.candidate.code === swapCandidate) ||
      result.options[0];
    return { r, i, result, choice };
  }
  function swapScreen() {
    const { r, result, choice } = getSwap(),
      inRecipe = !!currentSwap;
    const candidates = inRecipe
      ? r.ingredients.map((it, i) => [i, it.name])
      : [...roles.values()]
          .filter((f) => f.family === roles.get(swapTarget)?.family)
          .map((f) => [f.code, f.name]);
    const targetSelect = `<label class="av-field">Replace<select data-field="swap-target">${candidates.map(([v, n]) => `<option value="${v}" ${v === swapTarget ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
    const newSelect = choice
      ? `<label class="av-field">With<select data-field="swap-candidate">${result.options.map((o) => `<option value="${o.candidate.code}" ${o === choice ? "selected" : ""}>${esc(o.candidate.name)}</option>`).join("")}</select></label>`
      : "";
    let content = "";
    if (choice) {
      const before = choice.before,
        after = choice.after;
      const rs = inRecipe
        ? []
        : all().filter((r) =>
            r.ingredients.some((it) => it.code === swapTarget),
          );
      content = `<p class="av-small">${esc(choice.original.tip)} ${inRecipe ? fmt(choice.grams) + " g in the batch · " + fmt(r.yield) + " servings." : "Comparing 100 g of each ingredient."}</p>
  <div class="av-scorerow"><span>${inRecipe ? "Recipe" : "Ingredient"} index <small>/ 100</small></span><strong>${fmt(before.index.rank)} ${icon("arrow-right")} ${fmt(after.index.rank)}</strong></div>
  <details class="av-details"><summary>Nutrition and calculation</summary><table class="av-table"><caption class="av-small">${inRecipe ? "Per serving" : "Per 100 g"}</caption><thead><tr><th>Measure</th><th>Original</th><th>With swap</th></tr></thead><tbody>${[
    [1008, "Energy"],
    [1003, "Protein"],
    [1079, "Fiber"],
  ]
    .map(
      ([k, n]) =>
        `<tr><td>${n}</td><td>${metric(r, before, k)}</td><td>${metric(choice.recipe, after, k)}</td></tr>`,
    )
    .join(
      "",
    )}<tr><td>Raw FII points</td><td>${signed(before.index.portionRaw)}</td><td>${signed(after.index.portionRaw)}</td></tr></tbody></table><p class="av-small">Index values are equal-weight percentiles among Chow Chow’s reference foods. A lower value means lower modeled dietary inflammatory potential. Food codes ${choice.original.code} and ${choice.candidate.code}.</p></details>
  ${
    inRecipe
      ? `<div>${btn("Review my version", "review-swap", "av-btn av-primary", "", "pencil")}${host.onlineRecipes ? btn("Ask Chow Chow about this swap", "explain-swap", "av-quiet", "", "sparkles") : ""}</div>`
      : rs.length
        ? section(
            "Try this in a recipe",
            rs
              .slice(0, 3)
              .map((rec) =>
                row(rec.title, "Recalculate for this dish", "try-in", rec.id),
              )
              .join(""),
          )
        : ""
  }`;
    } else content = empty("No qualifying swap found", result.reason);
    return (
      back(
        "swap-back",
        swapFrom === "detail"
          ? "Back to recipe"
          : swapFrom === "food"
            ? "Back to ingredient"
            : "Back to search",
      ) +
      titleBlock(
        "Find a lower-index swap",
        inRecipe ? r.title : "Ingredient comparison",
      ) +
      `<div class="av-swapfields">${targetSelect}${newSelect}</div>` +
      content
    );
  }
  let catalogTimer;
  function moreFoods(q, selecting) {
    const output = main.querySelector("[data-database-foods]");
    clearTimeout(catalogTimer);
    if (!output || q.trim().length < 2) return;
    catalogTimer = setTimeout(async () => {
      if (!selecting) {
        const src = main.querySelector("[data-source-results]");
        if (src) {
          fetch("/api/recipes/search?" + new URLSearchParams({q})).then(r => r.ok ? r.json() : null).then(data => {
            if (!src.isConnected || src.textContent || !data?.recipes?.length) return;
            src.innerHTML = section("Food Hero recipes", data.recipes.slice(0,3).map(r =>
              row(r.title, "Food Hero", "source-open", r.slug)).join(""));
            icons();
          }).catch(() => {});
        }
      }
      try {
        const { foods } = await catalogRequest(
          "foods?q=" + encodeURIComponent(q),
        );
        if (!output.isConnected) return;
        output.innerHTML = foods.length
          ? section(
              "Food database",
              foods
                .map((f) =>
                  row(
                    f.name,
                    f.fdc_id
                      ? [f.brand_name || f.brand_owner, "FDC " + f.fdc_id]
                          .filter(Boolean)
                          .join(" · ")
                      : f.catalog_id ? "Food database" : "Published reference · " + f.code,
                    selecting ? "pick-database" : "inspect-database",
                    f.catalog_id ? "catalog/" + f.catalog_id : f.fdc_id ? "fdc/" + f.fdc_id : "ref/" + f.code,
                  ),
                )
                .join(""),
            )
          : "";
      } catch {
        if (output.isConnected)
          output.textContent = "The food database is unavailable.";
      }
    }, 220);
  }
  let inspected, inspectedMethod, inspectedReturn;
  const nutrientRequests = new Map();
  function databaseFood() {
    const f = inspected;
    const measures =
      f.measurements ||
      Object.entries(f.nutrients || {}).map(([id, amount]) => ({
        name: nutrientComponent(+id)?.name || "Nutrient " + id,
        amount,
        unit: nutrientComponent(+id)?.unit || "",
      }));
    return (
      back(inspectedReturn === "detail" ? "detail" : "library", inspectedReturn === "detail" ? "Back to recipe" : discovery?.hasRankedResults() ? "Back to results" : "Back to library") +
      titleBlock(
        f.name,
        f.fdc_id
          ? "FoodData Central · " + f.fdc_id
          : f.catalog_id ? "Food database" : "Published reference · " + f.code,
      ) +
      [
        f.brand_name || f.brand_owner,
        f.package_weight,
        f.household_serving_fulltext,
        f.gtin_upc,
      ]
        .filter(Boolean)
        .map((v) => "<p>" + esc(v) + "</p>")
        .join("") +
      (f.ingredients
        ? "<details><summary>Package ingredients</summary><p>" +
          esc(f.ingredients) +
          "</p></details>"
        : "") +
      (Number.isFinite(f.percentile) ? `<section class="av-chart-panel" aria-label="Food Inflammation Index">
        <h3>Food Inflammation Index</h3><p><strong>${fmt(f.percentile)} / 100</strong> · percentile among reference foods</p>
        <meter min="0" max="100" value="${f.percentile}" aria-label="Food Inflammation Index percentile"></meter>
        <div class="av-chart-scale"><span>Lower percentile</span><span>Higher percentile</span></div>
        <p class="av-small">${signed(f.raw)} raw points per 100 g · ${f.published_raw == null ? "Calculated from reference composition" : "Published food coefficient"}</p>
        <p>${link(inflammationSource.url, inflammationSource.title)}</p>${btn("Explore inflammation methods", "food-methods", "av-btn", inspectedMethod || "fii")}</section>` : "") +
      heading("Nutrients per 100 g") +
      measures
        .map(
          (n) =>
            '<div class="av-line"><span>' +
            esc(n.name) +
            "</span><span>" +
            esc(n.amount) +
            " " +
            esc(n.unit) +
            "</span></div>",
        )
        .join("")
    );
  }
  async function databaseFoodAction(key, selecting, button, method) {
    button.disabled = true;
    try {
      const food = await catalogRequest("food/" + key);
      if (!button.isConnected) return;
      if (!selecting) {
        if (button.dataset.act === "open-food-citation" && food.recipe_ref) {
          host.openRecipe({type: "catalog", id: food.recipe_ref});
          return;
        }
        inspected = food;
        inspectedMethod = method;
        inspectedReturn = screen;
        if (screen === "detail") recipeSection = button.closest("[data-recipe-section]")?.dataset.recipeSection || "";
        if (food.kind === "ref") registerReferenceFood(food);
        go("database-food");
        return;
      }
      const previous = pickerIndex < 0 ? null : draft.ingredients[pickerIndex];
      const ingredient = {
        name: food.name,
        amount: previous ? (ingredientAmount(previous).grams ?? "") : "",
        unit: "g",
        ...(food.catalog_id ? {catalogId:food.catalog_id, catalogRevision:food.revision} : {}),
        ...(food.fdc_id
          ? {
              fdcId: Number(food.fdc_id),
              labelGrams:
                /^(g|grm|grams?)$/i.test(food.serving_size_unit) &&
                Number(food.serving_size) > 0
                  ? Number(food.serving_size)
                  : null,
            }
          : food.catalog_id ? {} : foodsByCode.has(+food.code)
            ? { code: +food.code }
            : { referenceCode: +food.code }),
      };
      if (pickerIndex < 0) draft.ingredients.push(ingredient);
      else draft.ingredients[pickerIndex] = ingredient;
      go("editor");
    } catch {
      if (button.isConnected) announce("Could not load this food. Try again.");
    } finally {
      button.disabled = false;
    }
  }
  function refreshNutrition() {
    const output = main.querySelector("[data-db-nutrients]");
    if (!output) return;
    Promise.resolve(activeLog?.nutrition ?? calculateServing(get(), portion))
      .then((result) => {
        if (!output.isConnected) return;
        const ids =
          output.dataset.dbNutrients === "all"
            ? Object.keys(result.nutrients).sort((a, b) => +a - +b)
            : [1008, 1003, 1005, 1004, 1079];
        output.innerHTML =
          ids
            .map((k) => {
              const c = nutrientComponent(+k) ||
                result.units?.[k] || { name: "Nutrient " + k, unit: "" };
              const v = result.nutrients[k],
                count = result.coverage[k] || 0;
              return (
                '<div class="av-line"><span>' +
                esc(c.name) +
                "</span><span>" +
                (v == null
                  ? "Unavailable"
                  : fmt(v, 2) +
                    " " +
                    esc(c.unit) +
                    (count < result.count ? " · partial" : "")) +
                "</span></div>"
              );
            })
            .join("");
        for (const field of main.querySelectorAll("[data-highlight]")) {
          const id = field.dataset.highlight;
          const value = result.nutrients[id];
          field.textContent = value == null ? "Unavailable" :
            fmt(value, id === "1008" ? 0 : 1) + " " + nutrientComponent(+id).unit +
            (result.coverage[id] < result.count ? " · partial" : "");
        }
      })
      .catch(() => {
        if (!output.isConnected) return;
        output.textContent = "The food database is unavailable. Reopen the recipe to retry.";
        for (const field of main.querySelectorAll("[data-highlight]")) field.textContent = "Unavailable";
      });
  }
  function ingredientLine(it, published) {
    return (published && it.line) || [it.amount, unitLabel(it.unit), it.name].filter(Boolean).join(" ");
  }
  function portionLabel(r, value = portion) {
    const unit = r.portionUnit || "serving";
    return unit === "¼ cup" ? fmt(value / 4, 2) + " cup" + (value === 4 ? "" : "s") :
      fmt(value) + " " + unit + (value === 1 ? "" : "s");
  }
  function portionPicker(r) {
    const choices = [...new Set([0.25, 0.5, 1, 1.5, 2, 4, r.yield])].filter(v => v <= r.yield).sort((a,b) => a-b);
    return `<label class="av-field">Portion<select data-field="portion">${choices.map(v =>
      `<option value="${v}"${portion === v ? " selected" : ""}>${portionLabel(r, v)}</option>`).join("")}</select></label>`;
  }
  function chartContent(r, a) {
    const reviewLogged = activeLog?.editable ? btn("Review logged ingredients", "review-logged", "av-quiet") : "";
    const rows = r.ingredients.filter(item => !item.omitted);
    const done = a.result.parts?.length || 0;
    const max = Math.max(...(a.result.parts || []).map(part => Math.abs(part.range[0])), 0.001);
    const choices = r.ingredients.find(row => row.choices);
    const scope = a.batch ? "Whole batch" : portionLabel(r);
    const optional = r.ingredients.length - rows.length;
    return `<div class="av-chart-panel">
      <div class="av-chart-head"><div><h3>Food Inflammation Index</h3><p>${a.ready ? `<strong>${fmt(a.index.rank)} / 100</strong> · percentile` : "<strong>Partial breakdown</strong>"}</p></div>
        ${a.batch || activeLog ? `<span class="av-small">${scope}</span>` : portionPicker(r)}</div>
      <p class="av-small">${done} of ${rows.length} ingredients matched${optional ? ` · ${optional} optional ${optional === 1 ? "ingredient excluded" : "ingredients excluded"}` : ""}.</p>
      ${choices ? `<label class="av-field av-berry-choice">Berry option<select data-field="berry">${choices.choices.map(([code, name]) => `<option value="${code}"${code === choices.code ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></label>` : ""}
      ${a.batch ? '<p class="av-small">The recipe gives no fixed yield. Amounts below use the whole batch.</p>' : ""}
      ${done ? `<p class="av-small">Signed raw points · ${scope}</p>
        <div class="av-chart-scale" aria-hidden="true"><span>− Lower contribution</span><span>Higher contribution +</span></div>` : ""}
      <div class="av-contributions" aria-label="Ingredient contributions">${rows.map(row => {
        const part = a.partsByRow.get(row), value = part?.range[0];
        return `<div class="av-line"><span>${esc(row.name)}${part ? `<small>${fmt(part.low, 2)} g${row.match ? " · reference estimate" : ""}</small>` : ""}</span>
          <span class="av-contribution-track" aria-hidden="true">${part ? `<i class="${value < 0 ? "negative" : "positive"}" style="--contribution:${Math.abs(value) / max * 50}%"></i>` : ""}</span>
          <span>${part ? signed(value, 4) : row.fdcId && ingredientAmount(row).grams ? "No FII score" : row.amount ? "Needs match" : "Needs weight"}</span></div>`;
      }).join("")}</div>
      ${r.sourceGap ? '<p class="av-small">The catalog ingredient list may be incomplete. Compare it with the original recipe.</p>' : ""}
      ${!a.ready ? '<p class="av-small">A recipe percentile needs a reference score and weight for every included ingredient.</p>' : '<p class="av-small">The percentile compares equal weights with reference foods.</p>'}
      <div class="av-row">${btn("Explore inflammation methods", "graph", "av-btn", "", "chart-no-axes-combined")}
        ${activeLog ? reviewLogged : (a.open || r.sourceGap) ? btn("Review ingredient matches", "review", "av-quiet") : ""}</div>
    </div>`;
  }
  function nutritionSection(r, analysis) {
    const measured = Number(r.yield) > 0 && portion > 0 && r.ingredients.some(i => !i.omitted);
    const highlights = [[1008, "Energy"], [1003, "Protein"], [1079, "Fiber"]];
    return `<section class="av-record-section"><div class="av-spread"><h2>Nutrition</h2>
      ${measured ? `<span class="av-small">${activeLog ? "Logged portion" : "Estimated"} · ${esc(portionLabel(r))}</span>` : ""}</div>
      ${!measured ? '<p class="av-small">Nutrition requires ingredients, a known yield and a portion.</p>' :
        `<dl class="av-highlights">${highlights.map(([id, label]) => `<div><dt>${label}</dt><dd data-highlight="${id}">${host.onlineRecipes ? "…" : metric(r, analysis, id, id === 1008 ? 0 : 1)}</dd></div>`).join("")}</dl>
        <details class="av-record-details" data-recipe-section="nutrition"><summary>Nutrition details</summary>
          ${activeLog ? "" : portionPicker(r)}
          ${host.onlineRecipes ? '<div data-db-nutrients="primary">Loading nutrition…</div>' :
            [1008, 1003, 1005, 1004, 1079].map(k => `<div class="av-line"><span>${esc(nutrientComponent(k).name)}</span><span>${metric(r, analysis, k)}</span></div>`).join("")}
          ${btn("All nutrients", "nutrients", "av-quiet", "", "arrow-right")}</details>`}</section>`;
  }

  function ingredientRow(it, r) {
    const key = it.catalogId ? "catalog/" + it.catalogId : it.fdcId ? "fdc/" + it.fdcId :
      it.code || it.referenceCode ? "ref/" + (it.code || it.referenceCode) : "";
    const label = r.catalogId && it.line ? it.line :
      [it.amount != null && it.amount !== "" ? fmt(it.amount) + " " + unitLabel(it.unit) : "", it.name].filter(Boolean).join(" ");
    return `<li>${host.onlineRecipes && key ? btn(label, "inspect-database", "av-food-link", key) : esc(label)}</li>`;
  }

  let foodIdentity, linkedRecipes, foodSession;
  function recordIdentity(r) {
    if (r.foodId) return Promise.resolve(r.foodId);
    if (recipeRoute?.type !== "starter") return Promise.resolve(null);
    return foodIdentity ??= catalogRequest("starter-identity?" + new URLSearchParams({id: r.id})).then(data => data.id);
  }
  async function loadLinkedRecipes() {
    const section = main.querySelector("[data-linked-recipes]");
    if (!section) return;
    try {
      const id = await recordIdentity(get());
      if (!id || !section.isConnected) return;
      if (!foodSession?.conversation) {
        foodSession = foodChatSession(host.journalKey, host.profile, discovery?.conversationId, id);
        if (foodSession?.conversation) syncRecipeComposer();
      }
      const records = await (linkedRecipes ??= catalogRequest("linked-recipes/" + encodeURIComponent(id)).then(data => data.items));
      if (records.length && section.isConnected) {
        section.innerHTML = `<h2>Linked foods</h2><ul class="av-ingredient-list">${records.map(r =>
          `<li><a href="${esc(recipeHash({type: "catalog", id: r.slug}))}">${esc(r.title)}</a></li>`).join("")}</ul>`;
        section.hidden = false;
      }
    } catch {
      if (section.isConnected) { foodIdentity = null; linkedRecipes = null; }
    }
  }

  function detail() {
    const r = get();
    const measurable = Number(r.yield) > 0;
    const a = analyze(r, portion);
    const chart = recipeInflammation(r, portion);
    const favoriteKey = r.catalogId || r.id;
    const favorited = Object.hasOwn(catalogFavorites, favoriteKey) || bookmarks.includes(favoriteKey);
    const backLabel = recipeBackLabel || (recipeReturn?.discover ? "Back to Discover" :
      ({ favorites: "Back to Favorites", journal: "Back to meals" }[recipeReturn?.view])) || "Back to Library";
    const yieldLabel = r.yieldText ? "Makes " + r.yieldText : measurable ? r.yield + (r.yield === 1 ? " serving" : " servings") : "";
    return `${back("return", backLabel)}
      <div class="av-detailtop"><div>${titleBlock(r.title, activeLog ? "Logged recipe" : r.draft ? "Recipe draft" : r.origin)}
        <p class="av-small">${esc([r.time, yieldLabel, r.parentTitle && "Based on " + r.parentTitle,
        activeLog && fmt(activeLog.portion) + (activeLog.portion === 1 ? " serving" : " servings") + " logged · Version " + r.version,
        activeLog?.adjusted && "Logged ingredients adjusted"].filter(Boolean).join(" · "))}</p>
        ${r.source ? link(r.source, r.catalogId ? "Open original recipe" : "Recipe source") : ""}</div>
        ${photoFor(r) ? `<img src="${esc(photoFor(r))}" alt="">` : ""}</div>
      <div class="av-row">${!activeLog && r.steps.length ? btn(Number.isInteger(r.cookingStep) ? "Continue cooking" : "Start cooking", "cook", "av-btn av-primary", "", "chef-hat") : ""}
        ${!activeLog && (measurable || !isOriginal(r)) ? btn("Log a serving", "log", "av-btn", "", "book-plus") : ""}
        ${isOriginal(r) && !activeLog ? `<button type="button" data-act="bookmark" class="av-quiet" aria-pressed="${favorited}">${icon("bookmark")}${r.catalogId ? "Favorite" : "Save recipe"}</button>` : ""}
        ${btn(activeLog ? "Make this a recipe" : isOriginal(r) ? "Make my version" : "Edit recipe", activeLog ? "frommeal" : "edit", "av-quiet", "", "pencil")}</div>
      ${r.kitchen ? `<p class="av-small"><strong>Your kitchen note</strong><br>${esc(r.kitchen)}</p>` : ""}
      ${nutritionSection(r, a)}
      <section class="av-record-section"><h2>Ingredients</h2>
        ${yieldLabel ? `<p class="av-small">For the full recipe · ${esc(measurable ? portionLabel(r, r.yield) : r.yieldText)}</p>` : ""}
        ${r.ingredients.length ? `<ul class="av-ingredient-list">${r.ingredients.map(it => ingredientRow(it, r)).join("")}</ul>` : "<p>No ingredients are recorded.</p>"}
      </section>
      <section class="av-record-section" data-recipe-section="directions"><h2 tabindex="-1">Preparation steps</h2>
        ${r.steps.length ? `<ol class="av-preparation">${r.steps.map(step => "<li>" + esc(step) + "</li>").join("")}</ol>` : '<p class="av-small">No preparation steps are recorded.</p>'}
      </section>
      <section class="av-record-section"><h2>Food Inflammation Index</h2>
        <p>${chart.ready ? fmt(chart.index.rank, 2) + " / 100 · percentile" : chart.result.parts?.length ? "Partial breakdown" : "Needs ingredient matches"}</p>
        <details class="av-record-details" data-recipe-section="chart"${recipeSection === "chart" ? " open" : ""}><summary>Inflammation chart</summary>${chartContent(r, chart)}</details>
      </section>
      <section class="av-record-section" data-linked-recipes hidden></section>
      ${r.sourceLines && !r.catalogId ? `<details class="av-details"><summary>Source ingredients</summary><ul>${r.sourceLines.map(line => "<li>" + esc(line) + "</li>").join("")}</ul></details>` : ""}
      ${!isOriginal(r) ? btn("Review kitchen ingredients", "kitchen-ingredients", "av-quiet", "", "camera") : ""}
      ${assistantQuestion && !discovery ? `<div class="av-stack" data-recipe-local-answer><p class="av-bubble">${esc(assistantQuestion)}</p>${assistantOutput()}</div>` : ""}`;
  }
  function allNutrients() {
    if (host.onlineRecipes)
      return (
        back("detail", "Back to recipe") +
        titleBlock("Nutrients", get().title) +
        "<p>" +
        fmt(portion) +
        ' serving(s)</p><div data-db-nutrients="all">Loading nutrition…</div>'
      );

    const r = get(),
      a = analyze(r, portion);
    return (
      back("detail", "Back to recipe") +
      titleBlock("Nutrients", r.title) +
      `<p class="av-small">For ${fmt(portion)} serving${portion === 1 ? "" : "s"} · ${r.ingredients.length - a.open} of ${r.ingredients.length} ingredients matched</p><div>${components
        .map((c) => {
          const n = nutrient(r, a, c.id);
          return `<details class="av-details"><summary>${esc(c.name)} · ${esc(metric(r, a, c.id, 3))}</summary>${n.sources.map((s) => `<div class="av-line"><span>${esc(s.name)}</span><span>${fmt(s.amount, 3)} ${esc(c.unit)}</span></div>`).join("") || "<small>No recorded contribution for this portion.</small>"}</details>`;
        })
        .join("")}</div>`
    );
  }
  function graph(button, selectedMethod = button.dataset.v, food = null) {
    const r = food ? {title: food.name, yield: 1, ingredients: [{name: food.name, code: food.code, amount: 100, unit: "g"}]} : get();
    const amount = food ? 1 : portion;
    const a = recipeInflammation(r, amount);
    const extra = new Map();
    const breakdown = k => nutrientBreakdown(r.ingredients, a.partsByRow, k, extra);
    const activeDialog = dialog;
    const view = mountNutrientGraph(dialog, {
      components,
      featured: [1092, 1090, 1079, 1258],
      getRecipe: () => ({ ingredients: r.ingredients, current: a }),
      getNutrient: breakdown,
      getData: (keys) => ({
        title: r.title + " · " + (food ? "100 g" : a.batch ? "Whole batch" : portionLabel(r)),
        ingredients: r.ingredients
          .flatMap((it, index) => {
            const grams = a.partsByRow.get(it)?.low ?? extra.get(it)?.grams;
            return grams ? [{index, name: it.name, grams}] : [];
          })
          .sort((a, b) => b.grams - a.grams),
        nutrients: keys.map(breakdown),
        missing: Math.max(...keys.map((k) => breakdown(k).missing)),
      }),
      escape: esc,
      format: fmt,
      signed,
      amountText: (v, u) => (v == null ? "Unknown" : fmt(v, 3) + " " + u),
      jumpToIngredient: (i) => {
        if (food) return;
        const ingredient = r.ingredients[i];
        if (ingredient.catalogId || ingredient.fdcId) {
          void databaseFoodAction(ingredient.catalogId ? "catalog/" + ingredient.catalogId : "fdc/" + ingredient.fdcId, false, button);
          return;
        }
        selectedFood = ingredient.code ?? ingredient.referenceCode;
        foodBack = "detail";
        go("food");
      },
      showScoringMethod: food ? null : () => { recipeSection = "chart"; go("method"); },
    });
    dialog.querySelector("[autofocus]")?.removeAttribute("autofocus");
    view.open(button, 1079, "methods");
    if (recipeMethods.some(method => method.id === selectedMethod)) {
      const select = dialog.querySelector("[data-recipe-method]");
      select.value = selectedMethod;
      select.dispatchEvent(new Event("change"));
    }
    dialog
      .querySelector("[data-graph-action=close]")
      ?.focus({ preventScroll: true });
    if (host.onlineRecipes && !food) {
      const share = a.batch ? 1 : amount / r.yield;
      for (const row of r.ingredients) {
        if (row.omitted || a.partsByRow.get(row)) continue;
        const id = row.catalogId ? "catalog/" + row.catalogId : row.fdcId ? "fdc/" + row.fdcId : row.referenceCode ? "ref/" + row.referenceCode : null;
        const grams = ingredientAmount(row).grams;
        if (!id || !grams || !share) continue;
        if (!nutrientRequests.has(id)) nutrientRequests.set(id, catalogRequest("food/" + id).catch(() => {
          nutrientRequests.delete(id);
          return null;
        }));
        nutrientRequests.get(id).then(record => {
          if (!record || !activeDialog.isConnected || !activeDialog.open || dialog !== activeDialog) return;
          const entries = record.measurements?.map(value => [Number(value.id), value.amount]) ||
            Object.entries(record.nutrients || {}).map(([key, value]) => [Number(key), value]);
          extra.set(row, {grams: grams * share, nutrients: new Map(entries)});
          view.refresh();
        });
      }
    }
    dialog.addEventListener(
      "close",
      () => {
        const next = dialog.cloneNode(false);
        dialog.replaceWith(next);
        dialog = next;
      },
      { once: true },
    );
  }
  function method() {
    const r = get(),
      a = recipeInflammation(r, portion);
    return (
      back("detail", "Back to recipe") +
      titleBlock("How the index is calculated", r.title) +
      `<p>Each ingredient’s reference value per 100 g is multiplied by its weight and divided by 100. The sum gives signed points for ${a.batch ? "the batch" : portionLabel(r)}.</p>
      ${a.index ? `<div class="av-line"><span>${a.ready ? "Total raw points" : "Raw points from matched ingredients"}</span><b>${signed(a.index.portionRaw)}</b></div>` : ""}
      ${a.ready ? `<div class="av-line"><span>Raw points per 100 g</span><b>${signed(a.index.per100g)}</b></div><div class="av-line"><span>Percentile in ${fmt(catalog.size, 0)} reference foods</span><b>${fmt(a.index.rank)} / 100</b></div>` : '<p>A full index requires a score and weight for every included ingredient.</p>'}
      <p class="av-small">Changing the portion changes the raw points. The equal-weight percentile stays the same.</p><div>${link(inflammationSource.url, "Published FII method")}</div>`
    );
  }
  function foodScreen() {
    const f = foodsByCode.get(+selectedFood);
    if (!f) return "";
    return (
      back(
        "foodback",
        foodBack === "detail" ? "Back to recipe" : "Back to search",
      ) +
      titleBlock(f.name, "Ingredient record") +
      `<p class="av-small">USDA FNDDS 2017–18 · Food code ${f.code} · Per 100 g</p>${roles.has(f.code) ? btn("Find a lower-index substitute", "ingredient-swap", "av-quiet", "", "sparkles") : ""}<div>${[
        1008, 1003, 1005, 1004, 1079, 1090, 1092, 1162,
      ]
        .map((k) => {
          const comp = nutrientComponent(k);
          const val =
            k === 1092 ? potassiumByCode.get(f.code) : f.amounts[comp.index];
          return `<div class="av-line"><span>${esc(comp.name)}</span><span>${val == null ? "Unknown" : fmt(val, 2) + " " + esc(comp.unit)}</span></div>`;
        })
        .join(
          "",
        )}</div><small>${f.published ? "The index uses the published food score." : "The index uses the linked FNDDS composition and flavonoid data."} ${link("https://fdc.nal.usda.gov/data-documentation/", "USDA data documentation")}</small>`
    );
  }
  function unitLabel(s) {
    return s?.startsWith("usda:") ? s.slice(5).replace(/^1 /, "") : s || "g";
  }
  function newRecipe() {
    return (
      `<div>${row("Start from a snapshot", "Take a photo, choose an image or try the sample dish.", "snapshot", "", "camera")}${row("Write a recipe", "Start with a name, then add ingredients and directions.", "manual", "", "notebook-pen")}${row("Import a recipe link", "Try a recipe from the Food Hero collection.", "import", "", "link")}${row("Use a journal meal", "Turn a meal you logged into a reusable recipe.", "journal", "", "book-open")}</div>`
    );
  }
  function camera() {
    return (
      back("new", "Back to create") +
      titleBlock("Start from a snapshot") +
      `<div class="av-feature"><img src="${samplePhoto}" alt="Sample photo of chickpeas, rice, red onion and lemon"><div class="av-covertext"><span class="av-kicker">Sample photo</span><h2>Chickpea rice bowl</h2><p class="av-small">Try reviewing suggested ingredients and an unknown oil quantity.</p>${btn("Try sample photo", "sample", "av-btn av-primary", "", "camera")}</div></div><label class="av-field">Or use your own photo<input data-field="photo" type="file" accept="image/*"></label><p class="av-small">${host.readSnapshot ? "Choose a recipe photo and review the details Chow Chow can read." : "Choose a photo to use while you enter your recipe."}</p><p role="alert" class="av-error" data-error></p>`
    );
  }
  let snapshotMessage = "";
  async function importSnapshot(file, input) {
    const status = main.querySelector("[data-error]");
    input.disabled = true;
    status.textContent = host.readSnapshot ? "Reading your recipe…" : "";
    try {
      const {src} = await host.readPhoto(file);
      let extracted;
      let message = "";
      if (host.readSnapshot) {
        try { extracted = await host.readSnapshot(src); }
        catch { message = "Chow Chow couldn’t read this photo. You can still enter the recipe below."; }
      }
      if (!input.isConnected || screen !== "camera") return;
      snapshotMessage = message;
      draft = {id:id(), title:"", kind:"Recipe", time:"", origin:"My photo", yield:host.readSnapshot ? "" : 1,
        version:1, steps:[], ingredients:[], ...extracted, image:src};
      editorFrom = "camera";
      go("editor");
    } catch {
      if (input.isConnected) {
        input.disabled = false;
        status.textContent = "Choose a readable image to continue.";
      }
    }
  }
  function startSnapshot() {
    draft = {
      ...clone(bowl),
      id: id(),
      title: "Chickpea bowl from my snapshot",
      origin: "My snapshot",
      kind: "Lunch",
      time: "",
      version: 1,
      ingredients: clone(bowl.ingredients).map((i) =>
        i.name === "Olive oil" ? { ...i, amount: "" } : i,
      ),
      steps: [],
    };
    editorFrom = "new";
    go("editor");
  }
  function beginEdit(r, forceCopy = false) {
    const copying = isOriginal(r) || forceCopy;
    draft = clone(r);
    editorFrom = "detail";
    if (copying) {
      draft.id = id();
      draft.parentTitle = r.title;
      draft.parentId = r.catalogId || r.id;
      draft.version = 1;
      draft.title = r.title + " — my version";
      draft.origin = "My kitchen";
    }
    go("editor");
  }
  function editor() {
    const a = analyze(draft),
      copying = !!draft.parentId && !saved[draft.id];
    return (
      back("canceledit", "Cancel") +
      titleBlock(
        ["My photo", "My snapshot"].includes(draft.origin)
          ? "Review snapshot"
          : copying
            ? "Make my version"
            : get(draft.id)
              ? "Edit recipe"
              : "New recipe",
      ) +
      `${draft.origin === "My snapshot" ? `<div class="av-feature"><img src="${samplePhoto}" alt="Sample snapshot of a chickpea rice bowl"><div class="av-covertext"><div class="av-kicker">Sample snapshot</div><h3>Check what went into the bowl</h3><p class="av-small">The suggested ingredients and weights are a sample extraction. Check the oil, any extras, and the batch yield.</p></div></div>` : ""}
 ${draft.origin === "My photo" && photoFor(draft) ? `<div class="av-stack"><img class="av-hero-detail" src="${esc(photoFor(draft))}" alt="Your recipe reference photo"><p class="av-small">${esc(snapshotMessage || "Check the name, servings and ingredients before saving.")}</p></div>` : ""}
 <label class="av-field">Recipe name<input data-field="name" value="${esc(draft.title)}" maxlength="90" placeholder="Name your recipe"></label>
 <label class="av-field av-short">Batch servings<input data-field="yield" type="number" min="0.25" max="1000" step="any" value="${esc(draft.yield)}"></label>
 <details class="av-details"><summary>Meal and time</summary><div class="rf-grid"><label class="av-field">Meal<select data-field="kind">${["Recipe", "Breakfast", "Lunch", "Dinner", "Snack", "Drink"].map((k) => `<option ${k === draft.kind ? "selected" : ""}>${k}</option>`).join("")}</select></label><label class="av-field">Total time<input data-field="time" maxlength="40" placeholder="e.g. 25 min" value="${esc(draft.time)}"></label></div></details>
 <div class="av-stack"><div class="av-spread"><h2>Ingredients</h2>${btn("Add ingredient", "pickadd", "av-btn", "", "plus")}</div>
 <div>${
   draft.ingredients.length
     ? draft.ingredients
         .map(
           (
             it,
             i,
           ) => `<div class="av-editorrow"><div><button class="av-link" data-act="pickreplace" data-v="${i}">${esc(it.name)} ${icon("pencil")}</button><small style="display:block">${it.fdcId ? "FDC " + it.fdcId : it.referenceCode ? "Published " + it.referenceCode : it.code ? "USDA " + it.code : "Choose a USDA match"}</small></div>
 <label>Amount<input type="number" min=".001" max="100000" step="any" data-field="amount" data-index="${i}" value="${esc(it.amount)}" placeholder="Enter"></label>
 <label>Unit<select data-field="unit" data-index="${i}">${unitOptions(it)}</select></label><button class="av-icon-btn" data-act="remove" data-v="${i}" aria-label="Remove ${esc(it.name)}">${icon("x")}</button></div>`,
         )
         .join("")
     : empty(
         "No ingredients yet",
         "Search by food name or add an unmatched ingredient as a draft.",
       )
 }</div></div>
 <label class="av-field">Directions <small>One step per line</small><textarea data-field="steps" maxlength="3000" placeholder="How do you make it?">${esc(draft.steps.join("\n"))}</textarea></label>
 <p class="av-small" data-coverage>${coverageText(draft, a)}</p><p data-error role="alert" class="av-error"></p><div>${btn("Save to my recipes", "save", "av-btn av-primary", "", "bookmark")}</div>`
    );
  }
  function coverageText(r, a = analyze(r)) {
    if (
      host.onlineRecipes &&
      r.ingredients.some((i) => i.catalogId || i.fdcId || i.referenceCode)
    )
      return "Nutrition uses the database records and amounts you confirm. The index requires a published or calibrated match for every ingredient.";
    if (!r.ingredients.length) return "Add an ingredient to save your recipe.";
    if (!(Number(r.yield) > 0))
      return "Enter the batch yield to calculate a portion.";
    return a.ready
      ? "All ingredients matched. Nutrition and index are ready."
      : `${a.open} ingredient${a.open === 1 ? " needs" : "s need"} review. You can save this as a draft.`;
  }
  function unitOptions(it) {
    const arr =
      it.catalogId || it.fdcId || it.referenceCode
        ? [
            ["g", "grams"],
            ["kg", "kilograms"],
            ["oz", "ounces by weight"],
            ...(it.labelGrams
              ? [
                  [
                    "label-serving",
                    "label serving (" + fmt(it.labelGrams) + " g)",
                  ],
                ]
              : []),
          ]
        : it.code
          ? getUnits(it.code).map(([k, v]) => [k, v])
          : [
              ["g", "grams"],
              ["tsp", "teaspoons"],
              ["cup", "cups"],
            ];
    if (!arr.some(([k]) => k === it.unit))
      arr.push([it.unit, unitLabel(it.unit)]);
    return arr
      .map(
        ([k, v]) =>
          `<option value="${esc(k)}"${k === it.unit ? " selected" : ""}>${esc(v)}</option>`,
      )
      .join("");
  }
  function pickerRows() {
    return (
      localPickerRows() +
      (host.onlineRecipes
        ? '<div data-database-foods aria-live="polite"></div>'
        : "")
    );
  }
  function localPickerRows() {
    const matches = foodMatches(foodQuery);
    return (
      matches
        .map((c) => row(foodsByCode.get(c).name, "USDA " + c, "pick", c))
        .join("") +
      (foodQuery.trim()
        ? btn(
            "Keep “" + foodQuery.trim() + "” unmatched",
            "unmatched",
            "av-link",
          )
        : "")
    );
  }
  function picker() {
    return (
      back("editor", "Back to recipe editor") +
      titleBlock(
        pickerIndex < 0 ? "Add ingredient" : "Change ingredient match",
      ) +
      `<p class="av-small">Search ${fmt(foodsByCode.size, 0)} food records. Match the preparation you used.</p>` +
      "<div data-matches>" +
      pickerRows() +
      "</div>"
    );
  }
  function importLink() {
    return (
      back("new", "Back to create") +
      titleBlock("Import a recipe link") +
      `<label class="av-field">Recipe URL<input data-field="url" type="url" placeholder="https://foodhero.org/recipes/…"></label><p class="av-small">${host.onlineRecipes ? "Paste a Food Hero recipe link or choose a recipe below." : "Choose a Food Hero recipe from the list below."}</p><p class="av-error" data-error role="alert"></p><div>${btn("Review recipe", "importurl", "av-btn av-primary", "", "arrow-right")}</div><div>${sources.map((r) => row(r.title, "Food Hero", "importsource", r.id, "link")).join("")}</div>`
    );
  }
  let sourceGeneration = 0;
  async function sourceRequest(button, slug) {
    const request = ++sourceGeneration;
    const output =
      main.querySelector("[data-source-results]") ||
      main.querySelector("[data-error]");
    button.disabled = true;
    output.textContent = slug
      ? "Opening Food Hero recipe…"
      : "Searching Food Hero…";
    try {
      const path = slug
        ? encodeURIComponent(slug)
        : "search?" + new URLSearchParams({ q: query.trim().slice(0, 100) });
      const res = await fetch("/api/recipes/" + path);
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Food Hero is unavailable.");
      if (!output.isConnected || request !== sourceGeneration) return;
      if (!slug) {
        output.innerHTML = data.recipes.length
          ? data.recipes
              .map((r) =>
                row(
                  r.title,
                  "Food Hero",
                  "source-open",
                  r.slug,
                ),
              )
              .join("")
          : "No Food Hero recipes found.";
        icons();
        return;
      }
      const recipe = readSourceRecipe(data);
      draft = {
        ...recipe,
        ingredients: recipe.ingredients.filter((i) => !i.omitted),
        id: id(),
        origin: "Food Hero",
        kind: "Recipe",
        time: "",
        version: 1,
        yield: recipe.servingUnit === "cups" ? "" : recipe.yield,
        steps: data.steps || [],
        sourceLines: data.ingredients,
      };
      editorFrom = "library";
      go("editor");
    } catch (err) {
      if (output.isConnected && request === sourceGeneration)
        output.textContent =
          err instanceof SyntaxError
            ? "Food Hero is unavailable."
            : err.message;
    } finally {
      button.disabled = false;
    }
  }
  function importRecipe(r) {
    draft = {
      ...clone(r),
      id: id(),
      parentId: r.id,
      parentTitle: r.title,
      origin: "My kitchen",
      title: r.title + " — my version",
    };
    editorFrom = "import";
    go("editor");
  }
  function saveDraft() {
    const fail = (t) => {
      main.querySelector("[data-error]").textContent = t;
    };
    if (!draft.title.trim()) return fail("Give your recipe a name.");
    if (!(Number(draft.yield) > 0 && Number(draft.yield) <= 1000))
      return fail(
        "Enter a yield greater than zero and no more than 1,000 servings.",
      );
    if (!draft.ingredients.length) return fail("Add at least one ingredient.");
    if (
      draft.ingredients.some(
        (i) =>
          i.amount !== "" &&
          i.amount !== null &&
          !(Number(i.amount) > 0 && Number(i.amount) <= 1e5),
      )
    )
      return fail(
        "Enter a positive amount up to 100,000, or leave it blank to review later.",
      );
    draft.title = draft.title.trim();
    draft.yield = Number(draft.yield);
    draft.steps = draft.steps.map((s) => s.trim()).filter(Boolean);
    delete draft.catalogId;
    delete draft.publishedIndex;
    delete draft.sourceGap;
    draft.version = (get(draft.id)?.version || 0) + 1;
    draft.draft = draft.ingredients.some(
      (i) =>
        !(i.code || i.catalogId || i.fdcId || i.referenceCode) ||
        ingredientAmount(i).grams === null,
    );
    host.saveRecipe(draft);
    saved[draft.id] = clone(draft);
    currentId = draft.id;
    draft = null;
    portion = 1;
    query = "";
    expanded = false;
    viewed(get());
    notice = get().draft
      ? "Draft saved. You can finish matching ingredients later."
      : "Saved to my recipes.";
    persist();
    if (recipeRoute?.type === "saved" && recipeRoute.id === currentId) go("detail");
    else {
      if (!recipeRoute) go(discovery ? "favorites" : "library");
      host.openRecipe({ type: "saved", id: currentId }, { replace: Boolean(recipeRoute) });
    }
  }
  function cook() {
    const r = get();
    return (
      back("detail", "Back to recipe") +
      titleBlock(r.title, "Cooking mode") +
      `<div class="av-stack"><div class="av-kicker">Step ${step + 1} of ${r.steps.length}</div><p class="av-step">${esc(r.steps[step])}</p><div class="av-row">${step ? btn("Previous step", "prevstep") : ""}${btn(step + 1 < r.steps.length ? "Next step" : "Finish cooking", "nextstep", "av-btn av-primary", "", "check")}</div></div><div><h2>Ingredient checklist</h2>${r.ingredients.map((it, i) => `<label class="av-check"><input type="checkbox" data-field="check" data-index="${i}" ${checks.has(i) ? "checked" : ""}><span>${esc(it.name)} · ${esc(it.amount || "Amount unknown")} ${esc(unitLabel(it.unit))}</span></label>`).join("")}</div>`
    );
  }
  function logScreen() {
    const r = get();
    return (
      back("detail", "Back to recipe") +
      titleBlock("Log a serving", r.title) +
      `<label class="av-field av-short">Servings eaten<input type="number" step="any" min=".01" max="${r.yield}" data-field="logamount" value="${portion}"></label><label class="av-field av-short">Meal<select data-field="meal">${["Breakfast", "Lunch", "Dinner", "Snack"].map((m) => `<option ${r.kind === m ? "selected" : ""}>${m}</option>`).join("")}</select></label><p class="av-small">Save this portion and this recipe version to your journal.</p><p class="av-error" role="alert" data-error></p><div>${btn("Add to journal", "savelog", "av-btn av-primary", "", "book-plus")}</div>`
    );
  }

  function journal() {
    const logs = host.meals();
    return (
      back("new", "Back to create") +
      titleBlock("Choose a journal meal") +
      `<div class="av-stack"><h2>Meals</h2>${logs.length ? "" : "<p>No meals with recipe details in this profile yet.</p>"}${logs.map((l) => row(l.recipe.title, [l.sample ? "Example meal" : l.meal, fmt(l.portion) + " serving(s)", "Version " + l.recipe.version].join(" · "), "entry", l.id, "utensils")).join("")}</div>`
    );
  }
  function findRecipes(prompt) {
    return searchCatalog(prompt, all(), isMine, false).recipes.map(
      (hit) => hit.r,
    );
  }
  function propose(r, goal) {
    const v = clone(r);
    v.id = id();
    v.parentTitle = r.title;
    v.parentId = r.id;
    v.origin = "My kitchen";
    v.version = 1;
    v.title =
      r.title +
      (goal === "fiber" ? " with extra fiber" : " with extra protein");
    const breakfast = ["Breakfast", "Drink"].includes(r.kind),
      code =
        goal === "protein"
          ? breakfast
            ? 11411410
            : 41302080
          : breakfast
            ? 63219000
            : 41305020;
    const name = {
      11411410: "Plain low-fat Greek yogurt",
      41302080: "Chickpeas, drained",
      63219000: "Raspberries",
      41305020: "Canned lentils, drained",
    }[code];
    const grams = (goal === "protein" ? 70 : 50) * r.yield;
    const existing = v.ingredients.find((it) => it.code === code);
    if (existing) {
      const g = ingredientAmount(existing).grams;
      existing.amount = g + grams;
      existing.unit = "g";
    } else v.ingredients.push(item(name, code, grams));
    v.steps = [
      ...v.steps,
      `${breakfast ? (r.kind === "Drink" ? "Blend in" : "Fold in") : "Mix in"} the additional ${name.toLowerCase()} before serving.`,
    ];
    return {
      recipe: v,
      change:
        (existing ? "Increase " : "Add ") +
        name.toLowerCase() +
        " by " +
        fmt(grams) +
        " g for the batch (" +
        fmt(grams / r.yield) +
        " g per serving).",
      goal,
    };
  }
  function grainSwap(r) {
    const v = clone(r),
      grain = v.ingredients.find((it) => it.code === 56205018);
    if (!grain) return null;
    const g = ingredientAmount(grain).grams;
    if (!g) return null;
    Object.assign(grain, item("Cooked quinoa", 56204005, g));
    v.id = id();
    v.parentId = r.id;
    v.parentTitle = r.title;
    v.origin = "My kitchen";
    v.version = 1;
    v.title = /rice/i.test(r.title)
      ? r.title.replace(/rice/i, "quinoa")
      : r.title + " with quinoa";
    v.steps = v.steps.map((s) => s.replace(/rice/gi, "quinoa"));
    return {
      recipe: v,
      change:
        "Replace " +
        fmt(g) +
        " g of cooked brown rice with the same cooked weight of quinoa. The batch still makes " +
        fmt(r.yield) +
        " servings.",
    };
  }
  function lowerIndex(r) {
    const n = analyze(r),
      breakfast = ["Breakfast", "Drink"].includes(r.kind);
    const pool = breakfast
      ? [
          [63219000, "Raspberries"],
          [63203600, "Frozen blueberries"],
        ]
      : [
          [41305020, "Canned lentils, drained"],
          [73101010, "Grated carrot"],
          [72125100, "Spinach"],
        ];
    const scored = pool
      .filter(([c]) => !r.ingredients.some((i) => i.code === c))
      .map(([c, food]) => {
        const v = clone(r);
        v.id = id();
        v.parentId = r.id;
        v.parentTitle = r.title;
        v.origin = "My kitchen";
        v.version = 1;
        v.title = r.title + " with " + food.toLowerCase();
        v.ingredients.push(item(food, c, 40 * r.yield));
        v.steps.push(
          "Add " +
            food.toLowerCase() +
            (r.kind === "Drink" ? " before blending." : " before serving."),
        );
        return {
          recipe: v,
          change:
            "Add " +
            fmt(40 * r.yield) +
            " g of " +
            food.toLowerCase() +
            " to the batch. This option has the lowest equal-weight index among the additions tried.",
          rank: analyze(v).index.rank,
        };
      })
      .filter((c) => c.rank < n.index.rank)
      .sort((x, y) => x.rank - y.rank);
    return scored[0];
  }
  function answerRecipePrompt(question, recipe) {
    const ranked = inflammationIntent(question);
    if (ranked && !ranked.detail && /\b(?:find|search|show|list|which|suggest)\b/i.test(question) &&
      !/\b(?:this recipe|contributions?|what is in|ingredients? in)\b/i.test(question)) {
      host.openInflammation(ranked);
      return true;
    }
    if (isSwap(question)) return false;
    const prompt = question.toLowerCase();
    let reply;
    if (/^(?:can you |please )?(?:recommend|suggest)(?: some| a| an)? (?:modifications?|changes?)/.test(prompt)) {
      change = ready(recipe) ? grainSwap(recipe) || propose(recipe, "fiber") : null;
      reply = { type: change ? "change" : "incomplete" };
    } else if (/(?:decreas|reduc).*(?:index|inflam)/.test(prompt)) {
      if (!ready(recipe)) reply = { type: "incomplete" };
      else if ((change = lowerIndex(recipe))) reply = { type: "change" };
    } else if (requestedMethod(question) || /index|inflamm|contribut|chart/.test(prompt) && !/swap|modif/.test(prompt)) {
      reply = { type: "index", method: requestedMethod(question) || "fii" };
    } else if (/protein|fib(?:er|re)/.test(prompt) && /more|add|increas|boost/.test(prompt) &&
               !/find|search|lower|less|reduc|without|instead|substitut|swap|decreas/.test(prompt)) {
      change = ready(recipe) ? propose(recipe, /protein/.test(prompt) ? "protein" : "fiber") : null;
      reply = { type: change ? "change" : "incomplete" };
    } else if (/^(?:find|search(?: for)?|show(?: me)?)\b.*\brecipes?\b/.test(prompt)) {
      reply = { type: "results", recipes: findRecipes(question).map(recipe => recipe.id) };
    }
    if (!reply) return false;
    questions = [];
    assistantQuestion = question;
    assistantReply = reply;
    if (discovery) {
      const actions = document.createElement("div");
      actions.dataset.localRecipeActions = "";
      actions.innerHTML = assistantOutput();
      const description = actions.querySelector("p, strong");
      const answer = description?.textContent || "";
      const reply = discovery.beginRecipeQuestion(question, recipe.title)(answer);
      description?.remove();
      main.querySelector('.ap-turn[data-who="agent"]:last-child')?.append(actions);
      questions.push({question, text: answer, reply});
      icons();
    } else {
      draw(false);
      main.querySelector("[data-recipe-local-answer]")?.scrollIntoView({block: "nearest"});
    }
    announce("Recipe answer ready.");
    return true;
  }
  function assistantOutput() {
    if (assistantReply?.type === "results") {
      const rs = assistantReply.recipes.map((k) => get(k)).filter(Boolean);
      return rs.length
        ? `<p>${rs.length} matching recipe${rs.length === 1 ? "" : "s"} in this collection.</p><div>${recipeList(rs)}</div>`
        : empty(
            "No matches in this collection",
            "Try a different ingredient, Food Hero breakfasts, or a 15-minute lunch.",
          );
    }
    const r = get();
    if (assistantReply?.type === "index") {
      const current = recipeInflammation(r, portion);
      const method = recipeMethods.find(item => item.id === assistantReply.method);
      const answer = method.id === "fii" ? (current.ready
        ? `This recipe is at the ${fmt(current.index.rank)} percentile in an equal-weight comparison with reference foods.`
        : `The chart has ${current.result.parts?.length || 0} matched ingredients. A full percentile needs a match and weight for every included ingredient.`)
        : method.context;
      return `<p>${esc(answer)}</p>${btn("Open " + method.label + " chart", "graph", "av-btn", method.id)}`;
    }
    if (assistantReply?.type === "incomplete")
      return `<p>Confirm the missing quantities and ingredient matches first, so the two versions can be compared.</p>${btn("Review recipe", "review")}`;
    if (assistantReply?.type === "change" && change)
      return `<p>${esc(change.change)}</p><table class="av-table"><caption class="av-small">Per serving · same batch yield</caption><thead><tr><th>Measure</th><th>Original</th><th>Proposed</th></tr></thead><tbody>${[1008, 1003, 1079].map((k) => `<tr><td>${k === 1079 ? "Fiber" : nutrientComponent(k).name}</td><td>${metric(r, analyze(r), k)}</td><td>${metric(change.recipe, analyze(change.recipe), k)}</td></tr>`).join("")}<tr><td>Index / 100</td><td>${fmt(analyze(r).index.rank)}</td><td>${fmt(analyze(change.recipe).index.rank)}</td></tr></tbody></table><div>${btn("Review my version", "apply", "av-btn av-primary", "", "pencil")}</div>`;
    return "";
  }
  let personalLibrary = false;
  const initialTitle = document.title;
  const discovery = host.catalog ? createDiscovery(host.catalog, host.profile, {
    compose: host.discoveryComposer,
    starterImage: id => { const recipe = collection.find(item => item.id === id); return recipe && photoFor(recipe); },
    focusComposer: host.focusDiscoveryComposer,
    clearComposer: host.clearDiscoveryComposer,
    history: host.discoveryHistory,
    turnAction: host.libraryTurnAction,
    openRecipe: (route, section, method) => host.openRecipe(typeof route === "string" ? { type: "catalog", id: route } : route, {section, method}),
    openFood: (code, button, method) => {
      discovery.savePosition();
      void databaseFoodAction("ref/" + code, false, button, method);
    },
  }) : null;

  function recipeMessage() {
    return back("return", recipeBackLabel || "Back to Library") + '<p role="status">' + esc(recipeStatus) + '</p>';
  }

  function focusRecipeSection() {
    if (!recipeSection) return;
    const details = main.querySelector('[data-recipe-section="' + recipeSection + '"]');
    if (!details) return;
    if (details.matches("details")) details.open = true;
    details.scrollIntoView({ block: "nearest" });
    details.querySelector("summary, h2")?.focus({ preventScroll: true });
  }

  async function showRecipe(route, { section = "", backLabel, method } = {}) {
    const openMethod = () => {
      if (method && method !== "fii" && !dialog.open) {
        const button = main.querySelector('[data-recipe-section="chart"] [data-act="graph"]');
        if (button) graph(button, method);
      }
    };
    if (recipeRoute && recipeHash(recipeRoute) === recipeHash(route)) {
      if (section) { recipeSection = section; focusRecipeSection(); openMethod(); }
      return;
    }
    if (!recipeRoute) {
      recipeReturn = {
        view: screen === "editor" ? (discovery ? "favorites" : "library") : screen,
        discover: discovery?.root.isConnected,
        focus: document.activeElement?.closest("[data-act]")?.dataset,
        scroll: window.scrollY,
      };
      if (recipeReturn.discover) discovery.savePosition();
    }
    recipeRoute = route;
    recipeBackLabel = backLabel;
    recipeSection = ["chart", "nutrition", "directions"].includes(section) ? section : "";
    const loading = request = {};
    foodIdentity = linkedRecipes = foodSession = null;
    questions = [];
    questionPending = false;
    assistantQuestion = "";
    assistantReply = null;
    change = null;
    activeLog = null;
    referenceRecipes.clear();
    const logged = route.type === "meal" ? host.meals().find(l => l.id === route.id) : null;
    let recipe;
    if (logged) {
      recipe = { ...logged.recipe, id: "meal:" + route.id };
    } else if (route.type === "saved") {
      recipe = host.recipe(route.id);
    } else if (route.type === "starter") {
      recipe = collection.find(r => r.id === route.id);
    } else if (route.type === "catalog") {
      recipeStatus = "Opening recipe…";
      screen = "recipe-status";
      draw(false);
      try {
        const publicRecipe = await discovery?.loadRecipe(route.id);
        if (publicRecipe) {
          recipe = libraryCatalogRecipe(publicRecipe);
          const starter = collection.find(r => publicRecipe.source === "starter" && publicRecipe.source_record_id === "starter/" + r.id);
          if (starter) {
            for (const [index, line] of publicRecipe.ingredients.entries()) {
              const original = starter.ingredients.find(it => ingredientLine(it, false) === line);
              if (original?.code && !recipe.ingredients[index].catalogId) Object.assign(recipe.ingredients[index], original);
            }
          }
        }
      } catch {
        // The same viewer shows an unavailable state if a catalog item cannot be loaded.
      }
    }
    if (!root.isConnected || loading !== request) return;
    if (!recipe) {
      recipeStatus = "This recipe could not be opened.";
      go("recipe-status");
      return;
    }
    activeLog = logged;
    if (route.type === "saved") saved[recipe.id] = recipe;
    if (logged || route.type === "catalog") referenceRecipes.set(recipe.id, recipe);
    if (route.type === "saved" || route.type === "starter") {
      viewed(recipe);
      persist();
    }
    currentId = recipe.id;
    portion = logged ? logged.portion : Math.min(1, Number(recipe.yield) || 1);
    checks = new Set();
    step = Math.min(recipe.cookingStep ?? 0, Math.max(0, recipe.steps.length - 1));
    document.title = recipe.title + " · Chow Chow";
    window.scrollTo(0, 0);
    go("detail");
    focusRecipeSection();
    openMethod();
  }

  function closeRecipe(redraw = true) {
    if (!recipeRoute) return;
    const prior = recipeReturn;
    recipeRoute = recipeReturn = request = activeLog = null;
    recipeSection = "";
    document.title = initialTitle;
    screen = prior?.view || "library";
    if (!redraw || !root.isConnected) return;
    draw(false);
    discovery?.restorePosition();
    window.scrollTo(0, prior?.scroll || 0);
    const anchor = [...main.querySelectorAll("[data-act]")].find(el =>
      el.dataset.act === prior?.focus?.act && el.dataset.v === prior?.focus?.v);
    anchor?.focus({ preventScroll: true });
  }

  function updateRecipe() {
    if (recipeRoute?.type === "saved") {
      const recipe = host.recipe(recipeRoute.id);
      if (recipe) saved[recipe.id] = recipe;
    }
    if (recipeRoute?.type === "meal") {
      activeLog = host.meals().find(log => log.id === recipeRoute.id);
      if (activeLog) referenceRecipes.set(currentId, { ...activeLog.recipe, id: currentId });
    }
    if (screen === "detail") draw(false);
  }

  function saveCookingStep(value) {
    step = value;
    if (recipeRoute?.type === "saved") {
      const recipe = get();
      recipe.cookingStep = value;
      host.setCookingStep(recipe.id, value);
    }
  }

  async function askRecipeQuestion(question) {
    if (!question.trim() || questionPending) return;
    const recipe = get();
    const similar = /\b(?:similar (?:foods?|recipes?|dishes)|(?:foods?|recipes?|dishes) like this)\b/i.test(question);
    const catalogContext = recipe.foodId || recipeRoute?.type === "starter";
    const specialist = catalogContext && (screen === "detail" || similar || isSwap(question) || foodSession?.conversation);
    main.querySelector("[data-local-recipe-actions]")?.remove();
    if (!similar && !foodSession?.conversation && screen === "detail" && answerRecipePrompt(question, recipe)) return;
    const finishTurn = discovery?.beginRecipeQuestion(question, recipe.title);
    const origin = recipeRoute;
    const chat = discovery?.conversationId;
    questionPending = true;
    syncRecipeComposer();
    let answer, sources, specialistResult, session;
    try {
      const foodId = specialist && await recordIdentity(recipe);
      if (foodId) {
        const matchNutrition = /^match nutrition[.!?]?$/i.test(question);
        session = foodSession?.conversation ? foodSession :
          foodChatSession(host.journalKey, host.profile, discovery?.conversationId, foodId);
        const action = similar ? "find_similar_foods" : matchNutrition && session?.conversation ? "match_nutrition" : null;
        specialistResult = await askFoodCompanion(foodId, question, action, session);
        answer = specialistResult.reply;
        sources = specialistResult.sources;
      } else {
        if (similar) throw Error("No catalog identity");
        const turns = questions.slice(-2).flatMap(turn => [
          { who: "user", text: turn.question }, { who: "agent", text: turn.text },
        ]);
        if (!host.onlineRecipes) throw Error("Recipe discussion unavailable");
        const response = await catalogRequest("discuss", {
          question, turns,
          picks: [{
            title: recipe.title, yield: recipe.yieldText || recipe.yield, time: recipe.time,
            ingredients: recipe.ingredients.slice(0, 60).map(it => ingredientLine(it, recipe.catalogId).slice(0, 180)),
            ...(screen === "cook" ? {currentStep: step + 1} : screen === "log" || screen === "nutrients" ? {portion} : {}),
            steps: recipe.steps.slice(0, 50).map(line => line.slice(0, 230)),
          }],
        });
        if (typeof response.answer !== "string") throw Error("Recipe discussion unavailable");
        answer = response.answer;
      }
    } catch (error) {
      answer = error.message === "No catalog identity" ? "I couldn’t match this recipe to a food catalog record." :
        specialist ? "Food Companion couldn’t complete this lookup. Please try again." : /\bingredients?\b|what.+in (?:it|this)/i.test(question)
        ? recipe.ingredients.map(it => ingredientLine(it, recipe.catalogId)).join(", ")
        : /\bdirections?\b|how.+(?:make|cook)/i.test(question)
          ? recipe.steps.join(" ")
          : "";
      answer ||= "Recipe chat is unavailable right now.";
    }
    if (recipeRoute !== origin || !root.isConnected || discovery?.conversationId !== chat) return;
    const reply = finishTurn?.(answer, sources);
    if (specialistResult) {
      foodSession = specialistResult.session || null;
      rememberFoodChat(session?.key, foodSession);
    }
    questions.push({ question, text: answer, reply });
    assistantQuestion = "";
    assistantReply = null;
    questionPending = false;
    if (["detail", "cook", "log", "nutrients"].includes(screen)) syncRecipeComposer();
    announce("Recipe answer ready.");
  }

  function syncRecipeComposer() {
    host.discoveryComposer({
      send: askRecipeQuestion, placeholder: ({cook: "Ask about this cooking step…", log: "Ask about this serving…", nutrients: "Ask about this recipe’s nutrients…"}[screen] || "Ask about this recipe…"), maxLength: 200,
      textOnly: true, pending: questionPending, scope: "recipe:" + currentId,
      prompt: screen === "detail" && host.onlineRecipes && !questionPending && (get().foodId || recipeRoute?.type === "starter") ?
        (foodSession?.followUp === "match_nutrition" ? "Match nutrition" : "Find similar foods") : null,
      recipe: get(), note: discovery && screen === "detail" ? null :
        questionPending ? {text: "Checking this recipe…"} : questions.at(-1),
    });
  }

  let draftNote, draftPending = false, draftRequest = 0;
  function searchKitchen(text) {
    commitQuery(text);
    void interpretSearch(text);
  }
  async function composeDraft(text) {
    const current = ++draftRequest;
    const origin = screen;
    if (origin === "new") {
      if (!host.onlineRecipes) {
        dispatch("manual");
        draft.title = text.slice(0, 90);
        draw(false);
        return;
      }
      draftPending = true;
      draftNote = {text: "Preparing your recipe draft…"};
      syncSceneComposer();
      try {
        const recipe = await catalogRequest("draft", {description: text});
        if (current !== draftRequest || screen !== origin || !root.isConnected) return;
        draft = {id: id(), kind: "Recipe", origin: "My kitchen", version: 1, time: "", ...recipe};
        editorFrom = "new";
        draftNote = null;
        go("editor");
      } catch {
        if (current === draftRequest) draftNote = {text: "The recipe draft couldn’t load. Try again or choose Write a recipe."};
      } finally {
        if (current === draftRequest) {
          draftPending = false;
          if (root.isConnected && ["new", "editor"].includes(screen)) syncSceneComposer();
        }
      }
      return;
    }
    const words = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    const servings = text.match(/^(?:please )?(?:(?:make (?:it|this)|scale (?:it|this)(?: recipe)? to|set(?: the)? (?:yield|servings) to)\s+)?(?:serve(?:s)?\s+)?(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s+(?:servings?|people|portions?))?[.!]?$/i);
    const rename = text.match(/^(?:rename (?:it|this)(?: to)?|call (?:it|this))\s+(.+)/i);
    const add = text.match(/^add (.+?)\s*$/i);
    if (servings) {
      const count = Number(servings[1]) || words.indexOf(servings[1].toLowerCase()) + 1;
      if (count >= 0.25 && count <= 1000) {
        const ratio = draft.yield > 0 ? count / draft.yield : 1;
        draft.yield = count;
        for (const ingredient of draft.ingredients) {
          if (Number(ingredient.amount) > 0) ingredient.amount = Number((Number(ingredient.amount) * ratio).toFixed(4));
        }
        draftNote = {text: `Draft updated to ${count} servings. Review the quantities before saving.`};
      } else draftNote = {text: "Choose a batch size between 0.25 and 1,000 servings."};
    } else if (rename) {
      draft.title = rename[1].slice(0, 90);
      draftNote = null;
    } else if (add && !/^add (?:a |more )?(?:step|protein|fiber|servings?)\b/i.test(text)) {
      draft.ingredients.push(item(add[1].slice(0, 150), null, "", ""));
      draftNote = {text: "Ingredient added to the draft. Check its amount and match before saving."};
    } else {
      draftNote = {text: "Try “serve four”, “add spinach”, or “call it Lemon chickpeas”."};
    }
    draw(false);
  }
  function searchIngredient(text) {
    foodQuery = text;
    draw(false);
  }
  function importFromBar(url) {
    main.querySelector("[data-field=url]").value = url;
    const button = main.querySelector("[data-act=importurl]");
    dispatch("importurl", "", button);
  }
  let sceneNote, sceneRequest = 0;
  async function explainScene(question) {
    const current = ++sceneRequest;
    const origin = screen;
    const heading = main.querySelector("h1")?.textContent || "Library";
    const details = main.innerText.trim().slice(0, 4000);
    sceneNote = {text: "Checking the details…"};
    syncSceneComposer();
    let answer;
    try {
      if (!host.onlineRecipes) throw Error();
      ({answer} = await catalogRequest("discuss", {question, turns: [], picks: [{title: heading, details}]}));
    } catch { answer = "I couldn’t check those details. Please try again."; }
    if (!root.isConnected || screen !== origin || current !== sceneRequest) return;
    sceneNote = {text: answer};
    syncSceneComposer();
  }

  function syncSceneComposer() {
    if (["detail", "cook", "log", "nutrients"].includes(screen)) return syncRecipeComposer();
    const base = {scope: screen, textOnly: true, scopedSearch: true};
    if (screen === "favorites") host.discoveryComposer({...base, send: searchFavorites, pending: favoritePending,
      placeholder: "Search your saved recipes…", note: favoriteNote});
    else if (screen === "new" || screen === "editor") host.discoveryComposer({...base, scope: screen === "editor" ? "editor:" + draft.id : screen,
      send: composeDraft, pending: draftPending, note: draftNote, placeholder: screen === "new"
        ? (host.onlineRecipes ? "Describe a recipe to create…" : "Name a recipe to start…") : "Ask for a change to this draft…"});
    else if (screen === "library") host.discoveryComposer({...base, send: searchKitchen,
      placeholder: discovery ? "Search your kitchen and USDA foods…" : "Search recipes or ask a question…", maxLength: 220});
    else if (screen === "filters") host.discoveryComposer({...base, send: refineFilters, placeholder: "Refine these filters…", maxLength: 160});
    else if (screen === "picker") host.discoveryComposer({...base, send: searchIngredient, placeholder: "Search ingredients by name or code…", maxLength: 150});
    else if (screen === "import") host.discoveryComposer({...base, send: importFromBar, placeholder: "Paste a Food Hero recipe link…"});
    else {
      const prompts = {food: "Ask about this ingredient…", "database-food": "Ask about this food…", swap: "Ask about this swap…",
        journal: "Ask about these journal meals…", camera: "Ask about starting from a photo…", method: "Ask about this calculation…"};
      host.discoveryComposer({...base, send: explainScene, note: sceneNote, placeholder: prompts[screen] || "Ask about this Library screen…"});
    }
  }

  function draw(focus = true) {
    if (screen !== "detail" || main.dataset.recipeId !== currentId)
      discovery?.split.root.querySelector("[data-local-recipe-actions]")?.remove();
    if (discovery && screen === "library" && !personalLibrary) {
      main.dataset.page = "discovery";
      main.innerHTML = libraryNav("discover");
      discovery.split.mount(main, discovery.root);
      icons();
      discovery.syncComposer();
      if (focus) main.querySelector('[aria-current="page"]').focus({preventScroll: true});
      return;
    }
    syncSceneComposer();
    const pages = {
      "database-food": databaseFood,
      camera,
      library,
      favorites: favoritesScreen,
      filters: filtersScreen,
      swap: swapScreen,
      detail,
      "recipe-status": recipeMessage,
      nutrients: allNutrients,
      food: foodScreen,
      method,
      new: newRecipe,
      editor,
      picker,
      import: importLink,
      cook,
      log: logScreen,
      journal,
    };
    const n = notice;
    notice = "";
    const sameRecipe = screen === "detail" && main.dataset.recipeId === currentId;
    const sections = sameRecipe ? new Set([...main.querySelectorAll("[data-recipe-section][open]")]
      .map(section => section.dataset.recipeSection)) : null;
    main.dataset.recipeId = screen === "detail" ? currentId : "";
    main.dataset.page = screen;
    const content = discovery && screen === "detail" ? document.createElement("div") : main;
    const detailScroll = sameRecipe && discovery ? discovery.split.content.scrollTop : 0;
    content.innerHTML =
      (n ? '<p class="av-note" role="status">' + esc(n) + "</p>" : "") +
      (["favorites", "new"].includes(screen) ? libraryNav(screen) : "") +
      (pages[screen] || library)();
    if (content !== main) {
      content.className = "ap-recipe-detail";
      main.replaceChildren();
      discovery.split.mount(main, content);
      discovery.split.content.scrollTop = detailScroll;
    }
    if (sections) {
      for (const detail of main.querySelectorAll("details[data-recipe-section]")) {
        detail.open = sections.has(detail.dataset.recipeSection);
      }
    }
    main.removeAttribute("aria-busy");
    if (host.onlineRecipes) {
      refreshNutrition();
      void loadLinkedRecipes();
      moreFoods(screen === "picker" ? foodQuery : query, screen === "picker");
    }
    icons();
    if (focus) {
      const b =
        main.querySelector('.av-back, .av-library-nav [aria-current="page"]') || main.querySelector("button,input");
      b?.focus({ preventScroll: true });
    }
  }
  function icons() {
    renderIcons(root);
  }
  function go(s) {
    if (s !== screen) { sceneNote = null; sceneRequest++; }
    if (s !== screen && (screen === "new" || screen === "editor")) {
      draftRequest++;
      draftPending = false;
      draftNote = null;
    }
    screen = s;
    draw();
  }
  function chooseIngredient(code) {
    const f = foodsByCode.get(code),
      old = pickerIndex < 0 ? null : draft.ingredients[pickerIndex];
    const oldGram = old && ingredientAmount(old).grams;
    const it = f
      ? item(
          f.name,
          code,
          oldGram ?? (old?.unit === "g" ? old.amount : ""),
          "g",
        )
      : item(foodQuery.trim(), null, old?.amount ?? "", old?.unit || "g");
    if (pickerIndex < 0) draft.ingredients.push(it);
    else draft.ingredients[pickerIndex] = it;
    go("editor");
  }
  function dispatch(action, val, b) {
    if (["library", "journal", "new", "editor", "detail"].includes(action)) {
      if (action === "new") draft = null;
      const returnToResults = action === "library" && screen === "database-food" && discovery?.hasRankedResults();
      go(action);
      if (returnToResults) discovery.restorePosition();
      return;
    }
    if(action==="personal-library"){personalLibrary=true;go("library");return;}
    if(action==="discover"){personalLibrary=false;go("library");return;}
    if (action === "favorites") {go("favorites"); return;}
    switch (action) {
      case "clear-favorite-search": searchFavorites(""); break;
      case "catalog-favorite":
        host.openRecipe({ type: "catalog", id: val });
        break;
      case "filters":
        openFilters(val || "");
        break;
      case "filter-demo":
        commitQuery(demoFilter);
        break;
      case "filter-cancel":
        go("library");
        main
          .querySelector("[data-act=filters]")
          ?.focus({ preventScroll: true });
        break;
      case "filter-apply":
        commitQuery(filterPending, !filterPending.trim());
        break;
      case "filter-clear":
        for (const [k] of activeEntries(filterPending))
          filterPending = updatePhrase(filterPending, k, null);
        focusFacet = "";
        draw(false);
        break;
      case "unfilter":
        commitQuery(updatePhrase(query, val, null));
        break;
      case "suggest-change":
        if (canSuggest !== null) commitQuery(canSuggest);
        break;
      case "mine": {
        const typed =
          /\bmy (?:own |saved )?recipes?\b|\b(?:i saved|i created|ive saved|my saved)\b/gi;
        if (scope === "mine" || typed.test(query)) {
          scope = "all";
          query = query.replace(typed, "").trim();
        } else scope = "mine";
        foodLimit = 3;
        persist();
        go("library");
        main.querySelector("[data-act=mine]")?.focus({ preventScroll: true });
        break;
      }
      case "browse":
        expanded = true;
        draw();
        break;
      case "example":
        query = exampleQuestion;
        foodLimit = 3;
        go("library");
        break;
      case "morefoods":
        foodLimit += 8;
        main.querySelector("[data-results]").innerHTML = queryResults();
        moreFoods(query, false);
        icons();
        break;
      case "open-query-swap": {
        const req = swapRequest(
          extract(query).rest,
          all().filter((r) => scope !== "mine" || isMine(r)),
        );
        startSwap(req.recipe, req.code, "library", query, req.replacement);
        break;
      }
      case "startswap":
        startSwap(
          get(val),
          null,
          screen === "detail" ? "detail" : "library",
          screen === "library" ? query : "",
        );
        break;
      case "scope-swap": {
        const [key, code] = val.split(":");
        startSwap(get(key), +code, "library", query);
        break;
      }
      case "try-in": {
        const code = swapTarget,
          candidate = getSwap().choice?.candidate.code;
        startSwap(get(val), code, "library", swapQuestion, candidate);
        break;
      }
      case "ingredient-swap":
        startSwap(null, selectedFood, "food");
        break;
      case "swap-back":
        go(swapFrom);
        break;
      case "explain-swap": {
        const { r, choice } = getSwap();
        if (!choice) break;
        b.disabled = true;
        Promise.all([
          calculateServing(r, 1),
          calculateServing(choice.recipe, 1),
        ])
          .then(([before, after]) => {
            if (b.isConnected)
              host.ask(
                "Explain this ingredient substitution: " +
                  choice.recipe.title +
                  ". Original and proposed index per 100 g: " +
                  before.index +
                  " and " +
                  after.index +
                  ". Protein per serving (g): " +
                  (before.nutrients[1003] ?? "unknown") +
                  " and " +
                  (after.nutrients[1003] ?? "unknown") +
                  ". Proposed ingredients: " +
                  choice.recipe.ingredients.map((i) => i.name).join(", "),
                r,
              );
          })
          .catch(() => announce("Could not load the calculation. Try again."))
          .finally(() => {
            b.disabled = false;
          });
        break;
      }
      case "review-swap": {
        const { r, choice } = getSwap();
        if (!choice || !currentSwap) break;
        draft = clone(choice.recipe);
        draft.id = id();
        draft.parentId = r.id;
        draft.parentTitle = r.title;
        draft.origin = "My kitchen";
        draft.version = 1;
        editorFrom = "swap";
        go("editor");
        break;
      }
      case "recipe":
        host.openRecipe({ type: saved[val] ? "saved" : "starter", id: val }, { replace: Boolean(recipeRoute) });
        break;
      case "return":
        host.closeRecipe();
        break;
      case "bookmark": {
        const recipe = get();
        const key = recipe.catalogId || currentId;
        const wasSaved = Object.hasOwn(catalogFavorites, key) || bookmarks.includes(key);
        if (wasSaved) {
          delete catalogFavorites[key];
          bookmarks = bookmarks.filter(k => k !== key);
        } else if (recipe.catalogId) catalogFavorites[key] = recipe.title;
        else bookmarks = [...bookmarks, key];
        persist();
        b.setAttribute("aria-pressed", String(!wasSaved));
        announce(wasSaved ? "Removed from Favorites." : "Added to Favorites.");
        break;
      }
      case "edit":
      case "review":
        beginEdit(get());
        break;
      case "nutrients":
        go("nutrients");
        break;
      case "food-methods":
        graph(b, val, inspected);
        break;
      case "graph":
        graph(b);
        break;
      case "manual":
        draft = {
          id: id(),
          title: "",
          origin: "My kitchen",
          kind: "Recipe",
          time: "",
          yield: 2,
          version: 1,
          steps: [],
          ingredients: [],
        };
        editorFrom = "new";
        go("editor");
        break;
      case "snapshot":
        go("camera");
        break;
      case "sample":
        startSnapshot();
        break;
      case "import":
        go("import");
        break;
      case "importsource":
        importRecipe(get(val));
        break;
      case "source-open":
        host.openRecipe({ type: "catalog", id: val });
        break;
      case "interpreted-search":
        commitQuery(val);
        break;
      case "source-search":
        void sourceRequest(b);
        break;
      case "importurl": {
        let recipe, slug;
        try {
          const url = new URL(main.querySelector("[data-field=url]").value);
          if (
            url.protocol === "https:" &&
            ["foodhero.org", "www.foodhero.org"].includes(url.hostname)
          ) {
            slug = url.pathname.match(/^\/recipes\/([a-z0-9-]+)\/?$/)?.[1];
            recipe = sources.find((r) => r.id === slug);
          }
        } catch {}
        if (recipe) importRecipe(recipe);
        else if (slug && host.onlineRecipes) void sourceRequest(b, slug);
        else
          main.querySelector("[data-error]").textContent =
            "Enter a Food Hero recipe URL, or write the recipe manually.";
        break;
      }
      case "canceledit":
        draft = null;
        go(editorFrom || "library");
        break;
      case "pickadd":
      case "pickreplace":
        pickerIndex = action === "pickadd" ? -1 : +val;
        foodQuery = pickerIndex >= 0 ? draft.ingredients[pickerIndex].name : "";
        go("picker");
        host.focusDiscoveryComposer(foodQuery);
        break;
      case "open-food-citation":
      case "inspect-database":
      case "pick-database":
        void databaseFoodAction(val, action === "pick-database", b);
        break;
      case "pick":
        chooseIngredient(+val);
        break;
      case "unmatched":
        chooseIngredient(null);
        break;
      case "remove":
        draft.ingredients.splice(+val, 1);
        draw(false);
        break;
      case "save":
        saveDraft();
        break;
      case "food":
        selectedFood = +val;
        foodBack = "library";
        go("food");
        break;
      case "foodback":
        go(foodBack);
        break;
      case "cook":
        saveCookingStep(step);
        go("cook");
        break;
      case "prevstep":
        saveCookingStep(Math.max(0, step - 1));
        draw();
        break;
      case "nextstep":
        if (step + 1 < get().steps.length) {
          saveCookingStep(step + 1);
          draw();
        } else if (recipeRoute?.type === "saved") {
          go("detail");
          host.reviewMeal(currentId);
        } else {
          notice = "Cooking complete.";
          go("detail");
        }
        break;
      case "assistant":
        host.focusDiscoveryComposer();
        break;
      case "kitchen-ingredients":
        host.reviewIngredients(currentId);
        break;
      case "review-logged":
        if (activeLog?.editable) host.reviewLoggedIngredients(activeLog.id);
        break;
      case "apply":
        draft = clone(change.recipe);
        editorFrom = "detail";
        go("editor");
        break;
      case "log":
        go("log");
        break;
      case "savelog": {
        const n = +main.querySelector("[data-field=logamount]").value;
        if (!(n > 0 && n <= get().yield)) {
          main.querySelector("[data-error]").textContent =
            "Enter a portion greater than zero and within the batch yield.";
          break;
        }
        const meal = main.querySelector("[data-field=meal]").value;
        if (!host.onlineRecipes) {
          host.logMeal(get(), n, meal);
          break;
        }
        b.disabled = true;
        const recipe = get();
        calculateServing(recipe, n)
          .then((totals) => {
            if (b.isConnected) host.logMeal(recipe, n, meal, totals);
          })
          .catch(() => {
            if (b.isConnected)
              main.querySelector("[data-error]").textContent =
                "Could not calculate this portion. Try again.";
          })
          .finally(() => {
            b.disabled = false;
          });
        break;
      }
      case "entry":
        host.openRecipe({ type: "meal", id: val });
        break;
      case "frommeal":
        draft = clone(activeLog.recipe);
        draft.id = id();
        draft.parentTitle = activeLog.recipe.title;
        draft.parentId = activeLog.recipe.id;
        draft.title = activeLog.recipe.title + " — journal version";
        draft.origin = "Journal meal";
        draft.ingredients = draft.ingredients.map((it) => ({
          ...it,
          amount:
            it.amount === "" || it.amount == null
              ? it.amount
              : Number(
                  ((it.amount * (activeLog.portion || draft.yield)) / draft.yield).toFixed(4),
                ),
        }));
        draft.yield = activeLog.portion || activeLog.recipe.yield;
        editorFrom = "detail";
        go("editor");
        break;
    }
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (b && root.contains(b)) dispatch(b.dataset.act, b.dataset.v, b);
  });
  function refineFilters(s) {
    const where = main.querySelector("[data-words-feedback]");
    const allowedKeys = isSwap(filterStart)
      ? ["diet", "exclude", "dairy", "gluten", "keepProtein"]
      : keys.filter((k) => k !== "keepProtein");
    const undo = s.match(
      /(?:remove|clear|drop|no) (?:the )?(time limit|time filter|protein minimum|fiber minimum|calorie limit|diet filter|source filter)/i,
    );
    let next = filterPending,
      edits = [];
    if (undo) {
      const key = {
        "time limit": "time",
        "time filter": "time",
        "protein minimum": "protein",
        "fiber minimum": "fiber",
        "calorie limit": "energy",
        "diet filter": "diet",
        "source filter": "source",
      }[undo[1].toLowerCase()];
      if (allowedKeys.includes(key)) {
        next = updatePhrase(next, key, null);
        edits.push(names[key] + " cleared");
      }
    }
    const newer = extract(undo ? s.replace(undo[0], "") : s).vals;
    for (const key of allowedKeys) {
      if (newer[key]) {
        next = updatePhrase(next, key, newer[key]);
        edits.push(label(key, newer[key]));
      }
    }
    if (!edits.length) {
      where.textContent = isSwap(filterStart)
        ? "Try “without milk” or “keep the protein”."
        : "Try “under 30 minutes”, “at least 12 g protein” or “remove the time limit”.";
      return;
    }
    filterPending = next;
    focusFacet =
      Object.keys(newer).find((k) =>
        [
          "protein",
          "fiber",
          "energy",
          "exclude",
          "dairy",
          "gluten",
          "source",
        ].includes(k),
      ) || "";
    draw(false);
    main.querySelector("[data-words-feedback]").textContent =
      edits.join(" · ");
    host.focusDiscoveryComposer();
  }
  root.addEventListener("input", (e) => {
    const el = e.target,
      field = el.dataset.field;
    if (screen === "filters" && (el.dataset.filter || el.dataset.op)) {
      pendingValue(el);
      return;
    }
    if (screen !== "editor" || !draft) return;
    if (field === "kind" || field === "time") draft[field] = el.value;
    if (field === "name") draft.title = el.value;
    if (field === "yield") draft.yield = el.value;
    if (field === "steps") draft.steps = el.value.split("\n");
    if (field === "amount")
      draft.ingredients[+el.dataset.index].amount =
        el.value === "" ? "" : +el.value;
    if (field === "unit") draft.ingredients[+el.dataset.index].unit = el.value;
    main.querySelector("[data-coverage]").textContent = coverageText(draft);
  });
  root.addEventListener("change", (e) => {
    const el = e.target;
    if (screen === "filters" && (el.dataset.filter || el.dataset.op)) {
      pendingValue(el);
      return;
    }
    if (el.dataset.field === "photo" && el.files?.[0]) {
      const file = el.files[0];
      void importSnapshot(file, el);
      return;
    }
    if (
      el.dataset.field === "swap-target" ||
      el.dataset.field === "swap-candidate"
    ) {
      if (el.dataset.field === "swap-target") {
        swapTarget = +el.value;
        swapCandidate = 0;
        swapSpecified = null;
      } else swapCandidate = +el.value;
      draw(false);
      main
        .querySelector('[data-field="' + el.dataset.field + '"]')
        ?.focus({ preventScroll: true });
      return;
    }
    if (el.dataset.field === "portion") {
      const section = el.closest("details").dataset.recipeSection;
      portion = +el.value;
      draw(false);
      const pick = main.querySelector(`[data-recipe-section="${section}"] [data-field=portion]`);
      pick.closest("details").open = true;
      pick.focus({ preventScroll: true });
    }
    if (el.dataset.field === "berry") {
      const row = get().ingredients.find(item => item.choices);
      const picked = row.choices.find(([code]) => code === Number(el.value));
      if (!picked) return;
      [row.code, row.name] = picked;
      draw(false);
      main.querySelector("[data-field=berry]")?.focus({ preventScroll: true });
    }
    if (el.dataset.field === "check") {
      if (el.checked) checks.add(+el.dataset.index);
      else checks.delete(+el.dataset.index);
    }
  });
  draw(false);
  return {
    showRecipe, closeRecipe, updateRecipe,
    openSnapshot(file) {
      go("camera");
      void importSnapshot(file, main.querySelector('[data-field="photo"]'));
    },
    openInflammation(search) {
      if (!discovery) return;
      personalLibrary = false;
      if (screen !== "library" || main.dataset.page !== "discovery") go("library");
      discovery.openInflammation(search);
    },
    openConversation(thread) {
      if (!discovery) return;
      personalLibrary = false;
      if (screen !== "library" || main.dataset.page !== "discovery") go("library");
      discovery.openConversation(thread);
    },
  };
}
