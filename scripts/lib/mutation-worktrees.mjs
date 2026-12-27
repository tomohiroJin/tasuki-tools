/**
 * 作業ツリーを分けて並列に流す（`--jobs`）ときの I/O: 作業ツリーを作る・依存を入れる・子を起こす・後片づけ。
 * `scripts/mutation-check.mjs` から出した（#723）。判定の部分（分け方・引数・要約）は `mutation-parallel.mjs`。
 */
import { execFileSync, spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import {
  planWorkers,
  workerArgs,
  worktreeDirFor,
  staleWorktreeDirs,
  worktreeLockReason,
  formatWorkerSummary,
  testWorkersPerJob,
  createLinePrefixer,
  installArgs,
  storeDirFor,
} from "./mutation-parallel.mjs";
import { REPO_ROOT } from "./mutation-paths.mjs";
import { weightOfGroup, isHeavyGroup } from "./mutation-runner.mjs";
import { successMessage } from "./mutation-select.mjs";

/** 並列（`--jobs`）で起こした子。親が止められたら子も止める（子はそれぞれ自分の作業ツリーで復元する）。止めるのは入口のシグナルのハンドラ。 */
export const childProcesses = new Set();

/**
 * 子を起こし、標準出力と標準エラーを届いた順に 1 つにまとめて返す。
 * `prefix` を渡すと、行ごとにその接頭辞を付けて**その場で**流す（`--jobs` の子。固まった子に気づけるように）。
 */
function runChild(cmd, args, cwd, prefix = null) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    childProcesses.add(child);
    // eslint-disable-next-line no-console
    const lines = createLinePrefixer(prefix ?? "", prefix === null ? () => {} : (line) => console.log(line));
    child.stdout.on("data", (chunk) => lines.push(chunk));
    child.stderr.on("data", (chunk) => lines.push(chunk));
    child.on("error", (err) => {
      childProcesses.delete(child);
      lines.flush();
      resolve({ exitCode: null, output: `${lines.text()}\n起動できませんでした: ${err.message}` });
    });
    child.on("close", (code) => {
      childProcesses.delete(child);
      lines.flush();
      resolve({ exitCode: code, output: lines.text() });
    });
  });
}

/** 変異検査の作業ツリーを消す。消せなくても終了は妨げない（次の実行が残骸として拾う）。 */
function removeWorktrees(dirs) {
  for (const dir of dirs) {
    try {
      execFileSync("git", ["worktree", "remove", "--force", "--force", dir], { cwd: REPO_ROOT, stdio: "ignore" });
    } catch {
      // 作る前に止まった・既に消えた。下の prune が帳簿を片づける
    }
  }
  try {
    execFileSync("git", ["worktree", "prune"], { cwd: REPO_ROOT, stdio: "ignore" });
  } catch {
    // 帳簿の片づけに失敗しても終了は妨げない
  }
}

/** 持ち主の親がもう居ない、変異検査の作業ツリーを消す（SIGKILL で殺された実行の残骸）。 */
function removeStaleWorktrees() {
  const porcelain = execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: REPO_ROOT, encoding: "utf8" });
  const stale = staleWorktreeDirs(porcelain, os.hostname());
  if (stale.length === 0) return;
  console.error(`[mutation-check] 前回の並列の実行が残した作業ツリーを消します:\n${stale.map((d) => `  - ${d}`).join("\n")}`);
  removeWorktrees(stale);
}

/**
 * 作業ツリーを分けて並列に流す（`--jobs m`。設計正本 §4.4）。
 *
 * 親は HEAD の写しの作業ツリーを作り、依存を入れ、それぞれで普段の 1 回の実行（`--id …`）を子として起こす。
 * **ロック・復元・マーカー・未コミット変更の検査は、子が自分の作業ツリーで今までどおり行う**（作り直さない）。
 * 本体の作業ツリーには変異を当てない。
 *
 * **この関数自体は単体テストの対象に入っていない**（作業ツリー・子プロセス・後片づけの I/O の塊）。
 * 判定の部分は `scripts/lib/mutation-parallel.mjs` に分けて自己テストで見る。ここは CI の実行そのものが確かめる。
 *
 * @param {object} io - 入口が持つもの（#723 で入口から出したときに引数にした）
 * @param {string} io.entryPath - 入口のスクリプトの絶対パス。各作業ツリーの中の同じ相対パスを子として起こす
 * @param {{ isBegun: () => boolean }} io.shutdown - 入口の、終わり始めた印（シグナルで止められたら要約を出さない）
 * @returns {Promise<number>} 終了コード
 */
