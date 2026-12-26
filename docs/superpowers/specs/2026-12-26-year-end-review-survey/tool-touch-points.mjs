// #856 段 0: 道具を足したコミットが、既存のファイルを何本直したかを分類して数える（検査ではない。CI にはつながない）
// 使い方: node tool-touch-points.mjs <ルート> <道具>=<コミット> [<道具>=<コミット> …]
// 道具自身の置き場（apps/<道具>-web・packages/<道具>-core）と、新しく足したファイルは数えない。
import { execFileSync } from "node:child_process";

const [root, ...specs] = process.argv.slice(2);
if (root === undefined || specs.length === 0 || specs.some((s) => !/^[a-z-]+=[0-9a-f]+$/.test(s))) {
  console.error("使い方: node tool-touch-points.mjs <ルート> <道具>=<コミット> …");
  process.exit(2);
}

/** 上から順に当て、最初に当たった分類に入れる */
const KINDS = [
  ["変異パッチの貼り直し", (f) => f.startsWith("scripts/mutations/")],
  ["変異の宣言", (f) => f.includes("mutation-declarations")],
  ["文書", (f) => f.endsWith(".md")],
  ["テスト", (f) => f.startsWith("e2e/") || /\.(test|spec)\.|\/tests?\//.test(f)],
  ["監査・scripts", (f) => f.startsWith("scripts/")],
  ["製品コード", (f) => /^(apps|packages)\/[^/]+\/src\//.test(f)],
  ["設定・配備", () => true],
];

for (const spec of specs) {
  const [tool, sha] = spec.split("=");
  const out = execFileSync("git", ["-C", root, "show", "--format=", "--name-status", "--no-renames", sha], { encoding: "utf8", maxBuffer: 1 << 26 });
  const rows = out.trim().split("\n").map((l) => l.split("\t"));
  const own = [`apps/${tool}-web/`, `packages/${tool}-core/`];
  const touched = rows.filter(([status, f]) => status !== "A" && !own.some((p) => f.startsWith(p))).map(([, f]) => f);
  const groups = new Map(KINDS.map(([name]) => [name, []]));
  for (const f of touched) groups.get(KINDS.find(([, match]) => match(f))[0]).push(f);
  console.log(`\n# ${tool}（${sha}）: 既存のファイル ${touched.length} 本`);
  for (const [name, files] of groups) {
    console.log(`${name}: ${files.length}`);
    for (const f of files) console.log(`  ${f}`);
  }
}
