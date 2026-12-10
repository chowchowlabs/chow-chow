const prefix = "#library/recipe/";
const catalogSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const privateTypes = new Set(["saved", "meal", "starter"]);

export function recipeHash({ type, id }) {
  return prefix + (type === "catalog" ? "" : type + "/") + encodeURIComponent(id);
}

export function recipeAt(hash) {
  if (!hash.startsWith(prefix)) return null;
  const [path, query = ""] = hash.slice(prefix.length).split("?", 2);
  const params = new URLSearchParams(query);
  const section = params.get("section"), method = params.get("method");
  const options = section === "chart" ? {section, ...(method && /^[a-z]{3,6}$/.test(method) ? {method} : {})} : {};
  const parts = path.split("/");
  if (parts.length === 1 && parts[0].length <= 180 && catalogSlug.test(parts[0])) {
    return { type: "catalog", id: parts[0], ...options };
  }
  if (parts.length !== 2 || !privateTypes.has(parts[0])) return null;
  try {
    const id = decodeURIComponent(parts[1]);
    if (id.length && id.length <= 180 && !/[\p{Cc}/]/u.test(id)) return { type: parts[0], id, ...options };
  } catch {}
  return null;
}
