/**
 * 変異を流す前の確かめ: 開発環境の版・検出を期待するテストの実在・宣言とパッチの 1 対 1。`scripts/mutation-check.mjs` から出した（#723）。
 * どれも、合わなければ理由を出して false を返す（入口が `exitCode` を立てて戻る）。作業ツリーの汚れの検査は `mutation-git.mjs`。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { MUTATIONS } from "./mutation-declarations.mjs";
import { MUTATIONS_DIR, SCRIPT_DIR, WORKSPACE_ROOT } from "./mutation-paths.mjs";
import { diffTargets, hasTargetDrift, formatTargetDiff, hasZeroScanTargets } from "./scan-targets.mjs";

/**
 * 開発環境の版を宣言と比べる（#487）。判定の正本は `scripts/check-toolchain.mjs`。
 * 取り込まずに子プロセスで起動するのは、`pnpm test`・E2E のハーネスと同じ入口を通すため。
 * @returns {boolean} 合えば true。合わなければ理由を出して false（呼び出し側が `exitCode` を立てて戻る）
 */
export function assertToolchain() {
  const r = spawnSync(process.execPath, [path.join(SCRIPT_DIR, "check-toolchain.mjs"), "mutation"], {
    stdio: "inherit",
  });
  if (r.status !== 0) {
    console.error("[mutation-check] 開発環境の版が宣言と合わないため、変異を流しません（上の出力）");
    return false;
  }
  return true;
}

/**
 * 変異が検出を期待するテストファイルが実在するか確かめる。
 *
 * vitest は指定したテストファイルが 1 つも見つからないとき「No test files found」で
 * exit 1 を返す。runTests は status !== 0 を「検出」とみなすので、**テストが消えると
 * 変異検査は全件「検出」と報告して緑になる**。検査が守るはずの「検査が静かに効かなく
 * なる」を、検査自身が起こしていた（#70 の破壊検証で発覚）。
 * @returns {boolean} そろっていれば true。ずれていれば一覧を出して false（呼び出し側が `exitCode` を立てて戻る）
 */
export function assertMutationTestsExist() {
  const missing = [];
  for (const mutation of MUTATIONS) {
    for (const rel of mutation.tests) {
      const abs = path.join(WORKSPACE_ROOT, mutation.pkg, rel);
      if (!fs.existsSync(abs)) missing.push(`変異 #${mutation.id}: ${mutation.pkg}/${rel}`);
    }
  }
  if (missing.length === 0) return true;
  console.error("検出を期待するテストファイルが見つかりません:");
  for (const m of missing) console.error(`  ${m}`);
  console.error("\n対応表（MUTATIONS）と実ファイルがずれています。どちらかを直してください。");
  return false;
}

/**
 * 対応表と patch ファイルが全単射であることを確かめる（#135 経路①）。
 *
 * **限界**: 対応表の項目と patch ファイルを**両方**消せば全単射は保たれ、
 * この検査は通る。件数の下限を直書きする対策は採らない — 下限を下げるのが
 * 赤を消す最短経路になり、対応表から項目を消すのと同じ穴になるため
 * （ADR-0014 決定 8）。patch の削除が diff に現れることをレビューの拠り所とする。
 *
 * 下の 0 件ガードは「下限の直書き」の例外（ADR-0014 決定 8 の但し書き）。
 * 0 件（空振り）は「何も検証していない」状態そのものであり、維持コストが
 * 要る閾値ではないため、下限を直書きしない MUST NOT の対象に含めない。
 * @returns {boolean} 全単射なら true。ずれていれば理由を出して false（呼び出し側が `exitCode` を立てて戻る）
 */
export function assertMutationPatchesBijective() {
  // 0 件（空振り）の判定は共有モジュールへ寄せる（ADR-0014 決定 8。集約は #135 設計正本 D10）。
  if (hasZeroScanTargets(MUTATIONS.length)) {
    console.error("[mutation-check] 変異が 0 件です（検査が空振りします）");
    return false;
  }
  const declared = MUTATIONS.map((m) => m.patch);
  const actual = fs.readdirSync(MUTATIONS_DIR).filter((f) => f.endsWith(".patch"));
  const diff = diffTargets(declared, actual);
  if (hasTargetDrift(diff)) {
    console.error(formatTargetDiff("mutation-check", diff, `変異 ${declared.length} 件`));
    return false;
  }
  return true;
}
