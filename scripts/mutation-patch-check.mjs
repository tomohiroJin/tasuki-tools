#!/usr/bin/env node
/**
 * 変異のパッチ（`scripts/mutations/*.patch`）が、いまのコードへ当たるかを確かめる（#830）。読むだけで、作業ツリーを書き換えない。
 *
 * 当たらないパッチは、変異検査のその変異を流したとき（CI の `mutation` のシャードなど）に `git apply` の失敗で検査ごと止まり、
 * 結果の表に「未検出」としては出ない。製品コードの周りの行を触っただけで起きるので、**push の前に流す**
 * （手順は `docs/guides/procedures/mutations.md` の「作り直す」）。
 *
 * 使い方:
 *   node <作業ツリー>/scripts/mutation-patch-check.mjs
 *
 * 引数は取らない。リポジトリの根は、`mutation-check.mjs` と同じく**このファイルの置き場から**決める（`lib/mutation-paths.mjs`）。
 * 別の作業ツリーを確かめるときは、その作業ツリーのこのファイルを指して流す。
 * 対象は宣言の表でなく置き場の全パッチ（宣言とパッチの 1 対 1 は、変異検査の流す前の確かめ `assertMutationPatchesBijective` が見る）。
 * 確かめ方は `lib/mutation-patch-apply.mjs`（`mutation-check.test.mjs` の「宣言した変異が当たること」と共有）。
 *
 * 終了コード: 全部当たれば 0。当たらないパッチがある・パッチが 0 件（空振り）なら 1。引数を渡したら、確かめずに使い方を出して 2。
 */
import fs from "node:fs";
import path from "node:path";
import { isDirectRun } from "./lib/direct-run.mjs";
import { MUTATIONS_DIR, REPO_ROOT } from "./lib/mutation-paths.mjs";
import { findUnappliablePatches } from "./lib/mutation-patch-apply.mjs";
import { hasZeroScanTargets } from "./lib/scan-targets.mjs";

const TAG = "[mutation-patch-check]";

const USAGE =
  "使い方: node <作業ツリー>/scripts/mutation-patch-check.mjs（引数は取らない。全パッチを確かめる）\n" +
  "  根はこのスクリプトの置き場で決まります。別の作業ツリーを確かめるときは、パスを渡さず、その作業ツリーのスクリプトを流してください。";

async function run() {
  // 引数を黙って捨てると、別の作業ツリーのパスや --changed を渡した人に、置き場の結果を緑として見せる（#830 のレビュー）
  if (process.argv.length > 2) {
    console.error(`${TAG} 引数は取りません: ${process.argv.slice(2).join(" ")}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  const names = fs
    .readdirSync(MUTATIONS_DIR)
    .filter((f) => f.endsWith(".patch"))
    .sort();
  const where = path.relative(REPO_ROOT, MUTATIONS_DIR);
  console.log(`${TAG} 走査対象: ${names.length} 件（${where}/*.patch）`);
  if (hasZeroScanTargets(names.length)) {
    console.error(`${TAG} パッチが 0 件です（検査が空振りします）`);
    process.exitCode = 1;
    return;
  }
  const started = Date.now();
  const failures = await findUnappliablePatches(
    names.map((n) => path.join(MUTATIONS_DIR, n)),
    { cwd: REPO_ROOT },
  );
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (failures.length > 0) {
    console.error(`${TAG} 当たらないパッチが ${failures.length} 件あります（${seconds} 秒）:`);
    for (const f of failures) console.error(`  ${path.basename(f.patch)}`);
    console.error("\ngit の言い分:");
    for (const f of failures) console.error(`--- ${path.basename(f.patch)}\n${f.message}`);
    console.error(`\n作り直し方は docs/guides/procedures/mutations.md の「作り直す」（変異そのものは変えない）。`);
    process.exitCode = 1;
    return;
  }
  console.log(`${TAG} ${names.length} 件すべて当たります（${seconds} 秒）`);
}

function main() {
  // 非同期の本体の失敗は終了コードにして、未処理の棄却で落とさない
  run().catch((error) => {
    console.error(`${TAG} ${error.message}`);
    process.exitCode = 1;
  });
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
