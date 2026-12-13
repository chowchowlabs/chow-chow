import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({html:false, breaks:true}).disable("image");

export function answerMarkup(text) {
  return markdown.render(String(text || ""));
}

const toolLabels = {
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
  return {label:toolLabels[call.name] || "Chow Chow tool", detail:String(detail).slice(0,200), status:"Running"};
}

export function finishStep(step, result) {
  step.status = result.cancelled ? "Kept" : result.error ? "Failed" : "Done";
  if (result.error) step.result = result.error;
  else if (result.foods) step.result = result.foods.map(f=>f.name).filter(Boolean).slice(0,8).join(", ");
  else if (result.reference) step.result = [result.reference.name, result.portion].filter(Boolean).join(" · ");
  else if (result.status === "ambiguous") step.result = "Several possible matches";
  else if (result.status === "no_match") step.result = "No matching food";
  else if (result.saved || result.removed) step.result = result.title;
  else if (result.recipes || result.entries) step.result = (result.recipes || result.entries).length + " results";
}

export function stepsMarkup(steps, esc) {
  if (!steps?.length) return "";
  const running = steps.find(s=>s.status === "Running");
  const label = running ? running.label + " · Running" : steps.length + (steps.length === 1 ? " tool step" : " tool steps");
  return '<details class="tool-steps"><summary>' + esc(label) + '</summary><ol>' +
    steps.map(s=>'<li><div><strong>' + esc(s.label) + '</strong><small>' + esc(s.status) +
      '</small></div>' + [s.detail,s.result].filter(Boolean).map(v=>'<p>'+esc(v)+'</p>').join("") + '</li>').join("") + '</ol></details>';
}
