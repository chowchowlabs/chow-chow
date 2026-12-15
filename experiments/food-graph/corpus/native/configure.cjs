// Small adjustments to the pinned Explorer source before its normal Vue build.
// Leave the native query editor, graph renderer, expansion and inspector in place.
const fs = require("node:fs");
function replace(file, before, after) {
  const source = fs.readFileSync(file, "utf8");
  if (!source.match(before)) throw Error("Unexpected Explorer source in " + file);
  fs.writeFileSync(file, source.replace(before, () => after));
}

const shell = "src/components/ShellView/ShellMainView.vue";
replace(shell, /import ShellCell/, 'import { foodQuery } from "@/food-query.mjs";\nimport ShellCell');
replace(shell, /cypherQuery: `\/\/ Query to retrieve 5[^]*?`,/, "cypherQuery: foodQuery(new URLSearchParams(location.search)),");
replace(shell, /    this\.loadCellsFromHistory\(\);/, "    // Start each food link with one query cell.");
replace(shell, /      this\.loadDemoCell\(\);/, "");
// Wait until schema and settings are available before rendering the initial result.
replace("src/components/MainLayout.vue", /    this\.initSettings\(this\.schema, storedSettings\);/,
  `    this.initSettings(this.schema, storedSettings);
    this.$refs.shellView.loadDemoCell();`);
replace(shell, /        (?:gptQuestion: "",\s*}\);)/, `        gptQuestion: "",
        });
        cell.evaluateCell();`);
replace("src/store/SettingsStore.js", /const label = primaryKey.name;/,
  'const label = name === "Food" ? "name" : primaryKey.name;');
// The released runtime image omits its optional Babel lint parser.
replace("vue.config.js", /  devServer: {/, "  lintOnSave: false,\n  devServer: {");
