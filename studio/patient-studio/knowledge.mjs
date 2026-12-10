const celiacTreatment = {
  id: "celiac-treatment",
  tag: "celiac",
  title: "Why gluten matters in celiac disease",
  text: "For people with celiac disease, eating gluten triggers an immune reaction that can damage the small intestine. A lifelong gluten-free diet is the standard treatment. Gluten is found in wheat, barley, and rye.",
  reference: {
    issuer: "NIDDK",
    title: "Treatment for Celiac Disease",
    url: "https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/treatment",
  },
};

const crohnDefinition = {
  id: "crohn-definition",
  tag: "crohn",
  title: "What is Crohn’s disease?",
  text: "Crohn’s disease is a long-term type of inflammatory bowel disease (IBD). It causes inflammation in the digestive tract, most often where the small intestine meets the large intestine. Symptoms can flare up and can include belly pain, diarrhea, and weight loss.",
  reference: {
    issuer: "NIDDK",
    title: "Crohn’s Disease",
    url: "https://www.niddk.nih.gov/health-information/digestive-diseases/crohns-disease",
  },
};

export const appGuidance = [celiacTreatment, crohnDefinition];

export function normalizeConditionNames(question) {
  return question.replace(/\b(?:crohn|chron)(?:['’]?s)?\b/gi, "Crohn’s");
}

function asksForCrohnDefinition(question) {
  const subject = normalizeConditionNames(question).trim()
    .replace(/^(?:(?:oh|ok(?:ay)?|thanks|got it|and|so)[\s,!.–—]+)+/i, "")
    .replace(/[\s.!?]+$/, "")
    .replace(/^what does (.+) mean$/i, "$1")
    .replace(/^(?:(?:could|can) you )?(?:explain|define|tell me (?:about|what (?:is|are))|what (?:is|are)|what['’]s)\s+/i, "")
    .replace(/\s+(?:exactly|please)$/i, "");
  return /^Crohn’s(?:\s+disease)?$/i.test(subject);
}

function asksAboutCeliacGluten(question) {
  const asksAboutGluten = /\b(?:gluten\s+(?:bad|harmful|dangerous|unsafe|safe|causes?|affects?|triggers?)|(?:eat(?:ing|s)?|consum(?:e|es|ing)|avoid(?:ing)?)\s+gluten(?![- ]free)|(?:gluten|gluten-containing foods)\s+do\s+(?:to|in))\b/i;
  return /\b(?:celiac|coeliac)\b/i.test(question) && asksAboutGluten.test(question) &&
    !/\b(?:recipe|cross[- ]contact|cross[- ]contamination)\b/i.test(question);
}

export function reviewedHealthAnswer(question) {
  if (typeof question !== "string") return null;
  const card = asksForCrohnDefinition(question) ? crohnDefinition :
    asksAboutCeliacGluten(question) ? celiacTreatment : null;
  return card && { text: card.text, sources: [card.reference], guidanceId: card.id };
}

export const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export function guidanceURL(card, suggest = false) {
  const params = new URLSearchParams({ article: card.id, version: card.version });
  if (suggest) params.set("suggest", "1");
  return "/knowledge?" + params;
}

export function guidancePassage(card, { detail = false } = {}) {
  const original = typeof card.source?.url === "string" && /^https:\/\//i.test(card.source.url)
    ? `<a href="${escapeHTML(card.source.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(card.source.title)}</a>`
    : escapeHTML(card.source?.title);
  const review = card.source?.reviewedOn
    ? `<p class="sub">Reviewed ${escapeHTML(card.source.reviewedOn)}${card.source.reviewer ? " by " + escapeHTML(card.source.reviewer) : ""}</p>`
    : "";
  return `<article class="guidance-passage">
    ${detail ? "" : `<h3>${escapeHTML(card.title)}</h3>`}
    <p>${escapeHTML(card.text)}</p>
    <p class="sub">${escapeHTML(card.source?.issuer)} · ${original}</p>
    ${detail ? review : `<a href="${escapeHTML(guidanceURL(card))}" target="_blank" rel="noopener">Read guidance</a>
    <a href="${escapeHTML(guidanceURL(card, true))}" target="_blank" rel="noopener">Suggest an edit</a>`}
  </article>`;
}
