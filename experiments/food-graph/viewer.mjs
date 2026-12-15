import { normalize, calculate } from "./graph.mjs";

const $ = (id) => document.getElementById(id);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const dishKey = (r) => "dish:" + r.id;
const foodKey = (name) => "food:" + name;

// Replay is a prefix of archive order, then explicit additions, then local saves.
// Group repeated ingredient occurrences into one line, keeping every quantity.
export function network(recipes) {
  const nodes = new Map(),
    links = [];
  const node = (id, label, recipe) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, recipe, neighbors: new Map() });
    return nodes.get(id);
  };
  for (const r of recipes) {
    const a = node(dishKey(r), r.title, r);
    for (const [name, amount, unit] of r.inputs) {
      const b = node(foodKey(name), name);
      if (!a.neighbors.has(b.id)) {
        const amounts = [];
        links.push({ a, b, amounts });
        a.neighbors.set(b.id, amounts);
        b.neighbors.set(a.id, amounts);
      }
      a.neighbors.get(b.id).push([amount, unit]);
    }
  }
  return { nodes, links };
}

// A deterministic spring layout for this small graph. Compute once for the
// release, including candidates, so replay and additions keep their bearings.
export function layout({ nodes, links }) {
  const arr = [...nodes.values()];
  for (const [i, v] of arr.entries()) {
    const angle = i * 2.399963;
    v.x = Math.cos(angle) * Math.sqrt(i + 1) * 45;
    v.y = Math.sin(angle) * Math.sqrt(i + 1) * 32;
    v.dx = v.dy = 0;
  }
  for (let k = 0; k < 360; k++) {
    for (const [i, v] of arr.entries()) {
      v.dx -= v.x * 0.009;
      v.dy -= v.y * 0.02;
      for (let j = 0; j < i; j++) {
        const u = arr[j],
          x = v.x - u.x,
          y = v.y - u.y,
          d = Math.max(1, Math.hypot(x, y));
        const force = (1900 / (d * d) + Math.max(0, (u.recipe || v.recipe ? 82 : 54) - d) * 0.12) / d;
        v.dx += force * x;
        v.dy += force * y;
        u.dx -= force * x;
        u.dy -= force * y;
      }
    }
    for (const { a, b } of links) {
      const x = b.x - a.x,
        y = b.y - a.y,
        d = Math.max(1, Math.hypot(x, y));
      const force = (0.049 * (d - 61)) / d;
      a.dx += force * x;
      a.dy += force * y;
      b.dx -= force * x;
      b.dy -= force * y;
    }
    for (const v of arr) {
      v.x += clamp(v.dx, -10, 10);
      v.y += clamp(v.dy, -10, 10);
      v.dx *= 0.68;
      v.dy *= 0.68;
    }
  }
  return nodes;
}

