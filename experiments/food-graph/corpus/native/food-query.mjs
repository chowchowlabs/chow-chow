// Only interpolate a decimal record ID. Never accept Cypher from a link.
export function foodQuery(params) {
  const id = params.get("food");
  if (!/^[0-9]{1,9}$/.test(id)) {
    return `MATCH (food:Food) WHERE food.kind = 'label' AND food.name = 'hummus'
WITH food LIMIT 1 MATCH (food)<-[uses:CONTAINS]-(dish:Food)
WITH food,uses,dish ORDER BY dish.id LIMIT 8
MATCH (dish)-[line:CONTAINS]->(part:Food)
RETURN food,uses,dish,line,part LIMIT 120;`;
  }
  const mode = params.get("mode");
  // The extended graph has more node types and keeps source statements
  // separate from hypotheses. Each query is bounded at the selected food.
  if (params.get("layer") === "4") {
    const raw =
      "CONTAINS|CITES|TAGGED_WITH|HAS_GTIN|ALSO_NAMED|PUBLISHED_BY|PORTION_MASS|HAS_NUTRIENT|REPORTS|PUBLISHED_FII";
    const inferred =
      "POSSIBLE_ALIAS|PARENTHETICAL|INTERPRETED_AS|CHECK_SERVING_BASIS|VARIANT_SWAP|LEARNED_MASS|SIMILAR_NUTRIENTS|PARSED_AS|CANDIDATE|CONTEXT|FORM_OF|NAME_MATCH|SAME_LABEL_SET|ESTIMATED_WITH";
    const resolved =
      "RESOLVED_TO|BATCH_NUTRIENT|RECONSTRUCTED_FII|CONTRIBUTES|REVIEWED_NAME|SUBCLASS_OF|EXTERNAL_ID|COMPARED_WITH|SURVEY_CODE|NDB_REFERENCE|CULINARY_FAMILY";
    const query = (types) => `MATCH (a:Food) WHERE a.id = ${id}
MATCH (a)-[r]-(b) WHERE label(r) IN ['${types.split("|").join("','")}']
WITH a,r,b,CASE WHEN label(r) IN ['POSSIBLE_ALIAS','CHECK_SERVING_BASIS','INTERPRETED_AS','LEARNED_MASS','HAS_GTIN','RESOLVED_TO','RECONSTRUCTED_FII','PUBLISHED_FII','COMPARED_WITH','VARIANT_SWAP','PUBLISHED_BY'] THEN 0 ELSE 1 END AS priority
RETURN a,r,b ORDER BY priority LIMIT 28`;
    if (mode === "raw") return query(raw) + ";";
    if (mode === "inferred") return query(inferred) + ";";
    if (mode === "resolved") return query(resolved) + ";";
    return [raw, inferred, resolved].map(query).join("\nUNION ALL\n") + ";";
  }
  const branch = (raw) => `MATCH (a:Food) WHERE a.id = ${id}
OPTIONAL MATCH (a)-[r]-(b:Food) WHERE ${raw ? "" : "NOT "}label(r) IN ['CONTAINS','CITES']
RETURN a,r,b LIMIT 24`;
  if (mode === "raw") return branch(true) + ";";
  if (mode === "inferred") return branch(false) + ";";
  return branch(true) + "\nUNION ALL\n" + branch(false) + ";";
}