export async function runInWorktrees(selected, jobs, full, selector, selection, header, { entryPath, shutdown }) {
  const plan = planWorkers(selected, jobs, weightOfGroup, isHeavyGroup);
  removeStaleWorktrees();
  // **作業ツリーを作る前に**ストアを引く（#535）。失敗したら、作った後に残骸を作らず、何をすべきかが分かる文言で止める
  let storeDir;
  try {
    storeDir = storeDirFor(execFileSync, REPO_ROOT);
  } catch (e) {
    console.error(`[mutation-check] ${e instanceof Error ? e.message : e}`);
    return 1;
  }
  const dirs = plan.map((_, i) => worktreeDirFor(os.tmpdir(), process.pid, i + 1));
  // **作る前に片づけを仕掛ける。** 作っている途中で止まっても残さない
  process.on("exit", () => removeWorktrees(dirs));

  const perChild = testWorkersPerJob(os.availableParallelism(), plan.length);
  console.log(
    `[mutation-check] 並列: 作業ツリー ${plan.length} 個（--jobs ${jobs}）・テストランナーの並列は子 1 つあたり ${perChild}。` +
      "各ワーカーの出力は行の頭に [w番号] を付けて、その場で流します\n",
  );
  const startedAt = Date.now();

  // **ロックつきで作る。** 他の環境の `git worktree prune` に、流している最中の登録を消されないため
  // （理由は scripts/lib/mutation-parallel.mjs の worktreeLockReason）
  const lockReason = worktreeLockReason(process.pid, os.hostname());
  for (const dir of dirs) {
    execFileSync("git", ["worktree", "add", "--detach", "--quiet", "--lock", "--reason", lockReason, dir, "HEAD"], {
      cwd: REPO_ROOT,
      stdio: "inherit",
    });
  }
  // 依存の実体は本体の pnpm のストアから引く（ネットワークに出ない）。本体で pnpm install を済ませてあることが前提。
  // **ストアは名指しで渡す**（#535）: 一時ディレクトリがストアと別のファイルシステムでも、pnpm が写しに倒れて入れられる
  const installs = await Promise.all(dirs.map((dir) => runChild("pnpm", installArgs(storeDir), dir)));
  const failedInstall = installs.findIndex((r) => r.exitCode !== 0);
  if (failedInstall !== -1) {
    console.error(
      `[mutation-check] 作業ツリー ${dirs[failedInstall]} に依存を入れられませんでした（pnpm install --offline --store-dir ${storeDir}）。\n` +
        "本体で pnpm install を済ませてから再実行してください（--jobs を付けなければ、作業ツリーを作らずに直列で流せます）。\n\n--- 出力（末尾） ---\n" +
        installs[failedInstall].output.split("\n").slice(-40).join("\n"),
    );
    return 1;
  }
  console.log(`[mutation-check] 作業ツリーの準備: ${((Date.now() - startedAt) / 1000).toFixed(0)} 秒`);

  const self = path.relative(REPO_ROOT, entryPath);
  const results = await Promise.all(
    plan.map(async (mutations, i) => {
      const t = Date.now();
      const r = await runChild(
        process.execPath,
        [path.join(dirs[i], self), ...workerArgs(mutations, full, perChild)],
        dirs[i],
        `[w${i + 1}] `,
      );
      if (!shutdown.isBegun()) {
        console.log(`[mutation-check] ワーカー ${i + 1}/${plan.length} が終わりました（${mutations.length} 件・exit ${r.exitCode}）`);
      }
      return { index: i + 1, count: mutations.length, exitCode: r.exitCode, ms: Date.now() - t, output: r.output };
    }),
  );

  // シグナルで止められた（子はこちらが止めた）なら、「ワーカーが失敗しました」の要約を出さない。終わりはシグナルのハンドラが進める
  if (shutdown.isBegun()) return 130;

  const { lines, failed } = formatWorkerSummary(results);
  console.log(`\n=== 変異検査 並列の結果（${header}）===`);
  for (const line of lines) console.log(line);
  console.log(`\n[mutation-check] 所要時間: ${((Date.now() - startedAt) / 1000).toFixed(0)} 秒（作業ツリー ${plan.length} 個・変異 ${selected.length} 件）`);

  if (failed.length > 0) {
    // 出力は流れの中で混ざっているので、落ちたワーカーの末尾だけをまとめてもう一度出す
    for (const index of failed) {
      console.error(`\n--- ワーカー ${index} の出力（末尾。全体は上の [w${index}] の行） ---`);
      console.error(results[index - 1].output.trimEnd().split("\n").slice(-60).join("\n"));
    }
    console.error(
      `\n[mutation-check] ワーカー ${failed.join(", ")} が失敗しました` +
        "（検出されなかった変異・対照実行の失敗・作業ツリーの準備の失敗のどれか）。",
    );
    return 1;
  }
  console.log(`\n[mutation-check] ${successMessage(selector, selection.fallbackToAll, selected.length)}`);
  return 0;
}
