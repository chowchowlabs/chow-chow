import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createRequire } from "node:module";
const base = fileURLToPath(new URL(".", import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require(process.env.ESBUILD_MODULE || "esbuild");
const hosted = process.env.CHOW_CHOW_HOSTED === "1";
const bundle = await esbuild.build({
  define: { CHOW_CHOW_HOSTED: JSON.stringify(hosted) },
  entryPoints: [resolve(base, "app.mjs")],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  legalComments: "none",
  loader: { ".jpg": "dataurl", ".svg": "dataurl" },
  target: "es2020",
});
const typefaces = [
  ["Atkinson Hyperlegible Next", "atkinson-hyperlegible-next.woff2", "atkinson-license.txt", "400 700"],
  ["Barlow Semi Condensed", "barlow-semi-condensed-semibold.woff2", "barlow-license.txt", "600"],
];
const faces = await Promise.all(typefaces.map(async ([family, asset, license, weight]) => {
  const [bytes, notice] = await Promise.all([
    readFile(resolve(base, "assets", asset)),
    readFile(resolve(base, "assets", license), "utf8"),
  ]);
  return `/* ${notice} */\n@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;font-display:swap;src:url(data:font/woff2;base64,${bytes.toString("base64")}) format("woff2")}`;
}));
const theme = [...faces, await readFile(resolve(base, "../../website/assets/theme-tokens.css"), "utf8"),
  await readFile(resolve(base, "theme.css"), "utf8")].join("\n");
const css = (await Promise.all(["style.css", "library/library.css", "library/discovery.css", "components.css"].map(file => readFile(resolve(base,file), "utf8")))).join("\n");
const mark = await readFile(resolve(base, "../../website/assets/chow-chow-mark.svg"));
const template = (await readFile(resolve(base, "index.template.html"), "utf8"))
  .replace("CHOW_CHOW_ICON", hosted ? "chow-chow-mark.svg" : "data:image/svg+xml;base64," + mark.toString("base64"));
const appearance = await readFile(resolve(base, "appearance.js"), "utf8");
const output = hosted
  ? template
      .replace(
        "<style>/* FONTS */ /* STYLES */</style>",
        '<link rel="stylesheet" href="appearance.css"><link rel="stylesheet" href="style.css">',
      )
      .replace(
        "<script>/* APP */</script>",
        '<script src="app.js" defer></script>',
      )
  : template
      .replace('<script src="appearance.js"></script>', () => '<script>' + appearance + '</script>')
      .replace("/* FONTS */", () => theme)
      .replace("/* STYLES */", () => css)
      .replace("/* APP */", () =>
        bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"),
      );

const destination = resolve(base, "../web/patient/studio");
await mkdir(destination, { recursive: true });
await writeFile(resolve(destination, "index.html"), output);
if (hosted) {
  await writeFile(resolve(destination, "chow-chow-mark.svg"), mark);
  await writeFile(resolve(destination, "appearance.js"), appearance);
  await writeFile(resolve(destination, "app.js"), bundle.outputFiles[0].text);
  await writeFile(resolve(destination, "appearance.css"), theme);
  await writeFile(resolve(destination, "style.css"), css);
}

// Serve the browser worker and single-thread runtime from the authenticated app origin.
const runtime = resolve(base, "node_modules/@fugood/node-whisper-wasm");
const whisperDir = resolve(destination, "whisper");
await mkdir(resolve(whisperDir, "wasm"), { recursive: true });
await copyFile(resolve(base, "assets/whisper-licenses.txt"), resolve(whisperDir, "licenses.txt"));
for (const file of ["index.js", "worker.js", "wasm/whisper-node.js", "wasm/whisper-node.wasm"]) {
  await copyFile(resolve(runtime, file), resolve(whisperDir, file));
}
