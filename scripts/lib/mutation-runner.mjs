/**
 * 変異検査のテストランナー: 対象のディレクトリからランナーを判定し、コマンドを組み、流す。`scripts/mutation-check.mjs` から出した（#723）。
 * 対照の使い回しの鍵（`controlKeyOf`）と、分け方に渡す組の重さ（`weightOfGroup`・`isHeavyGroup`）も、ランナーの判定から導くのでここに置く。
 * ランナーを決め打ちしない理由は入口の冒頭のコメント（「テストランナー」「対照実行」）。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WORKSPACE_ROOT } from "./mutation-paths.mjs";
import { measuredCostOf, RUNNER_COST_SECONDS } from "./mutation-weights.mjs";

/**
 * bun の実行体を解決する。PATH 上に無ければ既定の設置場所へフォールバックする
 * （CI では oven-sh/setup-bun@v2 が PATH へ足すが、ローカルの導入形態は環境によって
 * ばらつくため）。
 */
let bunBinCache = null;
function resolveBunBin() {
  if (bunBinCache !== null) return bunBinCache;
  const onPath = spawnSync("bun", ["--version"], { encoding: "utf8" });
  if (onPath.status === 0) {
    bunBinCache = "bun";
    return bunBinCache;
  }
  const fallback = path.join(os.homedir(), ".bun", "bin", "bun");
  if (fs.existsSync(fallback)) {
    bunBinCache = fallback;
    return bunBinCache;
  }
  throw new Error(
    "bun 実行体が見つかりません（PATH にも ~/.bun/bin/bun にも無い）。" +
      "apps/tasuki-sync の変異には bun test が必要です。",
  );
}

/**
 * 対象ディレクトリの package.json の scripts.test を見て、実際のテストランナーを判定する。
 * 決め打ちしないのは、ランナーが違うパッケージへ間違ったコマンドを投げると
 * 「テストを1件も実行せずに exit code が非 0 になる」形で誤検出するため
 * （入口 `scripts/mutation-check.mjs` 冒頭のコメント参照）。
 *
 * **package.json を持たないディレクトリは node（`node --test`）を既定にする**（#174）。
 * `scripts/` がそれで、検査本体とその自己テストが同居しているのに package.json が無いため、
 * 以前はここが例外で落ちて変異対象にできなかった。既定を node にするのは、
 * 「設定を持たないディレクトリで、設定なしに動く唯一のランナー」だからである。
 * **`pkgDir` の名前を見て `scripts` なら node、という特別扱いはしない** — 対象が
 * 増えるたびに腐る（列挙ではなく機構で指す）。
 *
 * この既定が誤った対象へ当たっても、誤検出には育たない。宣言の `pkg` が実在しない
 * ディレクトリなら {@link assertMutationTestsExist} が先に落とし、ランナーが違えば
 * 変異を当てる前の対照実行が落ちる。既定は「静かに間違える」経路を新しく作らない。
 *
 * **「無い」と「読めない」は混ぜない。** package.json が実在するのに壊れている・
 * 未知のランナーを指しているときは、既定へ倒さず例外にする。倒すと、設定を
 * 黙って無視して別のランナーで走らせることになる。
 */
export function detectRunner(pkgDir) {
  const pkgJsonPath = path.join(pkgDir, "package.json");
  if (!fs.existsSync(pkgJsonPath)) return "node";
  let testScript;
  try {
    testScript = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")).scripts?.test ?? "";
  } catch (e) {
    throw new Error(`package.json の読み込みに失敗しました（${pkgJsonPath}）: ${e.message}`, { cause: e });
  }
  if (testScript.includes("bun test")) return "bun";
  if (/^node --test\b/.test(testScript)) return "node";
  if (testScript.includes("vitest")) return "vitest";
  throw new Error(
    `未知のテストランナーです。scripts.test の内容から判定できません: "${testScript}"（${pkgJsonPath}）`,
  );
}

/**
 * 対象のパッケージ自身の vitest の入口のパス。`npx` を挟まないのは、起動のたびに解決で 0.4 秒ほどかかるため（#856）。
 * 無ければ例外にする。上の階層や別の版へ倒すと、パッケージのテストと違う版で判定することになる。
 */
