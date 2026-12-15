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
  const branch = (raw) => `MATCH (a:Food) WHERE a.id = ${id}
OPTIONAL MATCH (a)-[r]-(b:Food) WHERE ${raw ? "" : "NOT "}label(r) IN ['CONTAINS','CITES']
RETURN a,r,b LIMIT 24`;
  if (mode === "raw") return branch(true) + ";";
  if (mode === "inferred") return branch(false) + ";";
  return branch(true) + "\nUNION ALL\n" + branch(false) + ";";
}
