import {
  recipeMethods,
  methodBreakdown,
  diiNutrientIds,
  energyId,
} from "./recipe-method-model.mjs";

export function mountRecipeMethods(
  section,
  { components, getRecipe, getNutrient, escape, format, amountText, signed, showFormula },
) {
  const componentList = diiNutrientIds.map((id) =>
    components.find((component) => component.id === id),
  );
  const chooser = section.querySelector("[data-recipe-method]");
  const parameter = section.querySelector("[data-method-parameter]");
  const parameterLabel = parameter.closest("label");
  const results = section.querySelector("[data-method-results]");
  let selectedParameter = diiNutrientIds[0];

  function render() {
    const method = recipeMethods.find((item) => item.id === chooser.value);
    const { ingredients, current } = getRecipe();
    const nutrientBased = method.kind === "nutrient";
    const processing = method.kind === "processing";
    const fii = method.id === "fii";
    const adjusted = method.id === "edii";
    parameterLabel.hidden = !nutrientBased;
    if (nutrientBased) {
      const choices = componentList.filter(
        (item) => !adjusted || item.id !== energyId,
      );
      if (!choices.some((item) => item.id === selectedParameter))
        selectedParameter = diiNutrientIds[0];
      parameter.innerHTML = choices
        .map(
          (item) => `<option value="${item.id}">${escape(item.name)}</option>`,
        )
        .join("");
      parameter.value = String(selectedParameter);
    }
    const energy = getNutrient(energyId);
    const nutrient = nutrientBased ? getNutrient(selectedParameter) : null;
    const { rows, unresolved, density } = methodBreakdown(
      method,
      ingredients,
      current,
      nutrient,
      energy,
    );
    const maximum = Math.max(0, ...rows.map((row) => Math.abs(row.value)));
    const unit = nutrient?.component.unit ?? (processing ? "kcal" : "g");
    const quantity = (value) =>
      fii
        ? signed(value) + " raw pts"
        : amountText(value, unit) + (adjusted ? " / 1,000 kcal" : "");
    const total =
      nutrient && nutrient.total !== null && (!adjusted || density)
        ? nutrient.total * (density ?? 1)
        : null;
    const rowMarkup = rows
      .map((row) => {
        const share = maximum ? (Math.abs(row.value) / maximum) * 100 : 0;
        const sign = row.value < 0 ? "lower" : "higher";
        const detail = [
          row.group,
          row.cups ? amountText(row.cups, "USDA cup") : "",
          row.servings
            ? format(row.servings, 2) + " of a 150 g MEDAS serving"
            : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return `<li class="recipe-method-row">
        <div><strong>${escape(row.name)}</strong>${detail ? `<small>${escape(detail)}</small>` : ""}</div>
        <strong class="recipe-method-amount">${escape(quantity(row.value))}</strong>
        <span class="recipe-method-track" ${fii ? `data-points-sign="${sign}"` : ""} aria-hidden="true"><i style="--share:${share}%"></i></span>
      </li>`;
      })
      .join("");

    let summary = "";
    if (fii && current.index) {
      summary = current.ready ? `${format(current.index.rank, 1)} / 100 · ${signed(current.index.portionRaw)} raw points` :
        `${signed(current.index.portionRaw)} raw points from matched ingredients`;
    } else if (nutrientBased && total !== null) {
      summary = `${nutrient.component.name} · ${quantity(total)}${adjusted ? "" : current.batch ? " in the batch" : " in your portion"}`;
    } else if (processing && energy.total > 0) {
      const classified = rows.reduce((sum, row) => sum + row.value, 0);
      summary = `${format(classified, 1)} of ${format(energy.total, 1)} matched calories have a processing group`;
    }
    let empty =
      "Match an ingredient and enter an amount to see its contribution.";
    if (adjusted && !density)
      empty = "Energy density needs a portion with recorded calories.";
    else if (nutrientBased && total === 0)
      empty = "The matched ingredients contain 0 of this nutrient.";
    else if (method.kind === "food" && current.index)
      empty = "No ingredients could be mapped to this method’s food groups.";
    else if (processing && current.index)
      empty =
        "The matched foods need more product details before they can be classified.";

    const missing = unresolved
      .map(
        (row) =>
          `<li><strong>${escape(row.name)}</strong> <span>${escape(row.reason)}${row.kcal > 0 ? ` ${escape(amountText(row.kcal, "kcal"))}.` : ""}</span></li>`,
      )
      .join("");
    results.innerHTML = `<h3>${escape(method.name)}</h3>
      <p class="recipe-method-context">${escape(method.context)}</p>
      ${summary ? `<p class="recipe-method-total">${escape(summary)}</p>` : ""}
      ${(nutrientBased ? nutrient?.missing : current.open) && summary && !processing ? '<p class="recipe-method-context">Partial results based on available ingredient data.</p>' : ""}
      ${method.kind === "food" && rows.length ? `<p class="recipe-method-context">Bars show ingredient weights ${current.batch ? "in the batch" : "in your portion"}.</p>` : ""}
      ${rowMarkup ? `<ul class="recipe-method-chart" aria-label="Contributions by ingredient">${rowMarkup}</ul>` : `<p class="recipe-method-context">${escape(empty)}</p>`}
      ${missing ? `<details class="recipe-method-missing"><summary>Ingredients outside this breakdown (${unresolved.length})</summary><ul>${missing}</ul></details>` : ""}
      <p class="recipe-method-source"><a href="${method.source}" target="_blank" rel="noopener">Published ${escape(method.label)} method</a>
      ${fii && showFormula ? ' · <button class="text-button" type="button" data-graph-action="formula">See this recipe’s calculation</button>' : ""}</p>`;
  }

  chooser.addEventListener("change", render);
  parameter.addEventListener("change", () => {
    selectedParameter = Number(parameter.value);
    render();
  });
  return { render };
}
