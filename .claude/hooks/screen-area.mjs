// 担当の外の画面ファイルをAIが変えようとしたら止める。
// 担当はCLAUDE.local.md、ファイルの分け方はdocs/14_screen_areas.mdの表から読む。担当を書いていない人には何もしない。
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd;
const local = join(root, "CLAUDE.local.md");
const table = join(root, "docs/14_screen_areas.md");
const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!target || !existsSync(local) || !existsSync(table)) process.exit(0);

const mine = readFileSync(local, "utf8").match(/画面の担当は(.+?)です/)?.[1];
const path = relative(root, resolve(root, target)).replaceAll("\\", "/");
const shared = path === "web/tailwind.config.ts";
if (!mine || (!path.startsWith("web/src/") && !shared)) process.exit(0);

const file = path.replace("web/src/", "");
// 新しい画面の行を足すため、どの担当も触れる
if (file === "app/router.tsx") process.exit(0);

let owner = "共通";
let longest = 0;
for (const row of readFileSync(table, "utf8").split("\n")) {
  const area = row.match(/^\| ([ABC])\d/)?.[1];
  if (!area) continue;
  for (const [, owned] of row.matchAll(/`((?:pages|features|components)\/[^`]*)`/g)) {
    const hit = owned.endsWith("/") ? file.startsWith(owned) : file === owned;
    if (hit && owned.length > longest) {
      owner = area;
      longest = owned.length;
    }
  }
}
// 表にまだない新しい画面は止めない
const unlisted = owner === "共通" && file.startsWith("pages/");
if (unlisted || mine.includes(owner)) process.exit(0);

console.log(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `${path}は「${owner}」の担当です（この人の担当は${mine}）。別の方法で書き換えず、直さずに、どの担当のファイルかと、その担当に伝える文を頼んだ人に返してください。分け方はdocs/14_screen_areas.mdにあります。`,
    },
  }),
);
