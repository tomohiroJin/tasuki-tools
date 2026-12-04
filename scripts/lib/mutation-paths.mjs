import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * 変異検査（`scripts/mutation-check.mjs`）の置き場。入口と lib が同じ値を引けるよう、ここ 1 か所で決める（#723 で入口から出した）。
 *
 * このファイルは `scripts/lib/` の**直下**に置く。`SCRIPT_DIR` を自分の 1 つ上として導くので、下のディレクトリへ移すと置き場がずれる
 * （入口の複製を作るテストも、lib の直下を平たく写す）。
 */

/** `scripts/`（入口 `mutation-check.mjs` の置き場）。 */
export const SCRIPT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const WORKSPACE_ROOT = path.resolve(SCRIPT_DIR, ".."); // Tasuki/（ワークスペースのルート）
/** 変異のパッチ・適用中の印（`.applied`）・ロック（`.lock`）の置き場。 */
export const MUTATIONS_DIR = path.join(SCRIPT_DIR, "mutations");

/**
 * リポジトリのルート（`.git` を持つ場所）。単一ワークスペース化により
 * WORKSPACE_ROOT と一致するが、git 操作は常に rev-parse で解決した値を使う。
 * パッチの diff パスはリポジトリルート起点なので、git 操作の cwd はここに固定する。
 */
export const REPO_ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  cwd: WORKSPACE_ROOT,
  encoding: "utf8",
}).trim();
