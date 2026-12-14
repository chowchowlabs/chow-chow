import { replyToolbar } from "../chat-output.mjs";
import media from "./recipe-media.json";
import { renderIcons } from "./icons.mjs";
import { recipeDisplayName } from "../recipe-context.mjs";
import { recipeMethods } from "./recipe-method-model.mjs";
import { recipeHash } from "./recipe-route.mjs";
import { catalogRequest } from "./database-client.mjs";
import { chatCitations } from "../citations.mjs";
import { createLibrarySplit } from "./library-split.mjs";
export function createDiscovery(documents, profile, {compose, focusComposer, clearComposer, starterImage, history: conversations, turnAction, openRecipe, openFood}) {
  const split = createLibrarySplit();
  const remote = !Array.isArray(documents);
  const root = document.createElement("section");
  root.id = "chow-chow-phone";
  root.innerHTML = `  <div class="ap-browse">
  <div class="ap-search-modes" role="group" aria-label="Library search mode">
   <button type="button" data-do="filters" aria-expanded="false" aria-controls="ap-filters"><i data-lucide="sliders-horizontal" aria-hidden="true"></i> Filters</button>
   ${remote ? '<button type="button" data-do="inflammation">Inflammation</button>' : ""}
  </div>
  <form id="ap-filters" class="ap-keywords" role="search" aria-label="Search with filters" hidden>
   <div class="ap-fields">
    ${remote ? `<label>Search for<select name="type"><option value="recipes">Recipes</option><option value="ingredients">Ingredients</option></select></label>` : ""}
    ${remote ? `<label>Inflammation method<select name="method"><option value="">Any</option>${recipeMethods.map(method => `<option value="${method.id}">${method.label}</option>`).join("")}</select></label>
    <label data-fii-order hidden>FII results<select name="order"><option value="all">All coverage</option><option value="low">Lowest first</option><option value="high">Highest first</option></select></label>` : ""}
    <label data-only-recipes>Include ingredients<input type="text" name="include" maxlength="160" placeholder="e.g. lentils, carrots"></label>
    <label data-only-recipes>Exclude ingredients<input type="text" name="exclude" maxlength="160" placeholder="e.g. onion, garlic"></label>
    <label data-only-recipes>Max total time (minutes)<input type="number" name="time" min="1" max="999" placeholder="Any"></label>
   </div>
   <div class="ap-filter-actions">
    <label data-only-recipes><input type="checkbox" name="soup"> Soups only</label>
    <button type="button" data-do="reset">Clear</button>
    <button class="ap-apply" type="submit"><i data-lucide="search" aria-hidden="true"></i> <span data-search-label>Search recipes</span></button>
   </div>
  </form>
   <section id="ap-matches" class="ap-matches" aria-label="Recipe matches">
    <div class="ap-tabs view-switch" role="tablist" aria-label="Result type">
     <button id="ap-recipes-tab" type="button" role="tab" aria-controls="ap-list" aria-selected="true" data-tab="recipes">Recipes</button>
     <button id="ap-ingredients-tab" type="button" role="tab" aria-controls="ap-list" aria-selected="false" data-tab="ingredients">Ingredients</button>
    </div>
    <div class="ap-meta" role="status" aria-live="polite"></div>
    <div class="ap-facets" aria-label="Applied filters"></div>
    <p class="ap-ranked-info" hidden></p>
    <div id="ap-list" role="tabpanel" aria-labelledby="ap-recipes-tab"></div>
   </section>
  </div>
  `;
  const get = (s) => root.querySelector(s),
    all = (s) => Array.from(root.querySelectorAll(s));
  function record(d) {
    const starterId = d.source === "starter" && d.source_record_id?.split("/")[1];
    const image = media[d.slug]?.p || (starterId && (starterImage(starterId) || media[starterId]?.p));
    return {id:d.slug,n:d.title,d:d.steps || [],i:d.ingredients || [],y:d.yieldText,source:d.source || "Food Hero",
      url:d.url,m:d.minutes,cook:d.cookMinutes,prep:d.prepMinutes,document:d,p:image};
  }
  const records=(remote ? documents.items : documents).map(record);
  const priority = new Map(Object.keys(media).map((id, i) => [id, i]));
  records.sort(
    (a, b) =>
      Number(!!b.p) - Number(!!a.p) ||
      (priority.get(a.id) ?? Infinity) - (priority.get(b.id) ?? Infinity) ||
      a.n.localeCompare(b.n),
  );
  const norm = (s) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const aliases = {
    lentils: ["lentil", "lentils", "dal"],
    chickpeas: ["chickpea","chickpeas","garbanzo","garbanzos","chana"],
    rice: ["rice"],
    carrots: ["carrot", "carrots"],
    chicken: ["chicken"],
    potatoes: ["potato", "potatoes"],
    oats: ["oats", "oatmeal"],
    beans: ["beans", "bean"],
    broccoli: ["broccoli"],
    onion: ["onion", "onions"],
    celery: ["celery"],
    milk: ["milk"],
    banana: ["banana", "bananas"],
    apples: ["apple", "apples"],
    spinach: ["spinach"],
    tofu: ["tofu"],
    corn: ["corn"],
    peas: ["peas", "pea"],
    garlic: ["garlic"],
    pumpkin: ["pumpkin"],
    barley: ["barley"],
    broth: ["broth", "stock"],
    tomato: ["tomato", "tomatoes"],
    cheese: ["cheese"],
    yogurt: ["yogurt"],
    eggs: ["egg", "eggs"],
    lemon: ["lemon", "lemons"],
    "sweet potato": ["sweet potato", "sweet potatoes"],
    quinoa: ["quinoa"],
    zucchini: ["zucchini"],
    cucumber: ["cucumber"],
    cabbage: ["cabbage"],
    fish: ["fish", "salmon", "tuna"],
    ginger: ["ginger"],
    cinnamon: ["cinnamon"],
    water: ["water"],
  };
  const has = (text, word) => (" " + text + " ").includes(" " + word + " ");
  const wordMatch = (text, key) =>
    (aliases[key] || [key]).some((w) => has(text, w));
  function annotate(r) {
    r.text=norm(r.i.join(" "));
    r.keys=Object.keys(aliases).filter(k=>wordMatch(r.text,k));
    r.soup=has(norm(r.n),"soup");
    return r;
  }
  records.forEach(annotate);
  const byId = new Map(records.map((r) => [r.id, r]));
  const searchState = () => ({
    query: "",
    ranking: null,
    page: remote ? documents : null,
    pending: "",
    error: "",
    listTop: 0,
    soup: false,
    ingredient: "",
    time: null,
    strict: false,
    tab: "recipes",
    take: 20,
  });
  function savedRecipe(recipe) {
    return recipe && {id: recipe.slug, n: recipe.title, m: recipe.minutes, source: recipe.source, i: [], keys: []};
  }
  function chatState(thread) {
    const saved = thread?.discover;
    const history = (thread?.messages || []).flatMap(message => [
      ...(message.q ? [{who: "user", text: message.q, media: message.media, recipeTitle: message.recipeTitle}] : []),
      ...(message.text ? [{
        who: "agent", reply: message, text: message.text, sources: message.catalogSources ?? [],
        recipe: savedRecipe(message.catalogRecipe), foodSources: message.foodSources, change: message.discoverChange,
        knowledge: message.knowledge, householdReason: message.householdReason, inflammationItems: message.inflammationItems,
        reportable: message.reportable, question: message.q,
      }] : []),
    ]);
    const lastRecipe = history.findLast(turn => turn.recipe)?.recipe;
    const restored = saved?.matches?.map(item => byId.get(item.slug) || {...savedRecipe(item), ...media[item.slug]});
    return {
      ...searchState(),
      id: thread?.id ?? null,
      message: thread?.messages.at(-1),
      firstNextOffset: saved?.resultPage?.nextOffset,
      turns: history,
      about: "",
      exclude: saved?.exclude || [],
      query: saved?.query || "",
      soup: saved?.soup || false,
      ingredient: saved?.ingredient || "",
      time: saved?.time ?? null,
      strict: saved?.strict || false,
      previousQuestion: saved?.previousQuestion || "",
      previousRecipe: saved?.previousRecipe || "",
      previousInflammation: saved?.previousInflammation,
      ranked: saved?.previousInflammation && history.findLast(turn => turn.inflammationItems)?.inflammationItems
        ? {type: saved.previousInflammation.type, method: saved.previousInflammation.method, items: history.findLast(turn => turn.inflammationItems).inflammationItems} : null,
      ...(remote && (restored || lastRecipe) ? {ranking: restored || [lastRecipe],
        page: {...documents, ...saved?.resultPage, more: saved?.resultPage?.more || false}} : {}),
    };
  }
  let state = chatState(conversations.thread);
  const openChats = new Map(state.id ? [[state.id, state]] : []);
  const keywords = {...searchState(), ingredients: [], exclude: [], type: "recipes", method: "", sort: "low"};
  let view = state;
  const keywordForm = get(".ap-keywords"),
    list = get("#ap-list");
  const esc = (s) =>
    String(s).replace(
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
  function rows(search = state) {
    const result = search.ranking || records;
    if (remote) return result;
    return result.filter(
      (r) =>
        (!search.soup || r.soup) &&
        (!search.ingredient ||
          search.ingredient
            .split(/\s+and\s+/)
            .every((term) => wordMatch(r.text, term))) &&
        (!search.ingredients || search.ingredients.every(term => wordMatch(r.text, term))) &&
        !search.exclude?.some(term => wordMatch(r.text, term)) &&
        (!search.time ||
          (r.m && (search.strict ? r.m < search.time : r.m <= search.time))),
    );
  }
  const countText = (n) => n.toLocaleString() + " " + (n === 1 ? "recipe" : "recipes");
  function timeLabel() {
    return (view.strict ? "Under " : "Up to ") + view.time + " min";
  }
  function renderTurn(turn) {
    const el = document.createElement("div");
    el.className = "ap-turn";
    el.dataset.who = turn.who;
    const label = turn.who === "user" ? "You" : "Chow Chow";
    const action = (id, title) => '<button type="button" data-turn-action="' + id + '">' + esc(title) + '</button>';
    const citations = chatCitations(turn.sources, esc, label => action("sources", label));
    const body = esc(turn.text).replace(/\[(S\d+)\]/g, (marker, key) => {
      const source = turn.foodSources?.[key];
      const match = /^\/foods\/([a-f0-9-]{36})(?:\?fdc=(\d+))?$/.exec(source?.href || "");
      return match ? '<button type="button" class="ap-recipe-link" data-act="open-food-citation" data-v="' +
        (match[2] ? "fdc/" + match[2] : "catalog/" + match[1]) + '" aria-label="Open ' + esc(source.name) +
        '" title="' + esc(source.name) + '">[' + key.slice(1) + ']</button>' : marker;
    });
    el.innerHTML = '<small>' + esc([label, turn.recipeTitle].filter(Boolean).join(" · ")) + '</small><p>' + body + '</p>' +
      (turn.media?.name ? '<small>' + esc(turn.media.name) + '</small>' : "") + citations +
      (turn.who === "agent" && turn.text ? replyToolbar('data-turn-action="rate"', turn.reply || turn,
        (turn.knowledge?.length || turn.householdReason ? action("guidance", "Why this?") : "") +
        (turn.reportable ? action("report", "Report this answer") : "")) : "");
    el.onclick = event => {
      const button = event.target.closest("[data-turn-action]");
      if (button) turnAction(button.dataset.turnAction, turn, button);
    };
    return el;
  }
  function append(who, text, change = "", sources = [], recipeId = "", media = null, chat = state, evidence = {}, replyTo = chat.message) {
    const recipe = byId.get(recipeId);
    const turn = {
      who, text, change, sources, recipe, media, ...evidence,
      question: who === "agent" ? replyTo?.q || "" : "",
    };
    chat.turns.push(turn);
    const newMessage = () => ({turnId: conversations.id(), stamp: Date.now(), q: "", text: "", ids: [], choices: []});
    let message;
    if (who === "user") {
      if (!chat.id) {
        chat.id = conversations.id();
        openChats.set(chat.id, chat);
        conversations.select(chat.id);
      }
      message = chat.message = {...newMessage(), q: text, media, ...evidence};
    } else if (chat.id) {
      message = {
        ...(replyTo && !replyTo.text ? replyTo : newMessage()), text, catalogSources: sources, discoverChange: change, ...evidence,
        ...(recipe ? {catalogRecipe: {slug: recipe.id, title: recipe.n, minutes: recipe.m, source: recipe.source}} : {}),
      };
      if (replyTo === chat.message) chat.message = message;
    }
    if (chat.id) {
      const {query, soup, ingredient, time, strict, previousQuestion, previousRecipe, previousInflammation} = chat;
      const saved = conversations.record(chat.id, message, {
        query, soup, ingredient, time, strict, previousQuestion, previousRecipe, previousInflammation,
        exclude: chat.exclude,
        ...(remote && chat.ranking ? {
          matches: chat.ranking.slice(0, 20).map(r => ({slug: r.id, title: r.n, minutes: r.m, source: r.source})),
          resultPage: {nextOffset: chat.firstNextOffset, screenedMatches: chat.page.screenedMatches, rules: chat.page.rules, eligibleCount: chat.page.eligibleCount, agentStatus: chat.page.agentStatus,
            more: chat.page.more || chat.ranking.length > 20},
        } : {}),
      });
      if (who === "agent") turn.reply = saved || message;
    }
    if (chat === state) split.showTurns(chat.turns, renderTurn);
    return turn.reply || message;
  }
  function beginRecipeQuestion(question, recipeTitle) {
    const chat = state;
    const message = append("user", question, "", [], "", null, chat, {recipeTitle});
    return (answer, foodSources) => append("agent", answer, "", [], "", null, chat, foodSources ? {foodSources} : {}, message);
  }
  function filtersChanged(previous) {
    const n = rows().length;
    state.about = "";
    state.take = 20;
    state.tab = "recipes";
    split.content.scrollTop = 0;
    return n === previous ? "" : previous + " → " + countText(n);
  }
  function summary() {
    const n = rows().length;
    if (!n)
      return "That leaves no matches. Which filter would you like to loosen?";
    if (state.time)
      return (
        countText(n) +
        " with a confirmed time " +
        (state.strict ? "under " : "of at most ") +
        state.time +
        " minutes. Recipes missing a time are left out."
      );
    if (state.soup && state.ingredient)
      return countText(n) + " for soups with " + state.ingredient + ".";
    if (state.soup)
      return (
        "I found " +
        countText(n) +
        " for soup. Is there an ingredient you’d like to use?"
      );
    if (state.ingredient)
      return (
        countText(n) + " list " + state.ingredient + " among their ingredients."
      );
    return "You can browse all " + countText(n) + " again.";
  }
  let returnPosition;
  function steps(r) {
    // The offline catalog stores comma-separated fragments and collapses adjacent list items.
    if (remote && r.source !== "Food Hero") return r.d;
    const joined = r.d.join(", ").trim();
    return joined
      .replace(/([.!?])(?=[A-Z“])/g, "$1\n")
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  function card(r) {
    return `<a href="${esc(recipeHash({type: "catalog", id: r.id}))}" data-recipe="${esc(r.id)}" class="ap-dish recipe-card">
      ${r.p ? `<img loading="lazy" src="${esc(r.p)}" alt="">` : ""}
      <span class="ap-name"><strong>${esc(recipeDisplayName(r.n))}</strong>
      <small>${esc([r.m != null && r.m + " min", sourceName(r)].filter(Boolean).join(" · "))}</small></span></a>`;
  }
  function sourceName(r) {
    if(r.source === "starter") return "Chow Chow";
    if(r.source!=="web") return r.source;
    try{return new URL(r.url).hostname.replace(/^www\./,"");}catch{return "Recipe source";}
  }
  function rankedCard(item, type, method = "fii") {
    const score = method === "fii" && Number.isFinite(item.percentile)
      ? `<strong class="ap-index">${item.percentile.toFixed(1)}<small> / 100</small></strong>` : "";
    const coverage = type === "ingredients" ? "USDA reference · Per 100 g" : [item.matched != null
      ? `${item.matched}/${item.required} ingredients matched${item.percentile == null ? " · " + (item.matched ? "Partial" : "Needs matches") : ""}`
      : "", item.minutes != null ? `${item.minutes} min` : "", item.source].filter(Boolean).join(" · ");
    const body = `<span class="ap-name"><strong>${esc(item.title)}</strong><small>${esc(coverage)}</small></span>${score}<span aria-hidden="true" class="ap-chevron">›</span>`;
    if (type === "ingredients") return `<button type="button" class="ap-dish ap-ranked" data-reference-food="${Number(item.code)}" data-method="${esc(method)}">${body}</button>`;
    if (!item.route) return "";
    const href = recipeHash(item.route) + "?section=chart" + (method && method !== "fii" ? "&method=" + encodeURIComponent(method) : "");
    return `<a href="${esc(href)}" class="ap-dish ap-ranked" data-ranked-recipe="${esc(item.route.id)}" data-route-type="${esc(item.route.type)}" data-method="${esc(method)}">${body}</a>`;
  }
  async function loadRecipe(id) {
    let recipe = byId.get(id);
    if (remote && !recipe?.enriched) {
      let response = await fetch("/api/library/item?" + new URLSearchParams({ id }));
      if (response.status === 404 && !id.startsWith("rc-")) {
        response = await fetch("/api/recipes/" + encodeURIComponent(id));
      }
      if (response.ok) {
        recipe = annotate({...record(await response.json()), enriched: true});
        byId.set(id, recipe);
      } else if (!recipe?.document) throw Error("Recipe unavailable.");
    }
    if (!recipe) return null;
    return {
      ...recipe.document,
      steps: steps(recipe),
      ingredients: recipe.i,
      image: recipe.p,
      source: recipe.source,
      publisher: sourceName(recipe),
    };
  }
  function savePosition() {
    returnPosition = { listTop: split.content.scrollTop, focus: document.activeElement };
  }
  function restorePosition() {
    if (!returnPosition) return;
    split.content.scrollTop = returnPosition.listTop;
    returnPosition.focus?.focus({ preventScroll: true });
    returnPosition = null;
  }
  function switchMode(next) {
    if (next === view) return;
    view.listTop = split.content.scrollTop;
    view = next;
    render();
    split.content.scrollTop = view.listTop;
  }
  function openConversation(thread) {
    const next = openChats.get(thread?.id) || chatState(thread);
    if (state !== next) {
      if (view === state) state.listTop = split.content.scrollTop;
      state = next;
      if (state.id) openChats.set(state.id, state);
      clearComposer();
    }
    view = state;
    conversations.select(state.id);
    render();
    split.content.scrollTop = state.listTop;
    focusComposer();
  }
  function aboutResults(question) {
    if (/^(?:find|show|suggest|recommend|search|make (?:it|them|those))\b/i.test(question)) return false;
    return /^(?:compare|explain|why|how (?:long|much|do|does)|what(?:’s|'s| is| are) (?:in|the ingredients|the (?:cook|prep) time)|which (?:one|of|is|uses|takes))\b/i.test(question) ||
      /^(?:do|does|did|are|is|can|could|would|what|which)\b.*\b(?:these|those|both|either|they|them|it|the first|the second|this recipe|that recipe|instead)\b/i.test(question);
  }

  async function sendFromComposer(question, options = {}) {
    const search = view;
    if (search.pending) return;
    if (!options.context && aboutResults(question) && !search.ranked) {
      const picks = rows(search);
      const message = append("user", question, "", [], "", options.media, state);
      const thread = state;
      const answer = picks.length ? await askAgent(question, null, search) : "Find a recipe first so I can answer about its ingredients or timing.";
      append("agent", answer, "", [], "", null, thread, {}, message);
      if (view === search) render();
      return;
    }
    if (search === keywords) {
      const chat = state;
      const message = append("user", question, "", [], "", options.media, chat);
      keywords.query = [question, options.context].filter(Boolean).join(" ").slice(0, 600);
      await applyKeywords();
      const count = keywords.ranked?.items.length ?? rows(keywords).length;
      append("agent", keywords.error || `Showing ${count} ${keywords.type}.`, "", [], "", null, chat, {}, message);
      return;
    }
    await tell(question, options);
  }

  function syncComposer() {
    if (!root.isConnected) return;
    compose({ send: sendFromComposer, pending: !!view.pending, scope: "discover",
      placeholder: view === keywords && keywords.type === "ingredients" ? "Search ingredients…" : "Search recipes or ask a question…",
    });
  }

  function render() {
    const isChat = view === state;
    split.showTurns(state.turns, renderTurn);
    syncComposer();
    for (const b of keywordForm.querySelectorAll("button")) b.disabled = !!view.pending;
    get(".ap-tabs").hidden = !isChat || Boolean(view.ranked);
    list.setAttribute("aria-busy", String(!!view.pending));
    get("[data-do=inflammation]")?.toggleAttribute("disabled", !!view.pending);
    const result = rows(view), c = new Map();
    for (const r of result)
      for (const k of r.keys || []) c.set(k, (c.get(k) || 0) + 1);
    for (const b of all("[data-tab]"))
      b.setAttribute("aria-selected", String(b.dataset.tab === view.tab));
    list.setAttribute("role", isChat ? "tabpanel" : "region");
    if (isChat) {
      list.setAttribute("aria-labelledby", "ap-" + view.tab + "-tab");
      list.removeAttribute("aria-label");
    } else {
      list.removeAttribute("aria-labelledby");
      list.setAttribute("aria-label", "Matching recipes");
    }
    const rankedInfo = get(".ap-ranked-info");
    rankedInfo.hidden = !view.ranked;
    if (view.ranked) {
      const ranked = view.ranked;
      const method = recipeMethods.find(item => item.id === ranked.method);
      list.removeAttribute("aria-labelledby");
      list.setAttribute("role", "region");
      list.setAttribute("aria-label", "Inflammation search results");
      get(".ap-facets").replaceChildren();
      get(".ap-meta").textContent = view.pending || view.error || `${(ranked.count ?? ranked.items.length).toLocaleString()} matching ${ranked.type}`;
      rankedInfo.textContent = method?.id === "fii"
        ? ranked.sort === "all" && ranked.type === "recipes" ? "Food Inflammation Index · Full, partial, and unscored recipe coverage" : "Food Inflammation Index · Equal-weight percentile among reference foods"
        : `${method?.name || "Method"} · Results have available inputs or classifications`;
      list.innerHTML = ranked.items.map(item => rankedCard(item, ranked.type, ranked.method)).join("") ||
        (!view.pending ? '<p class="ap-empty">No results with these filters.</p>' : "");
      if (ranked.more) list.insertAdjacentHTML("beforeend", '<button type="button" class="ap-more" data-do="more-ranked">More results ↓</button>');
      return;
    }
    const guidance = isChat && !result.length && view.page?.agentStatus === "guidance";
    get(".ap-meta").textContent =
      guidance ? "" :
      view.pending || view.error ||
      (view.tab === "ingredients" ? c.size + " ingredient groups" :
        view.page?.screenedMatches ? countText(result.length) + " shown" :
        remote ? countText(view.page.eligibleCount ?? view.page.catalogSize ?? result.length) : countText(result.length));
    const fs = isChat ? [
      ...(view.soup ? [["soup", "Soups"]] : []),
      ...(view.ingredient ? [["ingredient", view.ingredient]] : []),
      ...(view.time ? [["time", timeLabel()]] : []),
      ...(view.exclude || []).map(term => ["exclude:" + term, "Without " + term]),
    ] : [];
    if (remote && isChat) {
      for (const rule of view.page.rules || []) {
        const time = /^total_min (<=|<) (\d+)$/.exec(rule);
        const food = /^(?:contains |ingredient: )([a-z -]+)$/i.exec(rule);
        if (time && !view.time) fs.push(["query-time", (time[1] === "<" ? "Under " : "Up to ") + time[2] + " min"]);
        if (food && !view.ingredient) fs.push(["food:" + food[1], food[1]]);
      }
    }
    get(".ap-facets").innerHTML = fs
      .map(
        ([k, v]) =>
          '<button type="button" data-clear="' +
          esc(k) +
          '" aria-label="Remove ' +
          esc(v) +
          '">' +
          esc(v) +
          " ×</button>",
      )
      .join("");
    if (guidance) list.replaceChildren();
    else if (!result.length)
      list.innerHTML = '<p class="ap-empty">No matching recipes.</p>' +
        (isChat ? '<button type="button" class="ap-more" data-do="reset">Clear filters</button>' : "");
    else if (view.tab === "ingredients")
      list.innerHTML = [...c]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(
          ([k, n]) =>
            '<button class="ap-ingredient" type="button" data-food="' +
            esc(k) +
            '">' +
            esc(k[0].toUpperCase() + k.slice(1)) +
            "<small>" +
            countText(n) +
            "</small></button>",
        )
        .join("");
    else
      list.innerHTML =
        result.slice(0, view.take).map(card).join("") +
        (!view.error && (result.length > view.take || (remote && view.page.more))
          ? '<button type="button" class="ap-more" data-do="more">More recipes ↓</button>'
          : "");
    for (const b of all("[data-clear], [data-food], [data-do=more], [data-do=reset]"))
      b.disabled = !!view.pending;
  }
  async function askAgent(question, selected, chat) {
    chat.pending = "Working on your answer…";
    if (view === chat) render();
    try {
      const preview = selected ? [selected] : rows(chat).slice(0, 4);
      const hydrated = await Promise.all(preview.map(async r => {
        if (remote && !r.document) { await loadRecipe(r.id); return byId.get(r.id) || r; }
        return r;
      }));
      const picks = hydrated.map((r) => ({
        title: r.n, minutes: r.m, cookMinutes: r.cook, prepMinutes: r.prep,
        ingredients: r.i, steps: r.d,
      }));
      const response = await fetch("/api/library/discuss", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, turns: (chat.turns || state.turns).slice(-5).map(({who, text}) => ({who, text})), picks }),
        signal: AbortSignal.timeout(65000),
      });
      if (!response.ok) throw Error();
      return (await response.json()).answer;
    } catch {
      return "I couldn’t check those recipe details. Please try again.";
    } finally {
      chat.pending = "";
    }
  }
  // Resolve the culinary meaning only for broad comfort requests. Retain specifics such as cuisine or texture.
  function comfortQuery(text) {
    if (!/stomach|tummy|easy to digest/.test(text)) return "";
    const otherWords = text
      .replace(
        /\b(i|im|id|like|want|feel|looking|give|me|my|a|an|the|some|something|please|and|that|is|on|for|to|light|easy|gentle|stomach|tummy|digest|food|dish|meal|recipe|recipes)\b/g,
        "",
      )
      .trim();
    if (otherWords) return "";
    return "Soft texture, mild seasoning, rice and vegetables simmered until tender, plain oatmeal simmered in water, smooth puréed soup";
  }
  async function fetchMatches({search = state, more = false, explain = false} = {}) {
    if (search.pending) return;
    const isChat = search === state;
    const replyTo = search.message;
    const filters = {};
    if (search.soup) filters.soup = true;
    const ingredients = isChat ? search.ingredient.split(/\s+and\s+/).filter(Boolean) : search.ingredients;
    if (ingredients.length) filters.ingredients = ingredients;
    if (search.exclude?.length) filters.exclude = search.exclude;
    if (search.time !== null) filters.max_total = search.time;
    search.pending = more ? "Loading more recipes…" : "Searching the recipe catalog…";
    search.error = "";
    render();
    try {
      await conversations.ready();
      const prior = rows(search);
      const response = await fetch("/api/library/recommend", {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({
          question: search.query, profile, filters, offset: more ? (search.page.nextOffset ?? prior.length) : 0, limit: 20,
          ...(isChat ? {previousQuestion: search.previousQuestion, previousRecipe: search.previousRecipe,
            previousTitle: byId.get(search.previousRecipe)?.n, previousInflammation: search.previousInflammation, explain} : {mode: "keywords"}),
        }),
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok) throw Error();
      const received = await response.json();
      if (received.inflammation) {
        const ranked = received.inflammation;
        search.ranked = ranked;
        search.previousInflammation = {...ranked.search, result: ranked.result};
        search.previousRecipe = "";
        search.previousQuestion = "";
        append("agent", received.answer, "", received.sources, "", null, search, {
          inflammationItems: ranked.items.slice(0, 3).map(item => ({...item, method: ranked.method})),
        }, replyTo);
        return;
      }
      search.ranked = null;
      search.previousInflammation = null;
      const batch = received.items.map(record).map(annotate);
      for (const r of batch) byId.set(r.id, r);
      if (!more) search.firstNextOffset = received.nextOffset;
      search.page = received;
      search.ranking = more ? [...prior, ...batch] : batch;
      search.take = search.ranking.length;
      search.tab = "recipes";
      if (!more) {
        search.listTop = 0;
        if (view === search && root.isConnected) split.content.scrollTop = 0;
        if (isChat) {
          search.previousQuestion = received.effectiveQuestion || "";
          search.previousRecipe = received.items[0]?.slug || "";
          search.about = "";
          append("agent", received.answer || (batch.length
            ? search.query ? "First match: " + recipeDisplayName(batch[0].n) + "." : "Browse the recipe catalog."
            : "No recipes meet these filters."), "", received.sources, batch[0]?.id, null, search, {
              knowledge: received.knowledge, householdReason: received.householdReason,
              reportable: Boolean(received.answer && search.query),
            }, replyTo);
        }
      }
    } catch {
      const message = "The recipe catalog could not complete this request. Please try again.";
      search.error = message;
      if (isChat) append("agent", message, "", [], "", null, search, {}, replyTo);
    } finally {
      search.pending = "";
      if (view === search) render();
    }
  }
  function applyKeywords() {
    if (remote && (keywords.method || keywords.type === "ingredients")) return fetchRanked(keywords);
    keywords.ranked = null;
    if (remote) return fetchMatches({search: keywords});
    const words = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    const terms = words(keywords.query);
    keywords.ranking = keywords.query ? records.filter(r => {
      const searchable = new Set(words([r.n, ...r.i].join(" ")));
      return terms.length && terms.every(term => searchable.has(term));
    }) : null;
    keywords.tab = "recipes";
    keywords.take = 20;
    split.content.scrollTop = 0;
    render();
  }
  async function fetchRanked(search, more = false) {
    if (search.pending) return;
    const ranked = search.ranked;
    const request = search === keywords
      ? {type: search.type, query: search.query, method: search.method || "fii", sort: search.sort,
        include: search.ingredients, exclude: search.exclude, soup: search.soup, time: search.time}
      : ranked.search;
    search.pending = more ? "Loading more results…" : "Searching the inflammation index…";
    search.error = "";
    if (!more) {
      search.ranked = { ...request, items: [] };
      if (view === search && root.isConnected) split.content.scrollTop = 0;
    }
    render();
    try {
      const response = await catalogRequest("inflammation", { ...request, offset: more ? ranked.items.length : 0 });
      search.ranked = { ...response, search: request, items: more ? [...ranked.items, ...response.items] : response.items };
    } catch {
      search.error = "Inflammation search is unavailable. Try again.";
    } finally {
      search.pending = "";
      if (view === search) render();
    }
  }
  function keywordFields() {
    const fields = keywordForm.elements;
    const ingredients = fields.type?.value === "ingredients";
    for (const label of keywordForm.querySelectorAll("[data-only-recipes]")) {
      label.hidden = ingredients;
      label.querySelector("input").disabled = ingredients;
    }
    const order = keywordForm.querySelector("[data-fii-order]");
    if (order) order.hidden = fields.method.value !== "fii" && !(ingredients && !fields.method.value);
    get("[data-search-label]").textContent = ingredients ? "Search ingredients" : "Search recipes";
  }
  function openInflammation(search = {type: "recipes", method: "fii", sort: "all"}) {
    if (!remote) return;
    const fields = keywordForm.elements;
    fields.type.value = search.type;
    fields.method.value = recipeMethods.some(method => method.id === search.method) ? search.method : "fii";
    fields.order.value = ["high", "low"].includes(search.sort) ? search.sort : "all";
    keywords.query = search.query || "";
    setFiltersOpen(true);
    fields.include.value = search.include?.join(", ") || "";
    fields.exclude.value = search.exclude?.join(", ") || "";
    fields.time.value = search.time ?? "";
    fields.soup.checked = Boolean(search.soup);
    keywordFields();
    switchMode(keywords);
    keywordForm.requestSubmit();
  }
  async function remoteTurn(value, selected, chat) {
    const q=norm(value);
    if(/^(?:show|see|browse) (?:me )?(?:all|everything)|^clear (?:all )?filters$/.test(q)){
      chat.exclude=[];chat.previousInflammation=null;chat.query="";chat.previousQuestion="";chat.previousRecipe="";chat.soup=false;chat.ingredient="";chat.time=null;chat.strict=false;chat.about="";
    }else if(selected && /(?:swap|replace|substitut|instead|how long|what is in)/.test(q)){
      chat.previousRecipe=selected.id;chat.previousQuestion=selected.n;chat.query=value;
    }else if(/^remove time limit|^time is flexible/.test(q)){chat.time=null;chat.strict=false;chat.previousQuestion="";chat.query=chat.query.replace(/(?:under|within|at most|up to) \d+ minutes?/ig,"");}
    else if(/^(?:any ingredient|remove ingredient)$/.test(q)){chat.ingredient="";}
    else {chat.query=value;chat.about="";}
    await fetchMatches({search: chat});
  }
  async function tell(text, {context = "", media = null} = {}) {
    const chat = state;
    if (chat.pending) return;
    const value = text.trim().slice(0, 540);
    if (!value) return;
    const q = norm(value),
      before = rows(chat).length,
      selected = byId.get(chat.about);
    let reply = "",
      change = "",
      applied = false;
    append("user", value, "", [], "", media, chat);
    if (remote) {
      await remoteTurn(context ? `${value} ${context}`.slice(0, 600) : value, selected, chat);
      return;
    }
    if (
      /(show|see|browse) (me )?(all|everything)|clear (all )?filters/.test(q)
    ) {
      Object.assign(chat, {
        soup: false,
        ingredient: "",
        time: null,
        strict: false,
      });
      chat.ranking = null;
      applied = true;
    } else if (/remove.*time|no time limit|time is flexible/.test(q)) {
      chat.time = null;
      chat.strict = false;
      applied = true;
    } else if (/any ingredient|remove.*ingredient/.test(q)) {
      chat.ingredient = "";
      applied = true;
    } else if (/broaden|show more|expand/.test(q)) {
      if (chat.time || chat.ingredient || chat.soup) {
        if (chat.time) chat.time = null;
        else if (chat.ingredient) chat.ingredient = "";
        else chat.soup = false;
        applied = true;
      } else
        reply =
          "All " +
          countText(records.length) +
          " are available. Scroll the recipe list to browse.";
    } else if (selected && /how long|how much time/.test(q))
      reply = selected.m
        ? "The listed time is " + selected.m + " minutes."
        : "The catalog does not give a confirmed total time.";
    else if (selected && /what.*in|ingredients?|what.*need/.test(q))
      reply =
        selected.n +
        " calls for " +
        selected.i.slice(0, 5).join(", ") +
        (selected.i.length > 5
          ? ", plus " + (selected.i.length - 5) + " more listed ingredients."
          : ".");
    else if (selected && /how do i make|how.*cook|what.*step/.test(q)) {
      const directions = selected.d
        .join(", ")
        .replace(/\.\s*(?=[A-Z])/g, ". ")
        .replace(/Wash hands with soap and water\.?\s*/gi, "")
        .trim();
      reply =
        directions.length > 365
          ? directions.slice(0, 365).replace(/\s+\S*$/, "") + "…"
          : directions;
    } else if (
      /brown rice/.test(q) &&
      /use|instead|swap|replace/.test(q) &&
      (chat.about === "quick-chicken-rice-soup" ||
        q.includes("chicken rice soup"))
    )
      reply =
        "Yes. Food Hero’s chicken rice soup variation simmers brown rice for about 45 minutes, until tender. The original recipe takes 35 minutes total.";
    else if (/instead|swap|replace|substitut/.test(q) && !selected)
      reply =
        "Open a recipe and choose Ask about this recipe to discuss a substitution.";
    else if (/which.*(quick|fast)|how long/.test(q)) {
      const best =
        selected ||
        rows(chat)
          .filter((r) => r.m)
          .sort((a, b) => a.m - b.m)[0];
      reply = best?.m
        ? best.n +
          " takes " +
          best.m +
          " minutes" +
          (selected ? "." : ", the shortest confirmed time in these matches.")
        : "I don’t have a confirmed total time for that selection.";
    } else if (
      /allerg|without|\bno\b|gluten free|dairy free|vegan|vegetarian/.test(q)
    )
      reply =
        "I can show the listed ingredients for a dish. Dietary exclusions need a verified ingredient list.";
    else if (
      selected ||
      /^(why|what is|which|compare|how much|how do)\b/.test(q)
    ) {
      reply = await askAgent(value, selected, chat);
    } else {
      const tm = q.match(
        /(under|less than|within|up to|have|at most) (\d{1,3}) ?(?:min|minutes?)/,
      );
      const soup = /\bsoups?\b/.test(q);
      const ingredients = Object.keys(aliases).filter((k) => wordMatch(q, k));
      const found = ingredients
        .filter(
          (k) => !ingredients.some((other) => other !== k && other.includes(k)),
        )
        .join(" and ");
      if (soup || found || (tm && +tm[2] > 0)) {
        if (soup) chat.soup = true;
        if (found) chat.ingredient = found;
        if (tm && +tm[2] > 0) {
          chat.time = +tm[2];
          chat.strict = /under|less than/.test(tm[1]);
        }
        applied = true;
      } else {
        chat.pending = "Searching the recipe catalog…";
        render();
        try {
          const response = await fetch(
            "/api/library/similar?" +
              new URLSearchParams({
                q: comfortQuery(q) || value,
              }),
            { signal: AbortSignal.timeout(12000) },
          );
          if (!response.ok) throw Error();
          const ids = await response.json();
          const rankedIds = new Set(ids);
          chat.ranking = ids
            .map((id) => byId.get(id))
            .filter(Boolean)
            .concat(records.filter((r) => !rankedIds.has(r.id)));
          chat.take = 20;
          chat.tab = "recipes";
          chat.listTop = 0;
          if (view === chat) split.content.scrollTop = 0;
          reply = await askAgent(value, null, chat);
        } catch {
          reply =
            "Similarity search is unavailable. You can still browse or filter by ingredient.";
        } finally {
          chat.pending = "";
        }
      }
    }
    if (applied) {
      change = filtersChanged(before);
      reply = summary();
    }
    append("agent", reply, change, [], "", null, chat);
    if (view === chat) render();
  }
  function setFiltersOpen(open) {
    keywordForm.hidden = !open;
    get("[data-do=filters]").setAttribute("aria-expanded", String(open));
  }
  function clearFilter(k) {
    if (view.pending) return;
    const before = rows(view).length;
    const oldIngredient = view.ingredient;
    if (k === "soup") view.soup = false;
    if (k.startsWith("exclude:")) view.exclude = view.exclude.filter(term => term !== k.slice(8));
    if (k === "ingredient") view.ingredient = "";
    if (k === "time") {
      view.time = null;
      view.strict = false;
    }
    if (remote) {
      let query = view.previousQuestion || view.query;
      if (k === "time" || k === "query-time") query = query.replace(/(?:under|less than|within|at most|up to|in)?\s*\d+\s*(?:min(?:ute)?s?|hours?)\b/gi, "");
      if (k === "soup") query = query.replace(/\bsoups?\b/gi, "");
      if (k.startsWith("food:") || k === "ingredient") {
        const terms = k.startsWith("food:") ? [k.slice(5)] : oldIngredient.split(" and ");
        for (const term of terms) {
          const names = Object.values(aliases).find(group => group.includes(term)) || [term];
          for (const name of names) {
            const pattern = name.replace(/[^a-z -]/gi, "").trim();
            if (pattern) query = query.replace(new RegExp("\\b" + pattern + "s?\\b", "gi"), "");
          }
        }
      }
      view.query = query.trim();
      view.previousQuestion = view.previousRecipe = "";
      fetchMatches();
      return;
    }
    const d = filtersChanged(before);
    append("filter", summary(), d);
    render();
  }
  root.addEventListener("click", (e) => {
    const rankedRecipe = e.target.closest("[data-ranked-recipe]");
    if (rankedRecipe) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openRecipe({type: rankedRecipe.dataset.routeType, id: rankedRecipe.dataset.rankedRecipe}, "chart", rankedRecipe.dataset.method);
      return;
    }
    const recipeLink = e.target.closest("[data-recipe]");
    if (recipeLink) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openRecipe(recipeLink.dataset.recipe);
      return;
    }
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.referenceFood) { openFood(b.dataset.referenceFood, b, b.dataset.method); return; }
    if (b.dataset.tab) {
      view.tab = b.dataset.tab;
      split.content.scrollTop = 0;
      render();
      return;
    }
    if (b.dataset.clear) {
      clearFilter(b.dataset.clear);
      return;
    }
    if (b.dataset.food) {
      const prompt = "With " + b.dataset.food;
      sendFromComposer(prompt);
      return;
    }
    switch (b.dataset.do) {
      case "inflammation": openInflammation(); break;
      case "filters": setFiltersOpen(keywordForm.hidden); break;
      case "more-ranked": fetchRanked(view, true); break;
      case "more": {
        if(remote){fetchMatches({search:view, more:true});break;}
        const top = split.content.scrollTop,
          old = view.take;
        view.take += 20;
        render();
        split.content.scrollTop = top;
        list.querySelectorAll(".ap-dish")[old]?.focus({ preventScroll: true });
        break;
      }
      case "reset":
        keywordForm.reset();
        Object.assign(keywords, {query: "", ingredients: [], exclude: [], soup: false, time: null, type: "recipes", method: "", sort: "low", ranked: null});
        keywordFields();
        switchMode(state);
        tell("Show all recipes");
        focusComposer();
        break;
    }
  });
  keywordForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (view.pending) return;
    const fields = keywordForm.elements;
    const ingredients = (field) => field.value.split(",").map(term => term.trim()).filter(Boolean);
    const include = ingredients(fields.include), exclude = ingredients(fields.exclude);
    for (const [field, terms] of [[fields.include, include], [fields.exclude, exclude]]) {
      if (terms.length > 12 || terms.some(term => term.length >= 80)) {
        field.setCustomValidity("Enter up to 12 ingredients separated by commas. Keep each under 80 characters.");
        field.reportValidity();
        return;
      }
    }
    keywords.type = fields.type?.value || "recipes";
    keywords.method = fields.method?.value || "";
    keywords.sort = fields.order?.value || "low";
    keywords.ingredients = keywords.type === "recipes" ? include : [];
    keywords.exclude = keywords.type === "recipes" ? exclude : [];
    keywords.soup = keywords.type === "recipes" && fields.soup.checked;
    keywords.time = keywords.type === "recipes" && fields.time.value ? fields.time.valueAsNumber : null;
    if (keywords.type === "recipes" && !keywords.method) {
      switchMode(state);
      Object.assign(state, {ingredient: include.join(" and "), exclude, soup: keywords.soup, time: keywords.time, strict: false});
      if (remote) fetchMatches();
      else render();
      return;
    }
    switchMode(keywords);
    applyKeywords();
  });
  keywordForm.addEventListener("change", keywordFields);
  keywordForm.addEventListener("input", (event) => event.target.setCustomValidity(""));
  keywordForm.addEventListener("reset", () => {
    for (const field of [keywordForm.elements.include, keywordForm.elements.exclude]) field.setCustomValidity("");
  });
  get(".ap-tabs").addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const t =
        e.key === "Home"
          ? "recipes"
          : e.key === "End"
            ? "ingredients"
            : view.tab === "recipes"
              ? "ingredients"
              : "recipes";
      get('[data-tab="' + t + '"]').click();
      get('[data-tab="' + t + '"]').focus();
    }
  });
  render();
  renderIcons(root);
  return { root, split, get conversationId() { return state.id; }, beginRecipeQuestion, syncComposer, openConversation, loadRecipe, savePosition, restorePosition,
    openInflammation, hasRankedResults: () => Boolean(view.ranked) };
}
