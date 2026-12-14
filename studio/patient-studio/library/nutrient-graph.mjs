import { recipeMethods } from "./recipe-method-model.mjs";
import { mountRecipeMethods } from "./recipe-method-view.mjs";

const lane = 82;
const graphPadding = 20;
const labelWidth = 205;
const maxSourceRadius = 29;
const targetBar = 54;

function layout({ ingredients, nutrients }, width, viewportHeight) {
  const canvasHeight = Math.max(
    360,
    viewportHeight,
    Math.max(ingredients.length, nutrients.length) * lane + 2 * graphPadding,
  );
  const compact = width < 580;
  const sourceX = compact ? 155 : labelWidth + 8;
  const targetX = width - (compact ? 134 : labelWidth + 15);
  const maxGrams = ingredients[0]?.grams ?? 1;
  const center = (index, count) => {
    const gap = Math.min(122, (canvasHeight - 96) / Math.max(1, count - 1));
    return canvasHeight / 2 + (index - (count - 1) / 2) * gap;
  };
  const nodes = ingredients.map((item, i) => ({
    ...item,
    y: center(i, ingredients.length),
    radius: maxSourceRadius * Math.sqrt(item.grams / maxGrams),
  }));
  const targets = nutrients.map((item, i) => ({
    ...item,
    y: center(i, nutrients.length),
  }));
  const outgoing = new Map(nodes.map((node) => [node.index, []]));
  for (const { component, y, total, sources } of targets) {
    let end = y - targetBar / 2;
    const byIngredient = new Map(sources.map((row) => [row.index, row]));
    for (const node of nodes) {
      const row = byIngredient.get(node.index);
      if (!row) continue;
      const share = row.amount / total;
      const thickness = share * targetBar;
      outgoing.get(node.index).push({ row, component, end, share, thickness });
      end += thickness;
    }
  }
  const links = nodes.flatMap((node) => {
    const edges = outgoing.get(node.index);
    const width = edges.reduce((sum, edge) => sum + edge.thickness, 0);
    const startScale = width > 0 ? Math.min(1, (node.radius * 1.6) / width) : 1;
    let start = node.y - (width * startScale) / 2;
    return edges.map((edge) => {
      const bottomStart = start + edge.thickness * startScale;
      const bottomEnd = edge.end + edge.thickness;
      const x = sourceX + node.radius;
      const a = x + (targetX - x) * 0.48;
      const b = targetX - (targetX - x) * 0.48;
      const d = `M ${x} ${start} C ${a} ${start} ${b} ${edge.end} ${targetX} ${edge.end}
        L ${targetX} ${bottomEnd} C ${b} ${bottomEnd} ${a} ${bottomStart} ${x} ${bottomStart} Z`;
      start = bottomStart;
      return { ...edge, d, node };
    });
  });
  return {
    width,
    height: canvasHeight,
    targetX,
    compact,
    nodes,
    targets,
    links,
  };
}

const tone = ({ row }) =>
  row.points < 0 ? "lower" : row.points > 0 ? "higher" : "neutral";

