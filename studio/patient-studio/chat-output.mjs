import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({html:false, breaks:true}).disable("image");

export function answerMarkup(text) {
  return markdown.render(String(text || ""));
}

// Callers provide the action attributes for their own chat surface.
export function replyToolbar(action, reply, moreActions = "") {
  const thumb = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 5-7c.5-.7 2-.4 2.4.6.6 1.6.1 3.6-.4 5.4h5a2 2 0 0 1 2 2.4l-1.6 7.8A2.2 2.2 0 0 1 17.2 21H11l-4-1.5"/></svg>';
  const vote = (value, label) => `<button type="button" ${action} data-rating="${value}" aria-label="${label}" title="${label}" aria-pressed="${reply.rating === value}">${thumb}</button>`;
  const more = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3"/></svg>';
  const identity = reply.turnId ? ` data-reply-id="${encodeURIComponent(reply.turnId)}"` : "";
  return `<div class="reply-toolbar"${identity}>` + vote("up", "Thumbs up") + vote("down", "Thumbs down") +
    (moreActions ? `<details class="reply-more"><summary aria-label="More answer actions" title="More answer actions">${more}</summary><div class="reply-menu">${moreActions}</div></details>` : "") + "</div>";
}

const toolLabels = {
  explore_food: "Following recipe connections",
  analyze_meal: "Meal analyzer",
  ask_food_database: "Food database",
  save_meal: "Save meal",
  update_meal: "Update meal",
  delete_meal: "Remove meal",
  search_journal: "Journal search",
  search_recipes: "Recipe search",
  search_foods: "Food search",
  calculate_nutrition: "Nutrition calculation",
};

export function toolStep(call) {
  const args = call.args || {};
  const detail = args.food || args.query || args.title || args.plate || args.amount || "";
  return {tool:call.name, label:toolLabels[call.name] || "Chow Chow tool", detail:String(detail).slice(0,200), status:"Running"};
}

export function finishStep(step, result) {
  step.status = result.cancelled ? "Kept" : result.error ? "Failed" : "Done";
  const evidence = step.tool === "explore_food" ? result : step.tool === "ask_food_database" ? result.graph_hint : null;
  if (!result.error && Array.isArray(evidence?.trail)) {
    step.trail = evidence.trail.slice(0,5).map(({label,detail}) => ({
      label:String(label).slice(0,80), detail:String(detail).slice(0,210),
    }));
    return;
  }
  if (result.error) step.result = result.error;
  else if (result.foods) step.result = result.foods.length
    ? result.foods.length + (result.foods.length === 1 ? " match" : " matches") + (result.foods[0].name ? " · " + result.foods[0].name : "")
    : "No matches found";
  else if (result.reference) step.result = [result.reference.name, result.portion].filter(Boolean).join(" · ");
  else if (result.status === "ambiguous") step.result = "Several possible matches";
  else if (result.status === "no_match") step.result = "No matching food";
  else if (result.saved || result.removed) step.result = result.title;
  else if (result.entries) step.result = result.entries.length
    ? result.entries.length + (result.entries.length === 1 ? " entry found" : " entries found") + (result.entries[0].title ? " · " + result.entries[0].title : "")
    : "No matches found";
  else if (result.recipes) step.result = result.recipes.length + " results";
  if (step.result?.length > 110) step.result = step.result.slice(0,109) + "…";
}

const finishedLabels = {
  explore_food: "Checked food relationships",
  search_journal: "Checked your journal",
  search_foods: "Searched foods", search_recipes: "Searched recipes", search_web: "Searched recipe references",
  ask_food_database: "Checked the food database", search_knowledge: "Searched food references",
  identify_meal_photo: "Checked the meal photo", read_source: "Read the source",
  preview_nutrition: "Calculated nutrition", calculate_nutrition: "Calculated nutrition",
  save_meal: "Saved your meal", record_meal: "Saved meal details", update_meal: "Updated your meal",
  apply_meal_changes: "Processed your meal review", delete_meal: "Removed your meal",
};

export function stepsMarkup(steps, esc, active = false, saved = false) {
  if (!steps?.length) return "";
  const running = steps.filter(s => s.status === "Running").at(-1);
  const incomplete = steps.some(s => ["Failed","Interrupted","Running"].includes(s.status));
  const hasTrail = steps.some(s => s.status === "Done" && s.trail?.length);
  const summary = active ? running?.label || "Preparing your reply"
    : incomplete ? "Activity details" : saved ? "Meal updated" : hasTrail ? "How I checked the food" : "Activity";
  const trailMarkup = s => {
    if (s.status !== "Done" || !Array.isArray(s.trail) || !s.trail.length) return "";
    return '<div class="food-trail" role="list" aria-label="Food evidence">' +
      s.trail.slice(0,5).map((node,i) => '<div role="listitem"><span aria-hidden="true">' + (i+1) +
        '</span><div><strong>' + esc(node.label) + '</strong><p>' + esc(node.detail) +
        '</p></div></div>').join("") + '</div>';
  };
  const count = hasTrail ? steps.length + (steps.length === 1 ? " lookup" : " lookups")
    : steps.length + (steps.length === 1 ? " step" : " steps");
  const marker = status => {
    const glyph = {Done:"✓", Running:"", Failed:"!", Interrupted:"–", Kept:"–"}[status] ?? "·";
    return '<span aria-hidden="true" class="step-marker' + (status === "Running" ? " running" : "") + '">' + glyph + '</span>';
  };
  return '<details class="tool-steps"' + (active ? " open" : "") + '><summary>' +
    marker(active ? "Running" : incomplete ? "Interrupted" : "Done") + '<span>' + esc(summary) +
    ' <small>· ' + count + '</small></span></summary><ol>' + steps.map(s => {
      const label = s.status === "Done" ? finishedLabels[s.tool] || s.label : s.label;
      return '<li>' + marker(s.status) + '<div><strong>' + esc(label) + '</strong> <small>' +
        esc(s.status) + '</small>' + (s.result ? '<p>' + esc(s.result) + '</p>' : '') + trailMarkup(s) + '</div></li>';
    }).join("") + '</ol></details>';
}
