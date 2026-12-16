// Edges carry batch quantities, never totals. Each view rebuilds its own index.
export function normalize(text) {
  return String(text)
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function has(text, word) {
  return (" " + normalize(text) + " ").includes(" " + normalize(word) + " ");
}
export function grams(food, quantity, unit) {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const weights = food?.grams ?? {};
  const volume = { cup: 48, tbsp: 3, tsp: 1 };
  const factor = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 }[unit] ?? weights[unit];
  if (Number.isFinite(factor)) return factor * quantity;
  for (const [u, n] of Object.entries(volume)) {
    if (weights[u] && volume[unit]) return (quantity * weights[u] * volume[unit]) / n;
  }
  return null;
}
export function calculate(data, recipe, servings = 1) {
  if (!Number.isFinite(servings) || servings <= 0 || !(recipe.servings > 0))
    throw Error("Check the portion size.");
  const rows = recipe.inputs.map(([name, quantity, unit]) => {
    const food = Object.hasOwn(data.foods, name) ? data.foods[name] : null;
    const mass = grams(food, quantity, unit);
    const portion = mass === null ? null : (mass * servings) / recipe.servings;
    const values = {};
    for (const key of Object.keys(data.units)) {
      const value = food?.per100g[key];
      values[key] = portion === null || !Number.isFinite(value) ? null : (value * portion) / 100;
    }
    return { name, quantity, unit, food, portion, values };
  });
  const totals = {};
  for (const key of Object.keys(data.units)) {
    const known = rows.map((r) => r.values[key]).filter(Number.isFinite);
    totals[key] = {
      value: known.length ? known.reduce((a, b) => a + b, 0) : null,
      known: known.length,
      complete: known.length === rows.length && !!rows.length,
    };
  }
  return { rows, totals };
}
export function buildGraph(data, added = [], personal = []) {
  const recipes = [
    ...personal,
    ...data.recipes.filter((r, i) => i < data.initialCount || added.includes(r.id)),
  ];
  const edges = new Map(),
    byId = new Map();
  for (const r of recipes) {
    byId.set(r.id, r);
    for (const [name] of r.inputs) {
      if (!edges.has(name)) edges.set(name, new Set());
      edges.get(name).add(r.id);
    }
  }
  const aliases = new Map();
  for (const [name, food] of Object.entries(data.foods)) {
    for (const a of [name, ...food.aliases]) aliases.set(normalize(a), name);
  }
  for (const name of edges.keys()) aliases.set(normalize(name), name);
  const resolve = (x) =>
    aliases.get(normalize(x)) ?? aliases.get(normalize(x).replace(/s$/, "")) ?? normalize(x);
  function related(recipe) {
    const own = new Set(recipe.inputs.map((i) => i[0]));
    return recipes
      .filter((r) => r.id !== recipe.id)
      .map((r) => {
        const other = new Set(r.inputs.map((i) => i[0]));
        const common = [...other].filter((i) => own.has(i));
        return { recipe: r, common, score: common.length / new Set([...own, ...other]).size };
      })
      .filter((x) => x.common.length)
      .sort((a, b) => b.score - a.score);
  }
  function namesIn(text) {
    let rest = " " + normalize(text) + " ";
    const found = [];
    for (const [a, name] of [...aliases].sort((a, b) => b[0].length - a[0].length)) {
      for (const noun of [a, a + "s"]) {
        if (rest.includes(" " + noun + " ")) {
          found.push(name);
          rest = rest.replaceAll(" " + noun + " ", " ");
        }
      }
    }
    return [...new Set(found)];
  }
  function filter(include, exclude) {
    const contains = (r, name) =>
      r.inputs.some(
        ([ingredient]) => ingredient === name || data.foods[ingredient]?.groups?.includes(name),
      );
    return recipes.filter(
      (r) => include.every((n) => contains(r, n)) && !exclude.some((n) => contains(r, n)),
    );
  }
  return { recipes, edges, byId, aliases, resolve, related, namesIn, filter };
}
const unitMap = {
  gram: "g",
  grams: "g",
  kilograms: "kg",
  kilogram: "kg",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  cups: "cup",
  cloves: "clove",
  pieces: "each",
  piece: "each",
  slices: "slice",
  ounces: "oz",
  pounds: "lb",
};
function positive(x) {
  return typeof x === "number" && Number.isFinite(x) && x > 0 && x <= 100000;
}
function edit(graph, recipe, changes, create) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 40)
    throw Error("I need ingredient names and amounts to build that version.");
  let inputs = recipe.inputs.map((row) => [...row]);
  const warnings = [];
  for (const { op, food, amount, unit } of changes) {
    if (typeof food !== "string" || !normalize(food)) throw Error("An ingredient name is missing.");
    const name = graph.resolve(food);
    const matching = inputs.filter((i) => i[0] === name);
    if (op === "remove" || op === "set") inputs = inputs.filter((i) => i[0] !== name);
    if (op === "remove" || op === "scale") {
      if (!matching.length) {
        warnings.push(name + " was not listed.");
        continue;
      }
      if (op === "scale") {
        if (!positive(amount)) throw Error("I need a positive multiplier.");
        for (const row of matching) if (row[1] != null) row[1] *= amount;
      }
    } else if (op === "add" || op === "set") {
      if (amount != null && !positive(amount)) throw Error("Use a positive amount or omit the ingredient.");
      const u = normalize(unit ?? "");
      inputs.push([name, amount ?? null, amount == null ? "unspecified" : (unitMap[u] ?? (u || "each"))]);
    } else throw Error("Unrecognized change.");
  }
  if (!inputs.length || (!create && JSON.stringify(inputs) === JSON.stringify(recipe.inputs)))
    throw Error("No ingredient change matched. Check the recipe and ingredient names.");
  return { inputs, warnings };
}
export function interpret(data, graph, current, question, plan) {
  const intent = plan.intent;
  if (intent === "intersection") {
    const matches = plan.ids.map((id) => graph.byId.get(id)).filter(Boolean);
    if (matches.length !== 2) throw Error("Select two recipes in the current library.");
    const common = [...new Set(matches[0].inputs.map((row) => row[0]))].filter((n) =>
      graph.edges.get(n)?.has(matches[1].id),
    );
    return {
      title: common.length ? "Shared ingredients · " + common.join(", ") : "No shared listed ingredients",
      rows: matches.map((recipe) => ({ recipe })),
    };
  }
  if (!["rank", "similar", "inspect", "change", "create", "search"].includes(intent))
    throw Error("Please describe the food or ask about listed ingredients.");
  const direct = graph.recipes
    .filter((r) => has(question, r.title))
    .sort((a, b) => b.title.length - a.title.length);
  const requested = direct[0]?.title ?? plan.target;
  const mine = plan.personal === true || /\b(my|mine|usual)\b/i.test(question);
  const candidates = graph.recipes.filter((r) => normalize(requested) === normalize(r.title));
  const versions = candidates.filter((r) => !r.private);
  const personal = candidates.find((r) => r.private);
  const selected = versions.find((r) => r.id === current.id);
  if (
    ["inspect", "similar", "change"].includes(intent) &&
    direct.length &&
    versions.length > 1 &&
    !selected &&
    !(mine && personal)
  ) {
    return { title: "Choose a source, then ask again", rows: versions.map((recipe) => ({ recipe })) };
  }
  const explicitCurrent =
    /\b(this|that|it|these|mine|same|instead|more|less|add|omit|remove|skip|double|halve|swap|replace|without|its)\b/i.test(
      question,
    );
  const base =
    (mine ? personal : null) ??
    selected ??
    versions[0] ??
    candidates[0] ??
    (explicitCurrent &&
    !direct.length &&
    (!requested || requested === "current" || normalize(current.title) === normalize(requested))
      ? current
      : null);
  const matches = (xs) =>
    Array.isArray(xs) ? xs.filter((x) => typeof x === "string" && normalize(x)).map(graph.resolve) : [];
  if (intent === "search" || intent === "rank") {
    const include = new Set(matches(plan.include)),
      exclude = new Set(matches(plan.exclude));
    const [before, ...after] = question.split(
      /\b(?:without|excluding|but no|no|doesn't contain|don't contain)\b/i,
    );
    if (!direct.length) {
      for (const n of graph.namesIn(before)) {
        include.add(n);
        if (!after.length && !/\b(exclude|free|omit|avoid|except|skip)\b/i.test(question))
          exclude.delete(n);
      }
      for (const n of graph.namesIn(after.join(" "))) exclude.add(n);
    }
    for (const n of exclude) include.delete(n);
    for (const n of exclude)
      if (!graph.filter([n], []).length)
        throw Error("I can’t verify exclusions for " + n + " in this graph.");
    let rows = graph.filter([...include], [...exclude]).map((recipe) => ({ recipe }));
    let title = [
      include.size ? "With " + [...include].join(" + ") : "",
      exclude.size ? "Without " + [...exclude].join(" + ") : "",
    ]
      .filter(Boolean)
      .join(" · ");
    if (intent === "rank") {
      const nutrient = Object.keys(data.units).find((n) => normalize(n) === normalize(plan.nutrient));
      if (!nutrient) throw Error("Choose a nutrient shown in the breakdown.");
      const asc = plan.order === "lowest" || /\b(least|lowest|fewest)\b/i.test(question);
      rows = rows
        .map(({ recipe }) => ({ recipe, nutrient, ...calculate(data, recipe).totals[nutrient] }))
        .filter((x) => x.complete)
        .sort((a, b) => (asc ? a.value - b.value : b.value - a.value));
      title =
        (asc ? "Lowest " : "Highest ") +
        nutrient.toLowerCase() +
        " per serving · complete estimates only" +
        (title ? " · " + title : "");
    }
    if (!title && !/\b(all|everything|list|available)\b/i.test(question))
      throw Error("No searchable ingredient recognized. Try the ingredient list.");
    return { title: title || "All recipes", rows };
  }
  if (intent === "similar" && base)
    return { title: "Shared ingredients with " + base.title, rows: graph.related(base) };
  const create = intent === "create";
  if (!create && !direct.length && !explicitCurrent)
    throw Error("No exact named dish. Choose a suggestion or describe the ingredients with quantities.");
  if (!base && !create)
    throw Error(
      "No exact recipe matched. See the closest suggestions or describe a new recipe with quantities.",
    );
  if (intent === "change" || create) {
    const target =
      typeof plan.target === "string" && plan.target !== "current" && plan.target.trim()
        ? plan.target.trim().slice(0, 90)
        : "My plate";
    const original = create
      ? { title: target, servings: positive(plan.yield) ? plan.yield : 1, inputs: [] }
      : base;
    const { inputs, warnings } = edit(graph, original, plan.changes, create);

    return {
      recipe: {
        id: "draft",
        title: original.title,
        servings: original.servings,
        inputs,
        source: original.source ?? (original.url ? original.id : null),
        description: question,
        private: true,
      },
      servings: 1,
      warnings,
    };
  }

  if (mine && !base.private && intent === "inspect")
    throw Error("There isn’t a saved personal version of that dish in this profile yet.");
  const servings =
    positive(plan.fraction) && /\b(batch|pot|loaf|whole recipe)\b/i.test(question)
      ? plan.fraction * base.servings
      : positive(plan.servings)
        ? plan.servings
        : 1;
  return { recipe: base, servings };
}

