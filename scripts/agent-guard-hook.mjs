#!/usr/bin/env node
/**
 * Claude Code の PreToolUse フック（#490・docs/adr/0032）。`.claude/settings.json` から呼ばれる。
 *
 * 標準入力の JSON（`tool_name`・`tool_input.command`）を読み、本番デプロイに当たるコマンドなら
 * `permissionDecision: "ask"` を標準出力へ書く（人に聞く）。当たらなければ何も書かない。
 * 止めるコマンドの一覧と判定の正本は `scripts/lib/agent-guard.mjs`。ここは I/O の薄い配線だけ。
 *
 * 続けて、`gh pr create` の直前に同じ ISSUE の先行 PR・枝があれば、止めずに知らせる出力を書く（#504。2026-12-20・#804 で ask から変えた・
 * `scripts/lib/prior-pr-hook.mjs`）。`permissionDecision` の無い出力で、`systemMessage` に行を書く（#622）。
 * 本番デプロイの判定が先で、その振る舞いは変えない。
 *
 * 本番デプロイの判定の後に、ほかの判定を順に流す（docs/adr/0037）: OS を落としうる操作・main へのマージ・push していないコミットを落とす／他人の枝の履歴を書き換える操作（どれも呼び出し元を問わない）・
 * 未コミットの変更を消す git（変更があれば ask・確かめられない形は deny で直し方を返す）・どこにも当たらない `pnpm --filter`・閉鎖キーワード（`gh pr create` の直前。先行 PR の確認と理由を 1 つにまとめる）。
 * 人に聞く（ask）のは、この固定の一覧だけ（2026-12-20・#804）。先行 PR・閉鎖キーワード・`pnpm --filter` は、止めずに知らせる。
 *
 * 最後に、ほかの判定が決定（ask・deny）を返さなかったときだけ、コマンドの書き方を見る（#835・`scripts/lib/command-style-guard.mjs`）:
 * 標準入力の本文をインタプリタにコードとして流す形は deny、heredoc でファイルを書く・for・`python3 -c`・`node -e` は止めずに知らせる。
 *
 * 常に exit 0 で終わる（exit 2 は「拒む」になり、人が承認して進める道が無くなる）。
 */
import fs from "node:fs";
import { isDirectRun } from "./lib/direct-run.mjs";
import { decideHistoryOutput, decideMergeOutput, decideOsDownOutput, decideProductionOutput } from "./lib/agent-guard.mjs";
import { combineDecisions } from "./lib/hook-combine.mjs";
import { decideDiscardOutput, defaultIsDirty } from "./lib/discard-guard.mjs";
import { decidePnpmFilterOutput } from "./lib/pnpm-filter-guard.mjs";
import { decideClosingKeywordOutput } from "./lib/closing-keywords.mjs";
import { decideCommandStyleOutput } from "./lib/command-style-guard.mjs";
import {
  decidePriorPrOutputWithin,
  defaultCurrentBranch,
  defaultLookup,
  defaultRegisteredWorktrees,
  mentionsPrCreate,
} from "./lib/prior-pr-hook.mjs";

/** gh と git を走らせる作業場所。入力の `cwd`（作業ツリー）、なければ CLAUDE_PROJECT_DIR、なければ今の場所。 */
function workingDirectory(raw) {
  try {
    const cwd = JSON.parse(raw)?.cwd;
    if (typeof cwd === "string" && cwd !== "") return cwd;
  } catch {
    // 読めない入力は本番デプロイの判定が扱う
  }
  return process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
}

async function run() {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    // 標準入力が無い・閉じている。空として扱い、ask に倒す
  }
  const cwd = workingDirectory(raw);
  // 本番デプロイの判定を最初に評価する。当たったら先行 PR の確認は流さず、その ask をすぐ返す
  // （確認が遅れたり時間切れになったりしても、本番のガードが fail-open にならない。docs/adr/0032 の追記）
  const deploy = decideProductionOutput(raw);
  let out = deploy;
  if (deploy !== null) {
    // 同じ command に OS を落としうる操作があれば、その理由も足す（同期の判定で、ネットワークを使わない。PR #790 の /code-review）
    const down = decideOsDownOutput(raw);
    if (down !== null) {
      const h = deploy.hookSpecificOutput;
      h.permissionDecisionReason = `${h.permissionDecisionReason}\n${down.hookSpecificOutput.permissionDecisionReason}`;
    }
    if (mentionsPrCreate(raw)) {
      const h = deploy.hookSpecificOutput;
      h.permissionDecisionReason = `${h.permissionDecisionReason}\n（このコマンドには gh pr create も含まれますが、先行 PR の確認は省きました。）`;
    }
  } else {
    // 近道は本番デプロイだけ。ほかの判定は判定ごとに try を分け（投げたら ask）、理由を全部まとめる（docs/adr/0037）
    out = await combineDecisions([
      // OS を落としうる操作（呼び出し元を問わない）。近道にせず、ほかの判定の理由と合わせて出す（PR #790 の /code-review）
      { name: "OS を落としうる操作", run: () => decideOsDownOutput(raw) },
      { name: "main へのマージ", run: () => decideMergeOutput(raw) },
      { name: "履歴を失わせる操作", run: () => decideHistoryOutput(raw) },
      { name: "未コミットの変更を消す git", run: () => decideDiscardOutput(raw, { isDirty: defaultIsDirty, cwd }) },
      { name: "pnpm --filter", run: () => decidePnpmFilterOutput(raw) },
      { name: "閉鎖キーワード", run: () => decideClosingKeywordOutput(raw, { cwd }) },
      // 先行 PR の確認（ネットワークを使う）は gh pr create のときだけ
      { name: "先行 PR の確認", run: () => (mentionsPrCreate(raw) ? priorPr(raw, cwd) : null) },
    ]);
    // 書き方の判定（#835）は、ほかの判定が決定（ask・deny）を返さなかったときだけ流す。既存の決定は今の形のまま返し、
    // ask が deny に、決定が知らせに化けないようにする（docs/adr/0037 の 2026-12-24 の追記）
    if (out?.hookSpecificOutput?.permissionDecision === undefined) {
      const prev = out;
      out = await combineDecisions([
        { name: "ほかの判定の知らせ", run: () => prev },
        { name: "コマンドの書き方", run: () => decideCommandStyleOutput(raw) },
      ]);
    }
  }
  if (out !== null) process.stdout.write(`${JSON.stringify(out)}\n`);
}

/** 先行 PR の確認。想定外の失敗でも null で終わる。 */
async function priorPr(raw, cwd) {
  try {
    return await decidePriorPrOutputWithin(raw, {
      cwd,
      currentBranch: defaultCurrentBranch(),
      registeredWorktrees: defaultRegisteredWorktrees(),
      lookup: defaultLookup(),
    });
  } catch {
    return null; // 想定外の失敗でも exit 0 で終わる
  }
}

function main() {
  // 非同期の本体の失敗は終了コードにして、未処理の棄却で落とさない
  run().catch(() => {
    // 想定外の失敗でも exit 0 で終わる（exit 2 は「拒む」になる）
  });
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
