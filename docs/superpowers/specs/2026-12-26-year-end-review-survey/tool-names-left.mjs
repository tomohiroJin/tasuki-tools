// #856 段 4: 道具を足したコミットが直した既存のファイルのうち、道具の名前を字で書いたままのものが、2 つの版で何本ずつあるかを数える（検査ではない。CI にはつながない）
// 使い方: node tool-names-left.mjs <ルート> <前の SHA> <後の SHA> <道具>=<足したコミット> [<道具>=<コミット> …]
// tool-touch-points.mjs は「足した時に直した本数」なので、道具を足さない限り前後を比べられない。その代わりの物差し。
// 限り: 名前を書かずに数だけを直すファイル・名前は残るが足すときに開かなくてよいファイルを見分けない。
import { execFileSync } from "node:child_process";

const [root, before, after, ...specs] = process.argv.slice(2);
if (after === undefined || specs.length === 0 || specs.some((s) => !/^[a-z-]+=[0-9a-f]+$/.test(s))) {
  console.error("使い方: node tool-names-left.mjs <ルート> <前の SHA> <後の SHA> <道具>=<足したコミット> …");
  process.exit(2);
}
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });

/** 上から順に当て、最初に当たった分類に入れる（tool-touch-points.mjs と同じ分け方） */
const KINDS = [
  ["変異パッチ", (f) => f.startsWith("scripts/mutations/")],
  ["変異の宣言", (f) => f.includes("mutation-declarations")],
  ["文書", (f) => f.endsWith(".md")],
  ["テスト", (f) => f.startsWith("e2e/") || /\.(test|spec)\.|\/tests?\//.test(f)],
  ["監査・scripts", (f) => f.startsWith("scripts/")],
  ["製品コード", (f) => /^(apps|packages)\/[^/]+\/src\//.test(f)],
  ["設定・配備", () => true],
];

const mentions = (sha, tool) => {
  const name = `${tool}|${tool[0].toUpperCase()}${tool.slice(1)}`;
  return new Set(git("grep", "-lwE", name, sha).trim().split("\n").map((line) => line.slice(line.indexOf(":") + 1)));
};

for (const spec of specs) {
  const [tool, commit] = spec.split("=");
  const own = [`apps/${tool}-web/`, `packages/${tool}-core/`];
  const touched = git("show", "--format=", "--name-status", "--no-renames", commit).trim().split("\n").map((l) => l.split("\t"))
    .filter(([status, f]) => status !== "A" && !own.some((p) => f.startsWith(p))).map(([, f]) => f);
  const [b, a] = [mentions(before, tool), mentions(after, tool)];
  const count = (files) => `${files.filter((f) => b.has(f)).length} → ${files.filter((f) => a.has(f)).length}`;
  console.log(`${tool}: 直した ${touched.length} 本のうち、名前を書いたまま ${count(touched)}`);
  for (const [kind] of KINDS) {
    const files = touched.filter((f) => KINDS.find(([, match]) => match(f))[0] === kind);
    console.log(`  ${kind}（${files.length} 本）: ${count(files)}`);
  }
}