export function mountNutrientGraph(
  dialog,
  {
    components,
    featured,
    getData,
    getRecipe,
    getNutrient,
    escape,
    format,
    amountText,
    signed,
    jumpToIngredient,
    showScoringMethod,
  },
) {
  let data, drawing, scope, selection, launchButton, zoom, followDetails, drag;
  let view = "graph";
  const option = (value, label) =>
    `<option value="${value}">${escape(label)}</option>`;
  dialog.innerHTML = `<header class="nutrient-map-head">
      <div><p data-graph-recipe></p><h2 id="nutrient-map-heading" tabindex="-1" autofocus>Ingredient connections</h2></div>
      <button type="button" class="map-close" data-graph-action="close" aria-label="Close graph"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </header>
    <div class="nutrient-map-toolbar">
      <div class="nutrient-map-views view-switch" role="group" aria-label="View">
        <button type="button" data-graph-view="graph" aria-pressed="true">Graph</button>
        <button type="button" data-graph-view="hierarchy" aria-pressed="false">Hierarchy</button>
        <button type="button" data-graph-view="methods" aria-pressed="false">Methods</button>
      </div>
      <label>Nutrients <select data-graph-scope>
        ${option("featured", "Featured nutrients")}
        ${components.map((item) => option(item.id, item.name)).join("")}
      </select></label>
      <button type="button" class="pill" data-graph-action="clear" disabled>Clear selection</button>
      <div class="nutrient-map-zoom" role="group" aria-label="Graph zoom">
        <button type="button" data-graph-action="out" aria-label="Zoom out">−</button>
        <output data-graph-zoom aria-live="polite"></output>
        <button type="button" data-graph-action="in" aria-label="Zoom in">+</button>
        <button type="button" data-graph-action="fit">Fit</button>
      </div>
    </div>
    <div class="nutrient-map-body">
      <div class="nutrient-map-diagram">
        <div class="nutrient-map-key">
          <span><i class="nutrient-map-dot" aria-hidden="true"></i> Circle area = grams eaten</span>
          <span><i class="nutrient-map-line" aria-hidden="true"></i> Ribbon width at each nutrient = share of its total</span>
        </div>
        <div class="nutrient-map-viewport" tabindex="0" role="region" aria-label="Scrollable ingredient and nutrient diagram">
          <div class="nutrient-map-size"><div class="nutrient-map-stage"></div></div>
        </div>
        <div class="nutrient-map-legend">
          <span data-tone="lower">− Lowers modeled raw points</span>
          <span data-tone="higher">+ Raises modeled raw points</span>
          <span data-tone="neutral">Nutrition amount</span>
        </div>
      </div>
      <aside class="nutrient-map-detail" aria-label="Connection details" aria-live="polite"></aside>
    </div>
    <section class="nutrient-map-alternative" data-meal-hierarchy aria-label="Recipe nutrient hierarchy" hidden></section>
    <section class="nutrient-map-alternative recipe-methods" aria-label="Inflammation chart" hidden>
      <div class="recipe-method-toolbar nutrient-map-toolbar">
        <label>Method <select aria-label="Method" data-recipe-method>${recipeMethods.map((item) => option(item.id, item.label)).join("")}</select></label>
        <label hidden>Parameter <select aria-label="Parameter" data-method-parameter></select></label>
      </div>
      <div data-method-results aria-live="polite"></div>
    </section>`;

  const viewport = dialog.querySelector(".nutrient-map-viewport");
  const size = dialog.querySelector(".nutrient-map-size");
  const stage = dialog.querySelector(".nutrient-map-stage");
  const detail = dialog.querySelector(".nutrient-map-detail");
  const graphBody = dialog.querySelector(".nutrient-map-body");
  const mealHierarchy = dialog.querySelector("[data-meal-hierarchy]");
  const methodsView = dialog.querySelector(".recipe-methods");
  const methods = mountRecipeMethods(methodsView, {
    components,
    getRecipe,
    getNutrient,
    escape,
    format,
    amountText,
    signed,
    showFormula: typeof showScoringMethod === "function",
  });
  const viewButtons = [...dialog.querySelectorAll("[data-graph-view]")];
  const graphZoom = dialog.querySelector(".nutrient-map-zoom");
  const chooser = dialog.querySelector("[data-graph-scope]");
  const readout = dialog.querySelector("[data-graph-zoom]");
  const controls = Object.fromEntries(
    [...dialog.querySelectorAll("[data-graph-action]")].map((button) => [
      button.dataset.graphAction,
      button,
    ]),
  );

  const amount = (value, unit) => escape(amountText(value, unit));
  const keyFor = ({ node, component }) => `${node.index}:${component.id}`;
  const shareOf = (link) => format(link.share * 100, 1) + "%";
  const isSelected = (link) =>
    !selection ||
    (selection.type === "ingredient" && selection.value === link.node.index) ||
    (selection.type === "nutrient" && selection.value === link.component.id) ||
    (selection.type === "link" && selection.value === keyFor(link));

  function updateSelection() {
    controls.clear.disabled = !selection;
    const visible = drawing.links.filter(isSelected);
    const linksVisible = new Set(visible.map(keyFor));
    const ingredientIds = new Set(visible.map((link) => link.node.index));
    const nutrientIds = new Set(visible.map((link) => link.component.id));
    for (const path of stage.querySelectorAll("[data-graph-link]")) {
      path.classList.toggle(
        "is-muted",
        !!selection && !linksVisible.has(path.dataset.graphLink),
      );
      path.classList.toggle(
        "is-connected",
        !!selection && !path.classList.contains("is-muted"),
      );
    }
    for (const node of stage.querySelectorAll("[data-graph-node]")) {
      const [type, value] = node.dataset.graphNode.split(":");
      const selected =
        selection?.type === type && selection.value === Number(value);
      const connected =
        type === "ingredient"
          ? ingredientIds.has(Number(value))
          : nutrientIds.has(Number(value));
      node.setAttribute("aria-pressed", String(selected));
      node.classList.toggle("is-muted", !!selection && !selected && !connected);
    }

    const chosenIngredient =
      selection?.type === "ingredient" &&
      drawing.nodes.find((node) => node.index === selection.value);
    const chosenNutrient =
      selection?.type === "nutrient" &&
      drawing.targets.find((item) => item.component.id === selection.value);
    const chosenLink = selection?.type === "link" && visible[0];
    let heading = "Explore connections";
    let summary = "";
    if (chosenIngredient) {
      heading = chosenIngredient.name;
      summary = amount(chosenIngredient.grams, "g") + " in your portion";
    } else if (chosenNutrient) {
      heading = chosenNutrient.component.name;
      summary =
        amount(chosenNutrient.total, chosenNutrient.component.unit) +
        " in your portion";
    } else if (chosenLink) {
      heading = chosenLink.node.name + " to " + chosenLink.component.name;
      summary =
        amount(chosenLink.row.amount, chosenLink.component.unit) +
        " · " +
        shareOf(chosenLink) +
        " of this nutrient";
    }
    const missing = data.missing
      ? `<p class="nutrient-map-partial">Partial totals · ${data.missing} ${data.missing === 1 ? "ingredient or value is missing" : "ingredients or values are missing"}.</p>`
      : "";
    if (chosenNutrient) visible.sort((a, b) => b.row.amount - a.row.amount);
    const items = selection
      ? visible
          .map((link) => {
            const label = chosenIngredient
              ? link.component.name
              : chosenNutrient
                ? link.node.name
                : "Contribution";
            const raw =
              link.row.points === null
                ? ""
                : `<small data-tone="${tone(link)}">${signed(link.row.points)} raw pts</small>`;
            return `<li><div><strong>${escape(label)}</strong><span>${amount(link.row.amount, link.component.unit)} · ${shareOf(link)}</span>${raw}</div>
        <button type="button" class="text-button" data-graph-evidence="${keyFor(link)}" aria-label="View USDA data for ${escape(link.component.name)} in ${escape(link.node.name)}">USDA data</button></li>`;
          })
          .join("")
      : "";
    detail.innerHTML = `<h3>${escape(heading)}</h3>${summary ? `<p class="nutrient-map-summary">${summary}</p>` : ""}
      ${missing}${items ? `<ul>${items}</ul>` : `<p>${selection ? "No recorded contribution in this view." : "Select an ingredient, nutrient, or ribbon to see the amounts and USDA sources."}</p>`}`;
  }

  function draw() {
    const width = Math.max(430, viewport.clientWidth);
    drawing = layout(data, width, viewport.clientHeight);
    const { height, nodes, targets, links, targetX, compact } = drawing;
    stage.classList.toggle("is-compact", compact);
    stage.style.width = width + "px";
    stage.style.height = height + "px";
    stage.innerHTML = nodes.length
      ? `
      <span class="nutrient-map-column nutrient-map-ingredients">Ingredients</span>
      <span class="nutrient-map-column nutrient-map-components">Nutrients</span>
      <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">
        ${links.map((link) => `<path d="${link.d}" data-graph-link="${keyFor(link)}" data-tone="${tone(link)}"><title>${escape(link.node.name)} · ${escape(link.component.name)} · ${amount(link.row.amount, link.component.unit)} · ${shareOf(link)}</title></path>`).join("")}
      </svg>
      ${nodes
        .map(
          (
            node,
          ) => `<button type="button" class="nutrient-map-node nutrient-map-source" data-graph-node="ingredient:${node.index}" style="--y:${node.y}px">
        <span><strong>${escape(node.name)}</strong><small>${amount(node.grams, "g")}</small></span>
        <i aria-hidden="true" style="--diameter:${node.radius * 2}px"></i>
      </button>`,
        )
        .join("")}
      ${targets
        .map(
          ({
            component,
            y,
            total,
          }) => `<button type="button" class="nutrient-map-node nutrient-map-target" data-graph-node="nutrient:${component.id}" style="--y:${y}px;--x:${targetX}px">
        <strong>${escape(component.name)}</strong><small>${amount(total, component.unit)}</small>
      </button>`,
        )
        .join("")}`
      : '<p class="nutrient-map-empty">Match an ingredient and enter a valid serving to see connections.</p>';
    updateSelection();
  }

  function setZoom(next, recenter = true) {
    if (!drawing) return;
    const previous = zoom || 1;
    const x = (viewport.scrollLeft + viewport.clientWidth / 2) / previous;
    const y = (viewport.scrollTop + viewport.clientHeight / 2) / previous;
    zoom = Math.min(2.5, Math.max(0.25, next));
    stage.style.transform = `scale(${zoom})`;
    size.style.width = drawing.width * zoom + "px";
    size.style.height = drawing.height * zoom + "px";
    readout.textContent = Math.round(zoom * 100) + "%";
    controls.in.disabled = zoom >= 2.5;
    controls.out.disabled = zoom <= 0.25;
    if (recenter) {
      viewport.scrollLeft = x * zoom - viewport.clientWidth / 2;
      viewport.scrollTop = y * zoom - viewport.clientHeight / 2;
    }
  }

  function fit(widthOnly = false) {
    const scale = Math.min(1, viewport.clientWidth / drawing.width);
    setZoom(
      widthOnly
        ? scale
        : Math.min(scale, viewport.clientHeight / drawing.height),
      false,
    );
    viewport.scrollTop = 0;
    viewport.scrollLeft = 0;
  }

  function renderMealHierarchy() {
    const missing = data.missing
      ? "<p>Partial totals · some ingredients or nutrient values are missing.</p>"
      : "";
    if (!data.ingredients.length) {
      mealHierarchy.innerHTML =
        "<p>Match an ingredient and enter a valid serving to see its nutrients.</p>";
      return;
    }
    mealHierarchy.innerHTML = `<h3>Nutrients by ingredient</h3>${missing}
      ${data.nutrients
        .map(
          ({ component, total, sources }) => `
        <details class="nutrient-hierarchy-item"${selection?.type === "nutrient" && selection.value === component.id ? " open" : ""}>
          <summary>${escape(component.name)} <span>${amount(total, component.unit)}</span></summary>
          ${
            sources.length
              ? `<ul>${sources
                  .map(
                    (row) => `<li>
            <div><strong>${escape(row.name)}</strong><small>${amount(row.amount, component.unit)} · ${format((row.amount / total) * 100, 1)}%</small></div>
            <button type="button" class="text-button" data-graph-evidence="${row.index}:${component.id}"
              aria-label="View USDA data for ${escape(component.name)} in ${escape(row.name)}">USDA data</button>
          </li>`,
                  )
                  .join("")}</ul>`
              : "<p>No recorded contribution.</p>"
          }
        </details>`,
        )
        .join("")}`;
  }

  function renderView() {
    const graph = view === "graph";
    const showingMethods = view === "methods";
    graphBody.hidden = !graph;
    graphZoom.hidden = !graph;
    controls.clear.hidden = !graph;
    chooser.closest("label").hidden = showingMethods;
    mealHierarchy.hidden = view !== "hierarchy";
    methodsView.hidden = !showingMethods;
    viewButtons.forEach((button) =>
      button.setAttribute("aria-pressed", button.dataset.graphView === view),
    );
    data = getData(scope === "featured" ? featured : [Number(scope)]);
    dialog.querySelector("[data-graph-recipe]").textContent = data.title;
    dialog.querySelector("#nutrient-map-heading").textContent = showingMethods
      ? "Inflammation chart"
      : "Ingredient connections";
    if (showingMethods) {
      methods.render();
    } else if (graph) {
      draw();
      fit(drawing.compact);
    } else {
      renderMealHierarchy();
    }
  }
  const observer = new ResizeObserver(() => {
    if (!dialog.open || graphBody.hidden || !drawing) return;
    const previous = zoom;
    draw();
    setZoom(previous, false);
  });

  function select(type, value) {
    selection =
      selection?.type === type && selection.value === value
        ? null
        : { type, value };
    updateSelection();
  }

  dialog.addEventListener("click", (event) => {
    const node = event.target.closest("[data-graph-node]");
    const link = event.target.closest("[data-graph-link]");
    const button = event.target.closest("button");
    if (node) {
      const [type, value] = node.dataset.graphNode.split(":");
      select(type, Number(value));
    } else if (link) select("link", link.dataset.graphLink);
    else if (button?.dataset.graphEvidence) {
      const [index, id] = button.dataset.graphEvidence.split(":").map(Number);
      followDetails = () => jumpToIngredient(index, id);
      dialog.close();
    } else if (button?.dataset.graphAction === "formula") {
      followDetails = showScoringMethod;
      dialog.close();
    } else if (button === controls.close) dialog.close();
    else if (button === controls.clear) {
      selection = null;
      updateSelection();
    } else if (button === controls.in) setZoom(zoom * 1.25);
    else if (button === controls.out) setZoom(zoom / 1.25);
    else if (button === controls.fit) fit();
  });
  chooser.addEventListener("change", () => {
    scope = chooser.value;
    selection =
      scope === "featured" ? null : { type: "nutrient", value: Number(scope) };
    renderView();
  });
  viewButtons.forEach((button) =>
    button.addEventListener("click", () => {
      view = button.dataset.graphView;
      renderView();
    }),
  );
  viewport.addEventListener("pointerdown", (event) => {
    if (
      event.pointerType !== "mouse" ||
      event.button !== 0 ||
      event.target.closest("button, path") ||
      (viewport.scrollWidth <= viewport.clientWidth &&
        viewport.scrollHeight <= viewport.clientHeight)
    )
      return;
    drag = {
      id: event.pointerId,
      x: event.clientX + viewport.scrollLeft,
      y: event.clientY + viewport.scrollTop,
    };
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("is-dragging");
  });
  viewport.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    viewport.scrollLeft = drag.x - event.clientX;
    viewport.scrollTop = drag.y - event.clientY;
  });
  viewport.addEventListener("lostpointercapture", () => {
    drag = null;
    viewport.classList.remove("is-dragging");
  });
  dialog.addEventListener("close", () => {
    observer.disconnect();
    if (followDetails) followDetails();
    else launchButton?.focus({ preventScroll: true });
  });

  return {
    refresh: renderView,
    open(button, activeId, initialView = "graph") {
      launchButton = button;
      followDetails = null;
      selection = { type: "nutrient", value: activeId };
      scope = featured.includes(activeId) ? "featured" : String(activeId);
      chooser.value = scope;
      view = initialView;
      if (!dialog.open) dialog.showModal();
      renderView();
      observer.observe(viewport);
    },
  };
}
