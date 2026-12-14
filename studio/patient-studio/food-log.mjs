// A single review surface is shared by chat, repeat meals and journal edits.
export function portionWeights(food, esc) {
  const w=food.photoWeight;
  const photo=w ? `<small class="photo-weight">Photo estimate · <b>${esc(String(w.estimate))} g</b> (range ${esc(String(w.low))}–${esc(String(w.high))} g)</small>` : "";
  const scale=food.scaleGrams!=null ? `<small>Scale weight · ${esc(String(food.scaleGrams))} g</small>` : "";
  const left=food.leftGrams!=null ? `<small>Estimated left · ${esc(String(food.leftGrams))} g</small>` : "";
  const eaten=food.eatenGrams!=null ? `<small><b>Estimated eaten · ${esc(String(food.eatenGrams))} g</b> (${esc(food.eatenSource)})</small>` : "";
  const revised=food.servingEstimateGrams!=null ? `<small>Your serving estimate · ${esc(String(food.servingEstimateGrams))} g</small>` : "";
  return photo+revised+scale+left+eaten;
}

export function logCard(log, index, esc, btn, updating=false) {
  const canKeepRecipe=log.recipe || log.foods.length>1;
  return `<section class="intake-card" aria-label="Current food log" aria-live="polite">
    <div class="intake-heading"><span>${log.type==="Drink" ? "Drink" : "Meal"} draft</span>${updating ? "" : btn("Edit","edit-food-log",{i:index},"link-btn")}</div>
    <h3>${esc(log.title)}</h3>
    ${log.mealPeriod ? `<small>${esc(log.mealPeriod)}</small>` : ""}
    ${log.repeatName ? `<small>From your journal · ${esc(log.repeatName)}${log.repeatDate ? " · "+esc(log.repeatDate) : ""}</small>` : ""}
    ${log.dishReference ? `<p>Recipe match · ${esc(log.dishReference.name)}</p>` : ""}
    <ul>${log.foods.map(f=>`<li><div><strong>${esc(f.name)}</strong><small>${f.reference ? "Food DB · "+esc(f.reference.name) : f.known ? "No reference selected" : "Identity unconfirmed"}</small>${portionWeights(f,esc)}</div><span>${esc(f.amount || (f.eatenGrams!=null ? "" : f.photoWeight ? "Amount eaten unknown" : "Amount unknown"))}</span></li>`).join("")}</ul>
    ${log.lookupFailed ? "<small>Food DB lookup unavailable. You can keep this as a partial log.</small>" : ""}
    ${canKeepRecipe && !updating ? `<label class="intake-recipe"><input type="checkbox" data-keep-log-recipe="${index}" ${log.keepRecipe ? "checked" : ""}> Keep this portion as a recipe</label>` : ""}
    <footer>${updating || !log.foods.length ? "" : btn(log.editingEntryId ? "Confirm changes" : "Confirm &amp; save","save-food-log",{i:index},"solid")}<small>${log.foods.some(f=>f.reference) || log.dishReference ? "Confirms the listed matches" : "Save with the details you know"}</small></footer>
    </section>`;
}

export function logEditor(log,esc) {
  return `<form id="food-log-editor" class="stack">
    ${log.foods.map((f,i)=>`<fieldset class="intake-edit"><legend>${esc(f.name)}</legend>
      ${portionWeights({...f,scaleGrams:null},esc)}
      <label class="field">Scale weight served (g)<input name="scale-${i}" type="number" min="0" step="any" value="${esc(String(f.scaleGrams ?? ""))}"></label>
      <label class="field">Amount consumed<input name="amount-${i}" maxlength="80" placeholder="e.g. 180 mL" value="${esc(f.amount)}"></label>
      <details><summary>Food and reference</summary><div class="stack">
      <label class="field">Food or drink<input required name="name-${i}" maxlength="120" value="${esc(f.name)}"></label>
      <label class="field">Food DB match<select name="ref-${i}">
      <option value="" ${!f.reference ? "selected" : ""}>Leave unmatched</option>
      ${(f.options || []).map((r,n)=>`<option value="${n}" ${r.kind===f.reference?.kind && r.id===f.reference?.id ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label></div></details>
      </fieldset>`).join("")}
    <details class="history-card"><summary>Name, date and log type</summary><div class="stack edit-line">
    <label class="field">Name<input required name="title" maxlength="100" value="${esc(log.title)}"></label>
    <label class="field">Log as<select name="type"><option ${log.type==="Meal"?"selected":""}>Meal</option><option ${log.type==="Drink"?"selected":""}>Drink</option></select></label>
    <label class="field">Meal occasion (optional)<input name="mealPeriod" maxlength="40" value="${esc(log.mealPeriod || "")}" placeholder="e.g. Lunch"></label>
    ${log.dishReference ? '<label><input type="checkbox" name="useDish" checked> Use this recipe match</label>' : ""}
    <div class="fields"><label class="field">Date<input type="date" required name="date" value="${esc(log.date)}"></label><label class="field">Time<input type="time" name="time" value="${esc(log.time)}"></label></div></div></details>
    <button class="solid" type="submit">Update draft</button></form>`;
}
