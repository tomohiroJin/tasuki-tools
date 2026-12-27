import path from "node:path";
import { groupByControl, partitionMutations } from "./mutation-partition.mjs";
import { isProcessAlive, parsePid } from "./process-alive.mjs";

/**
 * 1 つのジョブの中で、変異を並列に流す（`--jobs m`。#481・設計正本
 * `docs/superpowers/specs/2026-10-31-ci-wait-design.md` §4.4）。
 *
 * 変異検査は 1 つの作業ツリーの上で「当てる → 流す → 戻す」を繰り返すので、同じ作業ツリーでは直列にしか流せない
 * （同時に流すと互いの復元が潰し合う。`scripts/mutation-check.mjs` のヘッダ）。並列にするには**作業ツリーを分ける**。
 *
 * **形**: 親は HEAD の写しの作業ツリー（`git worktree add --detach`）を m 個作り、それぞれで
 * 普段の 1 回の実行（`node scripts/mutation-check.mjs --id …`）を子として起こす。
 * **ロック・復元・マーカー・未コミット変更の検査は、子がそれぞれ自分の作業ツリーで今までどおり行う。**
 * 安全機構を並列のために作り直さない（並べるのは、それぞれが閉じた直列の実行である）。
 *
 * ここに置くのは判定の部分だけ（純粋関数）。作業ツリーを作る・子を起こす・後片づけは `mutation-worktrees.mjs` の側（#723 で入口から出した）。
 */

/** 作業ツリーの名前の接頭辞。残骸を見分けるのに使う（人が作った作業ツリーと取り違えない）。 */
export const WORKTREE_PREFIX = "tasuki-mutation-";

/**
 * 引数から `--jobs` を読む。指定が無ければ 1（今までどおり、この作業ツリーで直列に流す）。
 * 値の要る・要らないの判定と、知らない指定のエラーは `parseSelector` が持つ。ここは値だけを見る。
 */
export function parseJobs(args) {
  let jobs = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== "--jobs") continue;
    if (jobs !== null) throw new Error("--jobs は 1 回だけ書きます");
    const value = args[i + 1] ?? "";
    if (value !== "auto" && !/^[1-9]\d*$/.test(value)) throw new Error(`--jobs は正の整数か auto で書きます: ${value}`);
    jobs = value === "auto" ? value : Number(value);
    i++;
  }
  return jobs ?? 1;
}

/** `--jobs auto` の上限。手元の 32 コアで 611 件が、直列 1,597 秒・8 並列 309 秒だった（#856）。 */
export const AUTO_JOBS_MAX = 8;
/** `--jobs auto` が並列にする見込みの秒の下限。8 個の作業ツリーの準備に約 20 秒かかり、起動と確かめも増えるので、短い実行は直列の方が速い（#856）。 */
export const AUTO_JOBS_MIN_SECONDS = 120;

/**
 * 並列の数を決める。数を書いた指定はそのまま、`auto` は見込み・コア・作業ツリーの汚れから決める（#856）。
 *
 * @param {number | "auto"} requested {@link parseJobs} の結果
 * @param {{ seconds: number, cores: number, isClean: () => boolean }} info
 *   `seconds` は直列で流したときの見込み。`isClean` は宣言の表・パッチの置き場も含めて未コミットの変更が無いか
 * @returns {{ jobs: number, note: string | null }}
 */
export function decideJobs(requested, { seconds, cores, isClean }) {
  if (requested !== "auto") return { jobs: requested, note: null };
  if (seconds < AUTO_JOBS_MIN_SECONDS) return { jobs: 1, note: null };
  if (!isClean()) return { jobs: 1, note: "⚠ 未コミットの変更があるので、並列にしません（宣言の表・パッチ・入口だけなら直列で流れ、ほかのファイルもあれば流す前に止まります）" };
  return { jobs: Math.min(AUTO_JOBS_MAX, cores), note: null };
}

/**
 * 選んだ変異をワーカーへ割り当てる。CI のシャードと同じ分け方（`partitionMutations`）を使う。
 * **ワーカーの数は対照の組の数を超えない**（`--changed` で数件だけ選んだときに、空のワーカーを起こさない）。
 *
 * @returns {object[][]} ワーカーごとの変異（宣言の順）。選んだ変異が 0 件なら空の配列
 */
export function planWorkers(mutations, jobs, weightOf, isHeavy) {
  if (mutations.length === 0) return [];
  const workers = Math.min(jobs, groupByControl(mutations).length);
  return partitionMutations(mutations, workers, weightOf, isHeavy);
}

/**
 * ワーカーに渡す引数。ワーカーは普段の 1 回の実行そのものなので、割り当てを `--id` で渡す。
 * テストランナーの並列の上限（{@link testWorkersPerJob}）を `--test-workers` で渡す。
 */
export function workerArgs(mutations, full, testWorkers) {
  return [
    "--id",
    mutations.map((m) => m.id).join(","),
    "--test-workers",
    String(testWorkers),
    ...(full ? ["--full"] : []),
  ];
}

