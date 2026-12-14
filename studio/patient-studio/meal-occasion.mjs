// The interpreter identifies an occasion; the diner's own words supply the label.
export function statedOccasion(label, words) {
  if (typeof label !== "string" || !label.trim() || label.length > 40) return "";
  const tokens = text => text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") || "";
  const occasion = tokens(label);
  return occasion && (" " + tokens(words) + " ").includes(" " + occasion + " ") ? label.trim() : "";
}
