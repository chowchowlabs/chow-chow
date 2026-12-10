import { normalizeConditionNames } from "../patient-studio/knowledge.mjs";
import { embed } from "../web/inflammation/embeddings.mjs";

const stopWords = new Set("a an about and are be can do does for from how i in is it me my of on or should that the to what when where which who why with would you".split(" "));
const generalTerms = new Set("diet disease eating food foods health meal meals nutrition recipe recipes".split(" "));
const searchAliases = {
  "celiac-contact": "cross contamination shared kitchen utensils cookware",
  "composition-index": "FII",
  "crohn-stricture": "bowel stricture",
};

function terms(text) {
  return normalizeConditionNames(text)
    .toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/\bcrohn’s\b/g, "crohns")
    .replace(/['’]s\b/g, "").replace(/\bcoeliac\b/g, "celiac")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

function oneEditApart(a, b) {
  if (a.length < b.length) return oneEditApart(b, a);
  if (a.length - b.length > 1) return false;
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function termMatch(query, word) {
  if (query === word) return 1;
  if (query.length >= 4 && word.startsWith(query)) return 0.8;
  if (query.length >= 5 && word.length >= 4 && oneEditApart(query, word)) return 0.65;
  return 0;
}

export function searchGuidance(cards, query) {
  if (!query.trim()) return cards;
  const queryTerms = [...new Set(terms(query).filter(word => !stopWords.has(word)))];
  if (!queryTerms.length) return [];
  const specificTerms = queryTerms.filter(word => !generalTerms.has(word)).length;
  const queryVector = embed(queryTerms.join(" "));
  const ranked = [];
  for (const card of cards) {
    const aliases = searchAliases[card.id] ?? "";
    const titleWords = terms(card.title).filter(word => !stopWords.has(word));
    const fields = [
      [titleWords, 1],
      [terms(card.topic + " " + card.id + " " + aliases), 0.85],
      [terms(card.text), 0.7],
      [terms([card.source.title, card.source.issuer].join(" ")), 0.55],
    ];
    const matches = queryTerms.map(term => Math.max(...fields.map(([words, weight]) =>
      words.reduce((best, word) => Math.max(best, weight * termMatch(term, word)), 0),
    )));
    const lexical = matches.reduce((sum, match) => sum + match, 0) / queryTerms.length;
    const complete = matches.every(match => match > 0);
    const anchored = matches.some((match, i) => match > 0 && !generalTerms.has(queryTerms[i]));
    const vector = embed(terms([card.title, card.topic, aliases, card.text, card.source.title].join(" ")).join(" "));
    const similarity = vector.reduce((sum, value, i) => sum + value * queryVector[i], 0);

    // A close semantic match can fill gaps in a longer query. Require stronger
    // evidence when the query shares no specific vocabulary with the passage.
    const semanticMatch = queryTerms.length >= 2 &&
      (anchored ? similarity >= 0.43 : specificTerms >= 2 && similarity >= 0.63);
    if (!complete && !semanticMatch) continue;
    const titleCoverage = titleWords.filter(word => queryTerms.includes(word)).length / Math.max(titleWords.length, 1);
    ranked.push({ card, complete, score: lexical + 0.5 * titleCoverage + 0.35 * similarity });
  }
  ranked.sort((a, b) => Number(b.complete) - Number(a.complete) || b.score - a.score);
  return ranked.map(({ card }) => card);
}
