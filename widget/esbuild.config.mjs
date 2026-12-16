// widget.js（本体）と widget-shot.js（html2canvas、付箋を貼るときだけ読み込む）を作る
import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");
const common = {
  bundle: true,
  minify: !watch,
  format: "iife",
  target: "es2019",
  logLevel: "info",
  loader: { ".css": "text" },
};
const builds = [
  { ...common, entryPoints: ["src/index.ts"], outfile: "../server/public/widget.js" },
  { ...common, entryPoints: ["src/shot/entry.ts"], outfile: "../server/public/widget-shot.js" },
];

if (watch) {
  for (const b of builds) await (await esbuild.context(b)).watch();
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
}