export function createViewer(data, escape, changeArchive, openRecipe) {
  let all = [],
    positions,
    state,
    selection = null,
    only = false,
    timer,
    frame = 0,
    drag = null;
  let zoom = 1,
    panX = 0,
    panY = 0,
    fresh = null;
  const svg = $("network"),
    step = $("step"),
    find = $("find-node");
  const measure = document.createElement("canvas").getContext("2d");
  const name = (v) => v.label + (v.recipe?.private ? " · Mine" : "");
  const source = (r) => (r.private ? "This profile" : new URL(r.url).hostname.replace(/^www\./, ""));
  const nodeButton = (v, detail) =>
    '<button class="result" data-node="' +
    escape(v.id) +
    '"><span>' +
    escape(name(v)) +
    "</span><span>" +
    escape(detail) +
    "</span></button>";
  function stop() {
    clearInterval(timer);
    timer = null;
    $("play").textContent = "Replay growth";
  }
  function resetView() {
    zoom = 1;
    panX = panY = 0;
  }
  function show(added, personal, highlightId) {
    stop();
    resetView();
    selection = null;
    only = false;
    find.value = "";
    const pool = data.recipes.slice(data.initialCount);
    const extras = added.map((id) => pool.find((r) => r.id === id)).filter(Boolean);
    const pending = pool.filter((r) => !added.includes(r.id));
    const mine = $("mine").checked ? [...personal].reverse() : [];
    all = [...data.recipes.slice(0, data.initialCount), ...extras, ...mine];
    positions = layout(network([...data.recipes, ...mine]));
    $("storage").textContent =
      (data.backend
        ? data.backend + " · isolated local archive · " + data.archiveLinks + " archive links"
        : "Local sample · browser storage") + " · Personal recipes stay in this browser";
    $("mine").onchange = () => show(added, personal);
    $("pick-recipe").innerHTML = pending
      .map((r) => '<option value="' + escape(r.id) + '">' + escape(r.title) + "</option>")
      .join("");
    $("insert").hidden = $("pick-recipe").hidden = !pending.length;
    $("rewind").hidden = !extras.length;
    step.max = all.length;
    display(all.length, extras.length || mine.length, highlightId);
  }
  function display(index, highlight = true, highlightId) {
    step.value = index;
    const recipes = all.slice(0, index),
      last = recipes.find((r) => r.id === highlightId) ?? recipes.at(-1);
    state = network(recipes);
    const { nodes, links } = state;
    fresh = highlight ? dishKey(last) : null;
    selection = fresh;
    only = false;
    const neighbors = nodes.get(dishKey(last)).neighbors;
    const introduced = [...neighbors.keys()].filter((id) => nodes.get(id).neighbors.size === 1);
    $("counts").innerHTML =
      "<span>" +
      index +
      (index === 1 ? " recipe" : " recipes") +
      '</span><span class="ingredient">' +
      (nodes.size - index) +
      ' ingredients</span><span class="connections">' +
      links.length +
      " links</span>";
    $("position").textContent = index + " of " + all.length;
    $("delta").innerHTML = highlight
      ? "<strong>" +
        escape(last.title) +
        "</strong> · " +
        neighbors.size +
        " links · " +
        (neighbors.size - introduced.length) +
        " reused ingredients · " +
        introduced.length +
        " new" +
        (introduced.length
          ? " (" + introduced.map((id) => escape(nodes.get(id).label)).join(", ") + ")"
          : "")
      : "Each line connects a recipe to an ingredient. Larger dots have more connections.";
    inspect();
    render();
  }
  function inspect() {
    const info = $("node-info");
    const query = normalize(find.value),
      v = state.nodes.get(selection);
    info.scrollTop = 0;
    if (query || !v) {
      const visible = [...state.nodes.values()].filter((x) => normalize(name(x)).includes(query));
      visible.sort((a, b) => b.neighbors.size - a.neighbors.size);
      const listing = (x) =>
        nodeButton(
          x,
          x.recipe
            ? query
              ? source(x.recipe)
              : x.neighbors.size + " foods"
            : x.neighbors.size + (x.neighbors.size === 1 ? " recipe" : " recipes"),
        );
      info.innerHTML = query
        ? "<h3>Matches · " + visible.length + "</h3>" + visible.map(listing).join("")
        : "<h3>Most shared ingredients</h3>" +
          visible
            .filter((x) => !x.recipe)
            .slice(0, 6)
            .map(listing)
            .join("") +
          "<h3>Recipes</h3>" +
          visible
            .filter((x) => x.recipe)
            .map(listing)
            .join("");
      return;
    }
    const r = v.recipe,
      food = Object.hasOwn(data.foods, v.label) ? data.foods[v.label] : null;
    const energy = r ? calculate(data, r).totals.Energy : null;
    const description = r
      ? source(r) + " · " + r.servings + " servings per batch"
      : food
        ? food.description + " · FDC " + food.fdc
        : "No matching USDA profile";
    const kcal = r ? energy.value : food?.per100g.Energy;
    const amounts = (rows) =>
      rows.map(([amount, u]) => (amount == null ? "Unspecified" : amount + " " + u)).join(" + ");
    info.innerHTML =
      '<div class="between"><span class="eyebrow">' +
      (r ? "Recipe" : "Ingredient") +
      '</span><button id="clear-node" class="link">Clear</button></div><h2>' +
      escape(name(v)) +
      '</h2><p class="meta">' +
      escape(description) +
      "</p>" +
      (kcal != null
        ? '<p class="meta">' +
          Number(kcal.toFixed(1)) +
          " kcal " +
          (r ? "per serving" + (energy.complete ? "" : " · partial") : "per 100 g") +
          "</p>"
        : "") +
      '<div class="tools"><button id="isolate" aria-pressed="' +
      only +
      '">' +
      (only ? "Full graph" : "Only neighbors") +
      "</button>" +
      (r ? '<button id="open-dish">Nutrients</button>' : "") +
      "</div>" +
      "<h3>" +
      (r ? "Batch ingredients" : "Used in") +
      " · " +
      v.neighbors.size +
      "</h3>" +
      [...v.neighbors].map(([id, rows]) => nodeButton(state.nodes.get(id), amounts(rows))).join("");
  }
  function choose(id) {
    stop();
    fresh = null;
    selection = id;
    find.value = "";
    if (!id) only = false;
    resetView();
    inspect();
    render();
    if (id && window.innerWidth <= 860)
      $("node-info").querySelector("h2")?.scrollIntoView({ block: "nearest" });
  }
  function render() {
    if (!state || !svg.clientWidth) return;
    const w = svg.clientWidth,
      h = svg.clientHeight;
    const selected = state.nodes.get(selection);
    const matches = (node) => !selected || node === selected || selected.neighbors.has(node.id);
    const nodes = [...state.nodes.values()].filter((n) => !only || matches(n));
    const pos = (v) => positions.get(v.id);
    const bounds = only ? nodes : [...positions.values()];

    const px = (v) => pos(v).x,
      py = (v) => pos(v).y;
    const xs = bounds.map(px),
      ys = bounds.map(py);
    const midX = (Math.min(...xs) + Math.max(...xs)) / 2,
      midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const scaleX = ((w - 74) / Math.max(120, Math.max(...xs) - Math.min(...xs))) * zoom;
    const scaleY = ((h - 108) / Math.max(120, Math.max(...ys) - Math.min(...ys))) * zoom;
    for (const v of nodes) {
      v.x = w / 2 + panX + (px(v) - midX) * scaleX;
      v.y = h / 2 - 15 + panY + (py(v) - midY) * scaleY;
      v.radius = (v.recipe ? 9 : 4) + Math.sqrt(v.neighbors.size) * 1.75;
      v.sx = scaleX;
      v.sy = scaleY;
    }
    const links = state.links.filter(({ a, b }) => !only || a === selected || b === selected);
    links.sort(
      (l, r) => Number(r.a !== selected && r.b !== selected) - Number(l.a !== selected && l.b !== selected),
    );
    let html = links
      .map(
        ({ a, b }) =>
          '<line class="' +
          (!selected ? "" : a === selected || b === selected ? "traced" : "faded") +
          '" x1="' +
          a.x +
          '" y1="' +
          a.y +
          '" x2="' +
          b.x +
          '" y2="' +
          b.y +
          '"/>',
      )
      .join("");
    const boxes = nodes.map(({ x, y, radius: r }) => [x - r - 2, y - r - 2, x + r + 2, y + r + 2]);
    boxes.push([0, h - 58, 172, h]);
    const base = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.875;
    const weight = (v) =>
      (v === selected ? 500 : matches(v) ? 100 : 0) + (v.recipe ? 30 : 0) + v.neighbors.size;
    nodes.sort((a, b) => weight(b) - weight(a));
    const markup = nodes.map((v) => {
      const { x, y, radius: r } = v;
      const label = name(v),
        short = label.length > 25 ? label.slice(0, 23) + "…" : label;
      measure.font = (v.recipe ? "700 " : "500 ") + base + 'px "Atkinson Hyperlegible Next", sans-serif';
      const width = measure.measureText(short).width + 8,
        height = base + 5;
      const places = [
        [0, r + height / 2 + 2],
        [0, -r - height / 2 - 2],
        [r + width / 2 + 2, 0],
        [-r - width / 2 - 2, 0],
      ];
      if (v.recipe)
        for (const sign of [-1, 1])
          for (const dy of [r + height / 2 + 3, -r - height / 2 - 3])
            places.push([sign * width * 0.38, dy]);
      let offset = null;
      for (const [dx, dy] of places) {
        const left = clamp(x + dx - width / 2, 3, w - width - 3),
          top = y + dy - height / 2;
        if (x < 0 || x > w || y < 0 || y > h) continue;
        if (
          top < 2 ||
          top + height > h ||
          boxes.some(([x0, y0, x1, y1]) => left < x1 && left + width > x0 && top < y1 && top + height > y0)
        )
          continue;
        boxes.push([left, top, left + width, top + height]);
        offset = [left + width / 2 - x, dy];
        break;
      }
      const [dx, dy] = offset ?? places[0];
      const isNew =
        fresh && (v.id === fresh || (!v.recipe && v.neighbors.size === 1 && v.neighbors.has(fresh)));
      const cls = [
        v.recipe ? "dish-node" : "food-node",
        v.recipe?.private ? "private-node" : "",
        !matches(v) ? "faded" : "",
        isNew ? "fresh" : "",
      ].join(" ");
      return (
        '<g tabindex="0" role="button" aria-label="' +
        escape(label + ", " + v.neighbors.size + " links") +
        '" aria-pressed="' +
        (v === selected) +
        '" data-id="' +
        escape(v.id) +
        '" class="' +
        cls +
        '" transform="translate(' +
        x +
        " " +
        y +
        ')"><title>' +
        escape(label) +
        '</title><circle fill="transparent" r="' +
        Math.max(13, r + 3) +
        '"/>' +
        (v === selected || v.recipe?.private || isNew
          ? '<circle class="orbit" r="' + (r + 4) + '"/>'
          : "") +
        '<circle class="point" r="' +
        r +
        '"/><text text-anchor="middle" dominant-baseline="central" x="' +
        dx +
        '" y="' +
        dy +
        '" visibility="' +
        (offset || v === selected ? "visible" : "hidden") +
        '">' +
        escape(short) +
        "</text></g>"
      );
    });
    svg.innerHTML = html + markup.reverse().join("");
  }
  $("node-info").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.node) choose(b.dataset.node);
    if (b.id === "clear-node") choose(null);
    if (b.id === "isolate") {
      only = !only;
      resetView();
      inspect();
      render();
    }
    if (b.id === "open-dish") openRecipe(state.nodes.get(selection).recipe);
  };
  find.oninput = () => {
    stop();
    inspect();
  };
  step.oninput = () => {
    stop();
    find.value = "";
    resetView();
    display(+step.value);
  };
  $("play").onclick = () => {
    if (timer) {
      stop();
      return;
    }
    resetView();
    find.value = "";
    if (+step.value === all.length) display(1);
    $("play").textContent = "Pause";
    timer = setInterval(() => {
      display(+step.value + 1);
      if (+step.value >= all.length) stop();
    }, 1400);
  };
  $("insert").onclick = () => {
    stop();
    changeArchive($("pick-recipe").value);
  };
  $("rewind").onclick = () => {
    stop();
    changeArchive();
  };
  $("fit").onclick = () => {
    resetView();
    render();
  };
  for (const [id, multiplier] of [
    ["in", 1.3],
    ["out", 1 / 1.3],
  ]) {
    $(id).onclick = () => {
      zoom = clamp(zoom * multiplier, 0.5, 5);
      render();
    };
  }
  svg.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const id = e.target.closest("[data-id]")?.dataset.id;
      if (id) {
        choose(id);
        [...svg.querySelectorAll("[data-id]")]
          .find((g) => g.dataset.id === id)
          ?.focus({ preventScroll: true });
      }
    }
  };
  svg.onpointerdown = (e) => {
    if (e.button !== 0) return;
    stop();
    const id = e.target.closest("[data-id]")?.dataset.id;
    drag = { id, x: e.clientX, y: e.clientY, moved: false, pointer: e.pointerId };
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove = (e) => {
    if (drag?.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    if (drag.id) {
      const p = positions.get(drag.id),
        v = state.nodes.get(drag.id);
      p.x += dx / v.sx;
      p.y += dy / v.sy;
    } else {
      panX += dx;
      panY += dy;
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    fresh = null;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
  };
  svg.onpointerup = (e) => {
    if (drag?.pointer === e.pointerId && !drag.moved) choose(drag.id ?? null);
    drag = null;
  };
  svg.onpointercancel = () => {
    drag = null;
  };
  new ResizeObserver(render).observe(svg);
  document.fonts.ready.then(render);
  return { show, stop };
}
