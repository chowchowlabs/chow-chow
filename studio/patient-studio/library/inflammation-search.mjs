const topic = /\b(?:anti[- ]?inflam\w*|inflam(?:m)?(?:ation|atory|ed)?|fii|food inflammation index)\b/i;
const recipe = /\b(?:recipes?|dishes?|meals?|dinners?|lunch(?:es)?|breakfasts?|soups?|sauces?|salads?|bowls?|smoothies?|snacks?|cook|make)\b/i;
const ingredient = /\b(?:ingredients?|foods?|vegetables?|fruits?|spices?|herbs?)\b/i;
const clinical = /\b(?:crohn\w*|celiac|coeliac|ibd|inflammatory bowel|colitis|allerg\w*|gluten[- ]free|flare|treat|cure|my symptoms)\b/i;

export const inflammationSource = {
  issuer: "FII study",
  title: "Food Inflammation Index study",
  url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12302825/",
};

export function requestedMethod(text) {
  return [
    ["edii", /\be[- ]?dii\b|energy[- ]adjusted dietary inflammatory index/i],
    ["dii", /\bdii\b|dietary inflammatory index/i],
    ["dis", /\bdis\b|dietary inflammation score/i],
    ["edip", /\bedip\b|empirical dietary inflammatory pattern/i],
    ["aidi", /\baidi(?:-20)?\b|anti-inflammatory diet index/i],
    ["medas", /\bmedas\b/i], ["nova", /\bnova\b/i], ["siga", /\bsiga\b/i], ["unc", /\bunc\b/i],
  ].find(([, pattern]) => pattern.test(text))?.[0];
}

export function inflammationIntent(question, previous = null) {
  const text = question.normalize("NFKC").trim();
  const method = requestedMethod(text);
  if (clinical.test(text)) return null;
  const continuing = previous && /^(?:and |only |what about |how about |with |without |under |within |show me more\b)/i.test(text);
  const contextualChart = previous?.result?.route && /\b(?:chart|breakdown|contributions?)\b/i.test(text);
  if (!topic.test(text) && !(method && (ingredient.test(text) || recipe.test(text))) && !continuing && !contextualChart) return null;
  if (/^(?:what (?:is|does) (?:the )?(?:food )?(?:inflammation|fii)|why does )/i.test(text) && !/\b(?:of|for)\b/i.test(text)) return null;
  const detail = /\b(?:chart|breakdown|contributions?)\b|\b(?:index|score)\b.{0,12}\b(?:of|for)\b/i.test(text);
  const sort = /\b(?:high(?:er|est)?|most)\b/i.test(text) ? "high" :
    /\b(?:low(?:er|est)?|least|less|anti[- ]?inflam\w*)\b/i.test(text) ? "low" : continuing && previous.sort ? previous.sort : "all";
  const ingredientListing = /\b(?:anti[- ]?inflammatory|low(?:er|est)?[- ]inflammation|high(?:er|est)?[- ]inflammation)\s+(?:cooking\s+)?(?:ingredients?|foods?)\b/i.test(text);
  const type = ingredientListing || (!recipe.test(text) && ingredient.test(text)) ? "ingredients" :
    (recipe.test(text) || /\bchart\b/i.test(text) ? "recipes" : continuing ? previous.type : "ingredients");
  const maxTime = text.match(/\b(under|within|up to|at most)\s+(\d{1,3})\s*(minutes?|mins?|hours?)\b/i);
  const time = maxTime ? Math.min(999, Number(maxTime[2]) * (/hour/i.test(maxTime[3]) ? 60 : 1) - Number(maxTime[1].toLowerCase() === "under")) :
    continuing ? previous.time : undefined;
  const withTerm = text.match(/\b(?:with|using)\s+(.+?)(?=\s+(?:under|within|up to|without|and with)\b|[?!.]|$)/i)?.[1];
  const withoutTerm = text.match(/\bwithout\s+(.+?)(?=\s+(?:under|within|up to|with)\b|[?!.]|$)/i)?.[1];
  const named = text.match(/\b(?:chart|breakdown|score|index|contributions?)\s+(?:for|of)\s+(.+?)[?!.]*$/i)?.[1];
  const cleaned = text.replace(/\b(?:with|without|using|under|within|up to|at most)\s+.+$/i, "")
    .replace(/\b(?:energy[- ]adjusted dietary inflammatory index|dietary inflammatory index|dietary inflammation score|empirical dietary inflammatory pattern|anti-inflammatory diet index|e[- ]?dii|dii|dis|edip|aidi(?:-20)?|medas|nova|siga|unc)\b/gi, " ")
    .replace(/\b(?:anti[- ]?)?inflam(?:m)?(?:ation|atory|ed)?\b/gi, " ")
    .replace(/\b(?:find|search|look|up|show|give|me|some|which|what|list|can|i|we|could|want|please|data|available|inputs|coverage|the|a|an|in|for|of|to|and|what about|how about|have|has|is|are|their|its|on|it|this|only|quick|more|by|with|high|higher|highest|most|low|lower|lowest|least|less|food|foods|index|scores?|fii|rank(?:ed|ing)?|sort(?:ed)?|chart|breakdown|contributions?|ingredients?|recipes?|dishes?|meals?|cook|make)\b/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const title = named?.replace(/^(?:the recipe for |the )/i, "");
  const namedDetail = title && !/^(?:it|that|this|(?:this|that|the) recipe|the first one)$/i.test(title);
  return {
    type, sort, detail, method: method || (continuing ? previous.method : "fii"),
    query: (namedDetail ? title : (type === "ingredients" && withTerm && !/^(?:a |the )?(?:low|high|fii|inflam)/i.test(withTerm) ? withTerm : cleaned) || (continuing ? previous.query : "")).slice(0, 170),
    ...(time !== undefined ? {time} : {}),
    include: type === "recipes" && withTerm && !topic.test(withTerm) && !requestedMethod(withTerm) ? [withTerm] : continuing ? previous.include || [] : [],
    exclude: withoutTerm ? [withoutTerm] : continuing ? previous.exclude || [] : [],
  };
}

export function inflammationHash(search) {
  const params = new URLSearchParams({ type: search.type, sort: search.sort, q: search.query || "" });
  if (search.method && search.method !== "fii") params.set("method", search.method);
  if (search.time != null) params.set("time", search.time);
  for (const value of search.include || []) params.append("include", value);
  for (const value of search.exclude || []) params.append("exclude", value);
  return "#library/inflammation?" + params;
}

export function inflammationAt(hash) {
  const prefix = "#library/inflammation?";
  if (!hash.startsWith(prefix)) return null;
  const params = new URLSearchParams(hash.slice(prefix.length));
  const type = params.get("type"), sort = params.get("sort");
  if (!["ingredients", "recipes"].includes(type) || !["low", "high", "scored", "all"].includes(sort)) return null;
  return { type, sort, method: params.get("method") || "fii", query: (params.get("q") || "").slice(0, 170),
    time: params.has("time") && /^\d{1,3}$/.test(params.get("time")) ? Number(params.get("time")) : null,
    include: params.getAll("include").slice(0, 12), exclude: params.getAll("exclude").slice(0, 12) };
}