function resolveVitestEntry(pkg) {
  const dir = path.join(WORKSPACE_ROOT, pkg, "node_modules", "vitest");
  const pkgJsonPath = path.join(dir, "package.json");
  if (!fs.existsSync(pkgJsonPath)) {
    throw new Error(`vitest が見つかりません（${pkg}/node_modules/vitest）。pnpm install を流してください。`);
  }
  return path.join(dir, JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")).bin.vitest);
}

/**
 * ランナーごとに、実行コマンドと引数を組み立てる。
 *
 * `testWorkers` はテストランナーの並列の上限（`--jobs` の子が受け取る。`scripts/lib/mutation-parallel.mjs` の
 * testWorkersPerJob）。null なら今までのコマンドのまま。bun test は 1 つのプロセスの中でファイルを順に流すので足さない。
 *
 * `stopAtFirstFailure` は、最初の失敗で止めるか（#856）。1 本落ちれば「検出」と決まるので、検出の実行にだけ渡す。
 * `--full` では無視する。効くのは vitest だけ: `node --test` には同じ指定が無く、`bun test --bail` は落ちた後に `afterAll` を
 * 流さずに終わるので、テストが起こしたサーバーの子プロセスが残る。
 */
export function buildCommand(runner, mutation, full, testWorkers = null, stopAtFirstFailure = false) {
  switch (runner) {
    case "vitest": {
      const bail = stopAtFirstFailure && !full ? ["--bail=1"] : [];
      const limit = testWorkers === null ? [] : [`--maxWorkers=${testWorkers}`];
      return { cmd: process.execPath, args: [resolveVitestEntry(mutation.pkg), "run", ...limit, ...bail, ...(full ? [] : mutation.tests)] };
    }
    case "bun":
      return { cmd: resolveBunBin(), args: full ? ["test"] : ["test", ...mutation.tests] };
    case "node": {
      const nodeLimit = testWorkers === null ? [] : [`--test-concurrency=${testWorkers}`];
      if (full) {
        // package.json があれば scripts.test（例: "node --test tests/*.test.mjs"）を
        // そのまま使う。パッケージが自分で決めた「全体実行」がそれだからである。
        const pkgJsonPath = path.join(WORKSPACE_ROOT, mutation.pkg, "package.json");
        if (fs.existsSync(pkgJsonPath)) {
          const testScript = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")).scripts.test;
          const [cmd, ...args] = testScript.split(/\s+/);
          if (cmd === "node" && args[0] === "--test") return { cmd, args: ["--test", ...nodeLimit, ...args.slice(1)] };
          return { cmd, args };
        }
        // package.json が無い対象（scripts/ 等）は、ファイルを 1 つも指定せずに
        // `node --test` を対象ディレクトリで走らせ、**探索は node 自身に任せる**。
        // ここへテストファイルの列挙やグロブを書くと、CI が使っている導出
        // （`node scripts/list-scan-targets.mjs script-tests`）と二重管理になり、
        // 片側だけ直したときに黙ってずれる（#135・ADR-0014）。
        return { cmd: "node", args: ["--test", ...nodeLimit] };
      }
      return { cmd: "node", args: ["--test", ...nodeLimit, ...mutation.tests] };
    }
    default:
      throw new Error(`未対応のランナーです: ${runner}`);
  }
}

/**
 * 対象パッケージのテストを、パッケージの実際のランナー（bun test / node --test / vitest）で
 * 実行する。
 * full=false: 対応表のテストファイルのみ（既定）。
 * full=true : パッケージ全体（--full）。
 * stopAtFirstFailure: 最初の失敗で止める（変異を当てた後の実行だけ。{@link buildCommand}）。
 * spawn: 子プロセスの起動（自己テストが偽物を渡す）。
 * @returns {{passed: boolean, exitCode: number|null, output: string, command: string}}
 *          passed は「テストが 1 件も落ちずに完走した」= exit code 0。
 *          「検出」かどうかの解釈は呼び出し側（対照実行か変異後の実行か）で決める。
 */
export function runTests(mutation, full, testWorkers = null, stopAtFirstFailure = false, spawn = spawnSync) {
  const pkgDir = path.join(WORKSPACE_ROOT, mutation.pkg);
  const runner = detectRunner(pkgDir);
  const { cmd, args } = buildCommand(runner, mutation, full, testWorkers, stopAtFirstFailure);
  const result = spawn(cmd, args, {
    cwd: pkgDir,
    stdio: "pipe",
    encoding: "utf8",
  });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  return {
    passed: result.status === 0,
    exitCode: result.status,
    output,
    command: `${cmd} ${args.join(" ")}（cwd: ${mutation.pkg}, runner: ${runner}）`,
  };
}

/** 対照実行の使い回しの鍵。cwd（pkg）と、実際に流すコマンドと引数。 */
export function controlKeyOf(mutation, full, testWorkers = null) {
  const runner = detectRunner(path.join(WORKSPACE_ROOT, mutation.pkg));
  return JSON.stringify([mutation.pkg, buildCommand(runner, mutation, full, testWorkers)]);
}

/**
 * 対照の組の重さ。対照 1 回＋変異の件数ぶんの起動を足す。1 回の秒数は、重い組なら実測の表
 * （`scripts/lib/mutation-weights.mjs`。#546）、それ以外はランナーごとの目安。
 */
export function weightOfGroup(group) {
  const cost = measuredCostOf(group) ?? RUNNER_COST_SECONDS[detectRunner(path.join(WORKSPACE_ROOT, group.pkg))];
  return cost.control + cost.mutation * group.mutations.length;
}

/**
 * 分け方（partitionMutations）へ渡す「重い組」の印。実測の表の行に限る（#546）。
 * 見積もりだけが大きい組は、実測では軽いことがある（既定値は手元の測定で、環境が違う）ので、重い組として先には配らない。
 */
export function isHeavyGroup(group) {
  return measuredCostOf(group) !== null;
}
