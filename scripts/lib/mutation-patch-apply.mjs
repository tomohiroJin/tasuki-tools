/**
 * 変異のパッチが、いまのコードへ当たるか（`git apply --check`）を確かめる（#830）。
 *
 * 使い手は 2 つ。push の前に手で流す入口 `scripts/mutation-patch-check.mjs` と、自己テスト
 * `scripts/mutation-check.test.mjs` の「宣言した変異が当たること」（`pnpm check:fast` と CI の scripts の自己テストで流れる）。
 * 確かめ方をここ 1 か所に置き、2 つが同じ判定を使う。
 *
 * **作業ツリーを書き換えない。** `--check` だけを使うので、未コミットの変更があっても・変異検査と並走しても安全である。
 *
 * パッチは 1 件ずつ別の `git apply --check` にかける。1 回の `git apply` に複数を渡すと、同じファイルに当たるパッチが
 * 前のパッチを当てた後の中身に対して確かめられ、互いに当たらないと出る。1 件ずつ直列だと全件で約 163 秒かかったので
 * （#830 の実測。当時 3411 件・32 コア）、子プロセスを並列に起こす（同じ環境で並列 32 で約 14 秒・並列 4 で約 29 秒）。
 */
import { execFile } from "node:child_process";
import os from "node:os";

/**
 * 1 件のパッチに `git apply --check` をかける既定の確かめ。
 * @param {string} patchPath パッチの絶対パス
 * @param {string} cwd パッチのパス（`a/…`・`b/…`）の起点になるリポジトリのルート
 * @returns {Promise<{ ok: boolean, message: string }>} 当たらなければ ok が false で、message は git の標準エラー
 */
export function gitApplyCheck(patchPath, cwd) {
  return new Promise((resolve) => {
    execFile("git", ["apply", "--check", patchPath], { cwd, encoding: "utf8" }, (error, _stdout, stderr) => {
      if (error === null) resolve({ ok: true, message: "" });
      else resolve({ ok: false, message: String(stderr || error.message).trim() });
    });
  });
}

/**
 * 当たらないパッチを返す。
 * @param {string[]} patchPaths 確かめるパッチ
 * @param {{ cwd: string, jobs?: number, check?: (patchPath: string, cwd: string) => Promise<{ ok: boolean, message: string }> }} options
 *   `jobs` は同時に走らせる確かめの数（既定はコアの数）。`check` はテストが偽物を渡す
 * @returns {Promise<{ patch: string, message: string }[]>} 当たらないものを、渡した順に（空なら全部当たる）
 */
export async function findUnappliablePatches(patchPaths, { cwd, jobs = os.availableParallelism(), check = gitApplyCheck }) {
  if (!Number.isInteger(jobs) || jobs < 1) throw new Error(`jobs は正の整数で渡します: ${jobs}`);
  const results = new Array(patchPaths.length);
  let next = 0;
  const worker = async () => {
    while (next < patchPaths.length) {
      const index = next++;
      results[index] = await check(patchPaths[index], cwd);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, patchPaths.length) }, worker));
  return patchPaths.flatMap((patch, i) => (results[i].ok ? [] : [{ patch, message: results[i].message }]));
}
