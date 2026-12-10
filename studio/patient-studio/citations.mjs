export function citationSources(raw) {
  const sources = new Map();
  for (const source of Array.isArray(raw) ? raw : []) {
    if (typeof source?.url !== "string") continue;
    let url;
    try { url = new URL(source.url); } catch { continue; }
    if (url.protocol !== "https:" || sources.has(url.href)) continue;
    const issuer = typeof source.issuer === "string" && source.issuer.trim() || url.hostname;
    const title = typeof source.title === "string" && source.title.trim() || issuer;
    sources.set(url.href, { url: url.href, issuer, title });
  }
  return [...sources.values()];
}

export function chatCitations(raw, escape, moreButton) {
  const [first, ...more] = citationSources(raw);
  if (!first) return "";
  return ` <a class="citation" href="${escape(first.url)}" target="_blank" rel="noopener noreferrer" title="${escape(first.title)}">${escape(first.issuer)}</a>${more.length ? ` ${moreButton(`+${more.length} ${more.length === 1 ? "source" : "sources"}`)}` : ""}`;
}