/**
 * 子 1 つあたりのテストランナーの並列の上限。コアの数をワーカーの数で割り、1 を下回らない。
 *
 * **なぜ抑えるか**（#481 のレビュー）: 子のテストランナー（vitest・`node --test`）は、それぞれがコアの数だけ並列に起動する。
 * ワーカー m 個がそうすると、コアの m 倍の本数が取り合う。変異を当てた実行が**時間切れで落ちても「検出」に数わる**ので、
 * テストが実際には変異を捕まえていなくても、混んでいるだけで緑になりうる（対照実行は別の時刻なので防げない）。
 */
export function testWorkersPerJob(cores, jobs) {
  return Math.max(1, Math.floor(cores / jobs));
}

/**
 * 引数から `--test-workers` を読む。指定が無ければ null（テストランナーの既定のまま。直列の今までの振る舞い）。
 * 親が `--jobs` の子へ渡す。手で書いてもよい。
 */
export function parseTestWorkers(args) {
  const i = args.indexOf("--test-workers");
  if (i === -1) return null;
  const value = args[i + 1] ?? "";
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`--test-workers は正の整数で書きます: ${value}`);
  return Number(value);
}

/**
 * 子の出力を行ごとに、接頭辞（`[w2] ` など）を付けてその場で書く。
 *
 * **ためてから出さない**（#481 のレビュー）: 子の出力をためて、終わってからまとめて出すと、子が 1 つでも固まったとき
 * ログに何も出ないまま CI が上限まで待つ。直列のときは変異ごとに `--- 変異 #… ---` がその場で出ていた。
 * 行の途中で切れた断片は次の断片とつなぐ（混ざった行を出さない）。書いたものは接頭辞なしでも持ち、
 * 失敗したワーカーの末尾を最後にもう一度出すのに使う。
 */
export function createLinePrefixer(prefix, write) {
  let pending = "";
  let all = "";
  return {
    push(chunk) {
      const text = String(chunk);
      all += text;
      pending += text;
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) write(prefix + line);
    },
    flush() {
      if (pending !== "") write(prefix + pending);
      pending = "";
    },
    text() {
      return all;
    },
  };
}

/** i 番目（1 から数える）のワーカーの作業ツリーの置き場。親の PID を名前に入れ、残骸の持ち主を見分ける。 */
export function worktreeDirFor(tmpRoot, pid, index) {
  return path.join(tmpRoot, `${WORKTREE_PREFIX}${pid}-${index}`);
}

/**
 * 作業ツリーに依存を入れる `pnpm install` の引数（#535）。**本体のストアを `--store-dir` で必ず渡す。**
 *
 * **なぜ渡すか**: 作業ツリーは一時ディレクトリ（`os.tmpdir()`）に作る。そこが本体のストアと別のファイルシステム
 * （CI のランナーの `/tmp`・手元の `TMPDIR=/dev/shm`）だと、pnpm は「ハードリンクできない」と見て、空のストアに
 * 切り替える。`--offline` なので取得もできず、依存を入れられずに落ちる。`--store-dir` で本体のストアを名指しすると、
 * pnpm はハードリンクできなければ写しに倒れ、ストアの実体を使って入れられる（同じファイルシステムなら従来どおりリンク）。
 * `--offline` は残す（ネットワークに出ない。ストアに無ければ落ちて、本体の `pnpm install` を促す）。
 */
export function installArgs(storeDir) {
  return ["install", "--frozen-lockfile", "--offline", "--reporter=append-only", "--store-dir", storeDir];
}

/**
 * `pnpm store path` の出力から本体のストアの場所を取る。絶対パスでなければ（空・警告の混入など）投げる。
 * 相対のまま作業ツリーの中で解くと、本体とは別のストアを指してしまうため。
 */
export function storePathFrom(output) {
  const storeDir = String(output).trim();
  // 改行が残る（複数行の）出力は投げる。`isAbsolute` は先頭しか見ないので、後ろに警告（`WARN Update available` など）が
  // 混ざった出力を通してしまう。最後の行を拾う案は、どの行がパスか決め打ちになるので採らない（受けないほうが安全）
  if (/[\r\n]/.test(storeDir)) {
    throw new Error(`pnpm store path の出力が複数行です: ${JSON.stringify(storeDir)}`);
  }
  if (!path.isAbsolute(storeDir)) {
    throw new Error(`pnpm store path の出力が絶対パスではありません: ${JSON.stringify(storeDir)}`);
  }
  return storeDir;
}

/**
 * 本体のストアの場所を引く。**本体の作業ツリー（`repoRoot`）を cwd にして `pnpm store path` を呼ぶ。**
 * 作業ツリーの中で引くと、その作業ツリーのファイルシステムのストア（例 `/dev/shm/.pnpm-store/v11`）を指し、
 * 別のファイルシステムでは `--store-dir` を渡す意味が無くなる（#535）。`execFile` は注入する（`execFileSync` と同じ形）。
 */
