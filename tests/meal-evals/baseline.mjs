// Use the actual Studio tool with a fixed keyword per task. No model or network.
import {readFile} from "node:fs/promises";
import {journalTools} from "../../studio/patient-studio/gemini-tools.mjs";

const read = async name => JSON.parse(await readFile(new URL(name, import.meta.url)));
const db = {profile: "mira", entries: await read("journal.json")};
const context = {};
const tools = journalTools({db, thread: {p: db.profile}, journal: {context: () => context},
  signal: new AbortController().signal});
const runs = [];
for (const {id, query, pool} of await read("retrieval.json")) {
  if (pool !== "journal") continue;
  const result = await tools.execute({name: "search_journal", args: {query}});
  if (result.error) throw Error(result.error);
  runs.push({id, ranked: result.entries.map(e => e.id)});
}
console.log(JSON.stringify(runs, null, 2));
