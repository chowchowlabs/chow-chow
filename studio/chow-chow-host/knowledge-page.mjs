import { escapeHTML as esc, guidancePassage, guidanceURL } from "../patient-studio/knowledge.mjs";
import { searchGuidance } from "./knowledge-search.mjs";

import { starterQuestion } from "./knowledge-questions.mjs";

export function knowledgeChatURL(question = "", card) {
  const params = new URLSearchParams();
  if (question) params.set("q",question);
  if (card) { params.set("article",card.id); params.set("version",card.version); }
  return "/patient/studio/#ask-knowledge?" + params;
}

export function knowledgePage(title, content, { browse = false } = {}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#faf9f6"><link rel="icon" href="/patient/studio/chow-chow-mark.svg" type="image/svg+xml"><title>${esc(title)} · Chow Chow</title><script src="/patient/studio/appearance.js"></script>
<link rel="stylesheet" href="/patient/studio/appearance.css"><link rel="stylesheet" href="/patient/studio/style.css">
</head><body class="knowledge-page"><main>
<nav aria-label="Knowledge navigation"><a href="${browse ? "/patient/studio/" : "/knowledge"}">${browse ? "Back to Chow Chow" : "All guidance"}</a></nav>
<h1>${esc(title)}</h1>${content}</main></body></html>`;
}

export function knowledgeIndex(cards, query) {
  const groups = new Map();
  for (const card of searchGuidance(cards, query)) {
    if (!groups.has(card.topic)) groups.set(card.topic, []);
    groups.get(card.topic).push(card);
  }
  const sections = [...groups];
  if (!query.trim()) sections.sort(([a], [b]) => a.localeCompare(b));
  const starters = ["celiac-oats","child-school-meals","composition-index"].map(id=>cards.find(card=>card.id===id))
    .filter(Boolean).map(starterQuestion).filter(Boolean);
  const results = sections.map(([topic, articles]) =>
    `<section><h2>${esc(topic)}</h2><ul class="guidance-list">${articles.map(card =>
      `<li><a href="${esc(guidanceURL(card))}">${esc(card.title)}</a><span class="sub">${esc(card.source.issuer)}</span></li>`,
    ).join("")}</ul></section>`,
  ).join("");
  return knowledgePage("Knowledge & sources", `
    <form class="knowledge-search" action="/knowledge" method="get">
      <label class="field">Search guidance<input name="q" type="search" maxlength="160" value="${esc(query)}"></label>
      <button class="outline">Search</button>
    </form>
    ${query.trim() ? "" : `<section><h2>Questions to ask in chat</h2><ul>${starters.map(question=>`<li><a href="${esc(knowledgeChatURL(question))}">${esc(question)}</a></li>`).join("")}</ul>
      <a href="${esc(knowledgeChatURL())}">Ask your own question</a></section>`}
    ${results || '<p>No guidance matches your search. <a href="/knowledge">See all guidance</a></p>'}
  `, { browse: true });
}

export function knowledgeArticle(card, { feedbackId, input = {}, error, submitted, question = "", answer, askError } = {}) {
  const article = guidancePassage(card, { detail: true });
  const starter = starterQuestion(card);
  const suggestion = feedbackId ? `<form class="stack guidance-feedback" action="${esc(guidanceURL(card, true))}" method="post">
    <h2>Suggest an edit</h2>
    <input type="hidden" name="id" value="${esc(feedbackId)}">
    ${error ? `<p role="alert" class="form-error">${esc(error)}</p>` : ""}
    <label class="field">What should we change?<textarea name="comment" rows="4" maxlength="2000" required${error ? " autofocus" : ""}>${esc(input.comment)}</textarea></label>
    <label class="field">Suggested wording (optional)<textarea name="replacement" rows="3" maxlength="2000">${esc(input.replacement)}</textarea></label>
    <label class="field">Source link (optional)<input name="source" type="url" maxlength="1000" value="${esc(input.source)}"></label>
    <button class="solid">Send suggestion</button>
  </form>` : `<a href="${esc(guidanceURL(card, true))}">Suggest an edit</a>`;
  return knowledgePage(card.title, `<p class="sub">${esc(card.topic)}</p>
    ${submitted ? '<p role="status" class="paper">Your suggestion was sent for review.</p>' : ""}
    ${article}
    ${feedbackId ? "" : `<h2>Ask about this article</h2>
      ${starter ? `<p><a href="${esc(knowledgeChatURL(starter,card))}">${esc(starter)}</a></p>` : ""}
      <form class="stack" method="post" action="${esc(guidanceURL(card))}&amp;ask=1&amp;chat=1">
      <label class="field">Your question<input name="question" maxlength="400" required value="${esc(question)}"></label>
      <button class="outline">Open in chat</button></form>
      ${answer ? `<p data-article-answer>${esc(answer)}</p>` : ""}
      ${askError ? `<p role="alert">${esc(askError)}</p>` : ""}`}${suggestion}`);
}