// Resolve unambiguous graph operations before asking a probabilistic interpreter.
// Vocabulary comes from the active snapshot and profile, never a list of dishes.
export function literalPlan(graph, data, question) {
  const q = normalize(question);
  const mentioned = graph.recipes
    .filter((r) => has(q, r.title))
    .sort((a, b) => b.title.length - a.title.length);
  const target = mentioned[0]?.title;
  if (/\b(in common|overlap|both use|share|shared)\b/.test(q)) {
    const titles = [...new Set(mentioned.map((r) => r.title))];
    if (titles.length === 2) {
      const ids = titles.map(
        (t) =>
          mentioned.find((r) => r.title === t && !r.private)?.id ?? mentioned.find((r) => r.title === t).id,
      );
      return { intent: "intersection", ids };
    }
  }
  const names = graph.namesIn(question);
  // Parse only if ALL terms resolve. Never discard an unknown restriction.
  const filter = question
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/, "")
    .match(
      /^(?:(?:what|which) (?:recipes?|dishes|foods|meals) (?:use|include|have|contain|list)|what (?:can i make with|contains|uses|has)|(?:show|find)(?: me)? (?:recipes|dishes|foods|meals) (?:using|containing|with)) (.+)$/,
    );
  if (filter) {
    const [yes, no = ""] = filter[1].split(/(?:,? (?:but |and )?(?:without|no|excluding) )/);
    const terms = (s) =>
      s
        .replace(/^both /, "")
        .split(/, | and | \+ /)
        .map((x) => graph.resolve(x))
        .filter(Boolean);
    const include = terms(yes),
      exclude = terms(no);
    if ([...include, ...exclude].every((n) => graph.aliases.has(normalize(n))))
      return { intent: "search", target: "", include, exclude };
  }
  const quantity = question
    .toLowerCase()
    .match(/\b(half|one|two|three|a quarter|\d+(?:\.\d+)?|\d+\/\d+)\s+(?:of\s+)?(?:a\s+)?servings?\b/);
  if (target && !/\b(without|except|plus|instead|with|added|no|more|less|extra|skip|using)\b/.test(q)) {
    if (quantity) {
      const [num, den] = quantity[1].split("/");
      const amount =
        { half: 0.5, one: 1, two: 2, three: 3, "a quarter": 0.25 }[num] ?? Number(num) / Number(den ?? 1);
      if (!positive(amount)) throw Error("Use a positive serving count.");
      return { intent: "inspect", target, servings: amount };
    }
    if (/\b(similar|like|closest to)\b/.test(q)) return { intent: "similar", target };
    if (
      /\b(how much|how many)\b/.test(q) &&
      /\b(calories|energy|protein|fiber|calcium|fat|iron|sodium|carbs)\b/.test(q) &&
      !/[0-9]|\b(half|quarter|two|three|four)\b/.test(q)
    )
      return { intent: "inspect", target };
    if (
      q === normalize(target) ||
      /^(what s in|what is in|show me|what goes into|what are the ingredients in) (my |my usual )?/.test(q)
    )
      return { intent: "inspect", target };
    const adjust = question.match(/\b(half|double|twice) (?:the |as much )?(.+?)\s*[.?!]?$/i);
    if (adjust && graph.aliases.has(normalize(adjust[2])))
      return {
        intent: "change",
        target,
        changes: [{ op: "scale", food: adjust[2], amount: adjust[1].toLowerCase() === "half" ? 0.5 : 2 }],
      };
  }
  const metric = Object.keys(data.units).find((k) => has(q, k));
  if (!target && metric && !names.length && /\b(most|least|highest|lowest)\b/.test(q))
    return {
      intent: "rank",
      target: "",
      nutrient: metric,
      order: /\b(lowest|least)\b/.test(q) ? "lowest" : "highest",
    };
  if (!target && names.length === 1 && graph.aliases.has(q))
    return { intent: "search", target: "", include: names };
  return null;
}
