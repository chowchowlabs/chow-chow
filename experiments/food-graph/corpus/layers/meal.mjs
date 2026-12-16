const $ = (s) => document.querySelector(s);
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function button(label, call) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = call;
  return b;
}
function link(id, label) {
  const a = el("a", label || "#" + id);
  a.href = "http://127.0.0.1:18796/?food=" + id;
  a.target = "_blank";
  a.rel = "noreferrer";
  return a;
}
const num = (v) =>
  Number(v.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const metrics = {
  kcal: ["Energy", "kcal"],
  protein: ["Protein", "g"],
  carbs: ["Carbs", "g"],
  fat: ["Fat", "g"],
  fiber: ["Fiber", "g"],
  sodium: ["Sodium", "mg"],
  fii: ["Wang S1 contribution", "FII"],
};
let draft,
  working = false;
function page(id) {
  document.querySelectorAll("[data-page]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.page === id));
    $("#" + b.dataset.page).hidden = b.dataset.page !== id;
  });
}
document
  .querySelectorAll("[data-page]")
  .forEach((b) => (b.onclick = () => page(b.dataset.page)));
function details(label) {
  const d = el("details");
  d.append(el("summary", label));
  return d;
}
function summary(meal, editable = false) {
  const box = el("article");
  if (meal.question) {
    box.append(el("h3", "So far"));
  } else {
    box.append(
      el(
        "h3",
        {
          incomplete: "Incomplete · total withheld",
          estimated: "Estimated nutrition",
          "reported weights": "Nutrition from reported weights",
        }[meal.status],
      ),
    );
    box.append(
      el(
        "p",
        meal.share
          ? num(meal.share * 100) + "% of the recorded food"
          : "Amount eaten unknown",
        "meta",
      ),
    );
    if (meal.missing.length)
      box.append(el("p", "Unresolved · " + meal.missing.join(", ")));
    const grid = el("div", undefined, "numbers");
    for (const [key, [label, unit]] of Object.entries(metrics)) {
      const r = meal.totals[key];
      if (!r) continue;
      const cell = el("div");
      cell.append(
        el("span", label, "meta"),
        el("strong", num(r[0]) + " " + unit),
      );
      if (r[1] !== r[2])
        cell.append(
          el("span", num(r[1]) + "–" + num(r[2]) + " " + unit, "meta"),
        );
      grid.append(cell);
    }
    box.append(grid);
    if (meal.items.some((r) => r.automatic))
      box.append(
        el(
          "p",
          "Quick review used recipe weights. Open each estimated food to check or change it before saving.",
        ),
      );
    if (meal.goal === "fii" || meal.totals.fii)
      box.append(
        el(
          "p",
          meal.totals.fii
            ? "Sum of raw Wang S1 values scaled by weight. This research estimate cannot predict an individual response."
            : "Wang FII withheld. Every food needs a verified 2017–18 reference and an amount.",
          "meta",
        ),
      );
    if (meal.totals.kcal?.[1] !== meal.totals.kcal?.[2])
      box.append(
        el(
          "p",
          "Ranges reflect differences in recipe weights. They exclude variation in nutrient composition.",
          "meta",
        ),
      );
  }
  for (const [index, r] of meal.items.entries()) {
    const d = details(
      (r.name || r.term) +
        " · " +
        (r.eaten_g
          ? num(r.eaten_g) + " g"
          : r.servings && meal.share
            ? num(r.servings * meal.share) + " serving(s)"
            : r.basis),
    );
    d.append(
      el("p", r.raw + " · " + r.basis + (r.automatic ? " · quick review" : "")),
    );
    if (r.values?.fii)
      d.append(link(r.id - 100000000, "View published Wang S1 value ↗"));
    if (r.id) d.append(link(r.id, "View food #" + r.id + " ↗"));
    if (r.evidence) {
      const e = r.evidence;
      d.append(
        el(
          "p",
          num(e.median) +
            " g per " +
            r.unit +
            " · middle 80% from " +
            num(e.low) +
            " to " +
            num(e.high) +
            " g across " +
            e.sites +
            " websites (" +
            num(e.lines) +
            " lines).",
        ),
        link(e.id, "See the graph evidence ↗"),
      );
    }
    if (r.personal)
      d.append(
        el(
          "p",
          "Personal measurement · " +
            num(r.personal.grams) +
            " g per " +
            r.unit +
            " from meal #" +
            r.personal.meal,
        ),
      );
    if (r.remember)
      d.append(el("p", "This weighed portion will be remembered when saved."));
    if (r.values)
      d.append(
        el(
          "p",
          Object.entries(metrics)
            .filter(([k]) => r.values[k])
            .map(([k, [name, u]]) => name + " " + num(r.values[k][0]) + " " + u)
            .join(" · "),
        ),
      );
    if (r.components?.length) {
      d.append(
        el(
          "p",
          "Source formula · ingredient weights before serving adjustments",
          "meta",
        ),
      );
      const ul = el("ul");
      for (const c of r.components) {
        const li = el("li");
        li.append(
          c.id ? link(c.id, c.raw) : el("span", c.raw + " · unresolved"),
        );
        ul.append(li);
      }
      d.append(ul);
    }
    if (editable && !meal.question) {
      const form = el("form", undefined, "row");
      const input = el("input");
      input.required = true;
      input.maxLength = 180;
      input.value = r.raw;
      input.setAttribute("aria-label", "Correct ingredient " + (index + 1));
      form.append(input, el("button", "Correct item"));
      form.onsubmit = (e) => {
        e.preventDefault();
        send({
          action: "replace",
          index,
          text: input.value,
          token: draft.token,
        });
      };
      d.append(form);
    }
    box.append(d);
  }
  const path = details("How the agent got here");
  for (const t of meal.trace) path.append(el("p", t, "meta"));
  box.append(path);
  return box;
}
function reset() {
  draft = null;
  $("#start").hidden = false;
  $("#draft").hidden = true;
  $("#meal").value = "";
  $("#status").textContent = "";
}
function history(data) {
  $("#remote").hidden = !data.haiku;
  $("#haiku").checked = false;
  const entries = $("#entries"),
    mem = $("#memories");
  entries.replaceChildren();
  mem.replaceChildren();
  if (!data.entries.length) entries.append(el("p", "No meals saved yet."));
  for (const e of data.entries) {
    const card = summary(e.meal);
    card.prepend(
      el("h3", e.title),
      el("p", "#" + e.id + " · " + new Date(e.when).toLocaleString(), "meta"),
    );
    card.append(
      button("Log again", () => send({ action: "repeat", meal: e.id })),
    );
    entries.append(card);
  }
  if (!data.memories.length) mem.append(el("p", "No saved measurements yet."));
  for (const m of data.memories) {
    const a = el("article");
    a.append(
      el("h3", m.term + " · " + num(m.grams) + " g per " + m.unit),
      el("p", "Measured in meal #" + m.meal),
      link(m.food),
      button("Forget portion", () => send({ action: "forget", ...m })),
    );
    mem.append(a);
  }
}
function present(d) {
  draft = d;
  page("log");
  $("#start").hidden = true;
  $("#draft").hidden = false;
  $("#said").textContent = d.title;
  $("#review").replaceChildren(summary(d, true));
  $("#save").hidden = !!d.question;
  $("#dialog").hidden = !d.question;
  if (!d.question) {
    $("#save").textContent =
      d.status === "incomplete" ? "Save incomplete meal" : "Save meal";
    $("#review").scrollIntoView({ block: "nearest" });
    return;
  }
  const q = d.question;
  $("#prompt").textContent = q.text;
  const why = $("#why");
  why.replaceChildren();
  if (q.ranking) {
    const heading = metrics[d.goal][0];
    const explanation = details("Why this question? · " + heading);
    const list = el("ol");
    for (const item of q.ranking) {
      const li = el("li");
      li.append(el("strong", item.label), el("p", item.reason));
      if (item.priority != null)
        li.append(
          el(
            "p",
            "Priority " +
              Number(item.priority.toPrecision(3)) +
              " · useful reply weight " +
              item.chance +
              " · effort " +
              item.effort,
            "meta",
          ),
        );
      list.append(li);
    }
    explanation.append(
      list,
      el(
        "p",
        "Food and safety checks come first. For comparable answers, priority is the variance they could resolve, multiplied by the useful reply weight and divided by effort. These are illustrative assumptions. Each reply changes the comparison.",
        "meta",
      ),
    );
    why.append(explanation);
  }
  $("#clues").replaceChildren(...(q.clues || []).map((c) => el("p", c)));
  $("#choices").replaceChildren(
    ...q.choices.map((s) => button(s, () => answer(s))),
  );
  $("#reply").value = "";
  $("#reply").placeholder =
    {
      amount: "I weighed 132 g",
      share: "2 of 8 or 25%",
      identity: "More specific food name",
      clarify: "Ingredients and amounts",
      servings: "Number of servings",
    }[q.kind] || "Your answer";
  $("#answer").hidden = ["memory", "label", "split"].includes(q.kind);
  $("#prompt").focus({ preventScroll: true });
  $("#prompt").scrollIntoView({ block: "nearest" });
}
async function send(data) {
  if (working) return;
  working = true;
  $("#status").textContent = data
    ? "Checking the meal…"
    : "Opening Mira’s journal…";
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const res = await fetch(
      data ? "/meal" : "/history",
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    const value = await res.json();
    if (!res.ok) throw Error(value.error || "Unable to update this meal.");
    $("#status").textContent = "";
    if (value.entries) {
      history(value);
      if (data?.action === "save") {
        reset();
        page("journal");
        $("#status").textContent = "Meal saved in Mira’s local journal.";
      }
    } else present(value);
  } catch (e) {
    $("#status").textContent = e.message;
    $("#status").scrollIntoView({ block: "nearest" });
  } finally {
    working = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}
function answer(text) {
  return send({ action: "answer", token: draft.token, text });
}
function settings() {
  const goal = $("#goal").value;
  const limits = {
    kcal: "20 kcal",
    protein: "1 g of protein",
    carbs: "2 g of carbs",
    fat: "1 g of fat",
    fiber: "0.5 g of fiber",
    sodium: "50 mg of sodium",
  };
  $("#quick").disabled = goal === "fii";
  $("#limits").textContent =
    goal === "fii"
      ? "Quick estimates are off. Only matched USDA 2017–18 foods with reproduced Wang S1 values qualify."
      : "Skip remaining weight questions only when the combined recipe range spans at most " +
        limits[goal] +
        (goal === "kcal" ? "" : " and 20 kcal") +
        ". You review before saving.";
  return { goal, quick: $("#quick").checked && !$("#quick").disabled };
}
$("#goal").onchange = settings;
settings();
$("#entry").onsubmit = (e) => {
  e.preventDefault();
  const haiku = !$("#remote").hidden && $("#haiku").checked;
  $("#haiku").checked = false;
  send({ action: "start", text: $("#meal").value, haiku, ...settings() });
};
$("#answer").onsubmit = (e) => {
  e.preventDefault();
  answer($("#reply").value);
};
$("#save").onclick = () => send({ action: "save", token: draft.token });
$("#restart").onclick = reset;
for (const text of [
  "I used one cup of flour",
  "I ate 1 cup rolled oats and 1 cup all purpose flour",
  "I used 1 cup all-purpose flour and 20 g honey and ate 2 of 8 muffins",
  "I ate 150 g of raw banana and 15 g of honey",
  "I had a bowl of brown rice",
  "I ate some homemade pancakes",
  "I had a serving of Chickpea bowl with house dressing",
]) {
  $("#ideas").append(
    button(text, () => {
      $("#meal").value = text;
      $("#entry").requestSubmit();
    }),
  );
}
send();

function openSection() {
  const section = location.hash.slice(1);
  if (["journal", "memory", "log"].includes(section)) page(section);
}
window.addEventListener("hashchange", openSection);
openSection();