export function storeDirFor(execFile, repoRoot) {
  let output;
  try {
    output = execFile("pnpm", ["store", "path"], { cwd: repoRoot, encoding: "utf8" });
  } catch (e) {
    throw new Error(
      `本体の pnpm のストアの場所を引けませんでした（${repoRoot} で pnpm store path）。` +
        `pnpm が使えるか確かめ、本体で pnpm install を済ませてから再実行してください: ${e instanceof Error ? e.message : e}`,
      { cause: e },
    );
  }
  return storePathFrom(output);
}

/**
 * 作業ツリーのロックの理由（`git worktree add --lock --reason …`）。持ち主の PID とホスト名を書く。
 *
 * **ロックつきで作る理由**（#481 のレビュー）: `git worktree prune` は、ロックされた作業ツリーの登録を消さない。
 * `.git` を共有したまま `/tmp` と PID の名前空間が別の環境（9p 越しのコンテナ 2 つなど）では、相手の作業ツリーは
 * 「無い」ように見え、ロックが無いと prune が相手の実行中の登録を消す。片づけは `remove --force --force` なので、
 * ロックされていても自分の作業ツリーは消せる。
 */
export function worktreeLockReason(pid, host) {
  return `${WORKTREE_PREFIX.replace(/-$/, "")} pid=${pid} host=${host}`;
}

/**
 * `git worktree list --porcelain` の出力から、**同じホストで、持ち主の親がもう居ない**変異検査の作業ツリーを拾う。
 *
 * 親は終わるときに自分の作業ツリーを消すが、SIGKILL などで殺されると残る。残っても本体の作業ツリーには
 * 触らない（変異が当たったままなのはその写しの中だけ）ので害は無いが、`git worktree list` に溜まり続ける。
 *
 * - **生きている親の作業ツリーは消さない**（別の端末で並走している実行を壊さない）
 * - **別のホストの作業ツリーは消さない。** PID は名前空間をまたぐと当てにならない（相手の PID はこちらから見えない）
 * - **ロックの理由を持たないものは消さない**（人が作ったもの・名前だけ似たもの）
 */
export function staleWorktreesFrom(porcelain, isAlive, host) {
  const reasonPattern = new RegExp(`^locked ${WORKTREE_PREFIX.replace(/-$/, "")} pid=(\\d+) host=(\\S+)$`);
  const stale = [];
  for (const block of porcelain.split("\n\n")) {
    const lines = block.split("\n");
    const head = lines.find((l) => l.startsWith("worktree "));
    if (head === undefined) continue;
    const dir = head.slice("worktree ".length);
    if (!path.basename(dir).startsWith(WORKTREE_PREFIX)) continue;
    const lock = lines.map((l) => reasonPattern.exec(l)).find((m) => m !== null);
    if (lock && lock[2] === host && !isAlive(Number(lock[1]))) stale.push(dir);
  }
  return stale;
}

/**
 * {@link staleWorktreesFrom} に、生死の判定の既定（`lib/process-alive.mjs` の `isProcessAlive`）を付けたもの。掃除はこちらを使う（#542）。
 *
 * **生死の判定は 1 本。** ロックの拒否（`lib/mutation-lock.mjs`）もここも `isProcessAlive` を通す。`kill(pid, 0)` だけだと
 * ゾンビ（死んだが親が wait していない）を生きていると読む。クラウドのコンテナは PID 1 が孤児を回収しないので、
 * 中断された `--jobs` の親がゾンビで残り、その作業ツリーが古いものとして拾われず、`git worktree list` に溜まり続ける。
 * EPERM（別ユーザー）・読めないときは生きている側に数える（`isProcessAlive` の決め）。
 */
export function staleWorktreeDirs(porcelain, host, isAlive = isProcessAlive) {
  // 読めない pid（0・桁あふれ）は死んだ側に数える。isProcessAlive は不正な pid に投げるので渡さない（--jobs を落とさない）。
  // ロックの拒否（lockRefusalReason）と同じ parsePid を通す。旧 isPidAlive も桁あふれの pid は死んだと読んだ。
  // この作業ツリーはこちらが tasuki-mutation の理由つきで作ったもの。読めない理由のものは持ち主が分からず、残しても掃除されない
  return staleWorktreesFrom(porcelain, (pid) => parsePid(pid) !== null && isAlive(pid), host);
}

/**
 * ワーカーごとの結果を 1 行ずつにし、落ちたワーカーの番号を返す。
 * **終了コードが取れない（シグナルで止まった）ワーカーも失敗に数える**（0 でなければ緑にしない）。
 *
 * @param {{ index: number, count: number, exitCode: number | null, ms: number }[]} results
 */
export function formatWorkerSummary(results) {
  const total = results.length;
  const failed = results.filter((r) => r.exitCode !== 0).map((r) => r.index);
  const lines = results.map(
    (r) =>
      `ワーカー ${r.index}/${total}: ${r.count} 件・${(r.ms / 1000).toFixed(0)} 秒・exit ${r.exitCode}` +
      (r.exitCode === 0 ? "" : "（失敗）"),
  );
  return { lines, failed };
}
