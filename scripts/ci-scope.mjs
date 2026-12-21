#!/usr/bin/env node
/**
 * CI で走らせる範囲の判定（#70）。
 *
 * 変更ファイルの一覧から、各ジョブを走らせるかどうかを決めて
 * $GITHUB_OUTPUT へ書く。ジョブ自体は常に起動し、ステップ単位の if で
 * 早期成功させる（必須チェックに指定しても「未報告」にならない形）。
 *
 * **判定に迷ったら全部走らせる（fail-open）。** 走るべきときに走らない事故が
 * この仕組みで最も起きやすい失敗なので、不確かさは必ず「走らせる」側へ倒す。
 */

import fs from "node:fs";
import { decideScope } from "./lib/ci-scope.mjs";
import { decideScreens, formatScreenOutputs, loadResolvedTargets } from "./lib/ci-screens.mjs";
import { execFileSync } from "node:child_process";
import { isDirectRun } from "./lib/direct-run.mjs";

export { decideScope } from "./lib/ci-scope.mjs";

export function parseDiffOutput(stdout) {
  return stdout
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function formatOutputs(scope) {
  return `code=${scope.code}\n`;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

/**
 * イベントに応じて変更ファイルの一覧を取る。
 * 取れない・判断できない場合は例外を投げ、呼び出し側が fail-open する。
 */
function changedFiles() {
  const eventName = process.env.GITHUB_EVENT_NAME;

  if (eventName === "pull_request") {
    const base = process.env.GITHUB_BASE_REF;
    if (!base) throw new Error("GITHUB_BASE_REF が空です");
    // 三点はマージベースからの差分。積み上げ PR でも base が親ブランチになるので正しい。
    return parseDiffOutput(git(["diff", "--name-only", `origin/${base}...HEAD`]));
  }

  if (eventName === "push") {
    const eventPath = process.env.GITHUB_EVENT_PATH;
    if (!eventPath) throw new Error("GITHUB_EVENT_PATH が空です");
    const before = JSON.parse(fs.readFileSync(eventPath, "utf8")).before;
    if (!before || /^0+$/.test(before)) {
      throw new Error("before が空または全 0 です（新規ブランチ）");
    }
    return parseDiffOutput(git(["diff", "--name-only", before, process.env.GITHUB_SHA]));
  }

  throw new Error(`判定に対応していないイベントです: ${eventName}`);
}

/**
 * 画面の判定（#806）。表が読めない・判定が落ちたときは、撮る側（全アプリ。`apps` が空なら撮影は全アプリ）へ倒す。
 * **ここで落ちても、code の判定と出力は変えない**（見せるだけの撮影の不具合で、必須の検査の範囲を巻き込まない）。
 */
export function decideScreensOrAll(files, load = loadResolvedTargets) {
  try {
    return decideScreens(files, load());
  } catch (error) {
    console.log(`画面の判定ができないため全アプリを撮ります: ${error.message}`);
    return { screens: true, apps: [] };
  }
}

/** `$GITHUB_OUTPUT` へ書く全行（code の行は画面の判定の成否に左右されない）。 */
export function buildOutputs(scope, files, load = loadResolvedTargets) {
  return formatOutputs(scope) + formatScreenOutputs(decideScreensOrAll(files, load));
}

function main() {
  let scope;
  let files = [];
  try {
    files = changedFiles();
    scope = decideScope(files);
  } catch (error) {
    // **fail-open**: 判定できなければ全部走らせる
    scope = { code: true };
    files = [];
    console.log(`判定できないため全ジョブを走らせます: ${error.message}`);
  }
  // 画面に触れるか・どのアプリか（#806）。撮影は見せるだけの別ジョブが読む。code の判定とは独立
  const outputs = buildOutputs(scope, files);
  if (files.length > 0) {
    console.log(`変更 ${files.length} ファイル → ${outputs.trim().split("\n").join(" ")}`);
    for (const f of files) console.log(`  ${f}`);
  }
  const out = process.env.GITHUB_OUTPUT;
  if (out) fs.appendFileSync(out, outputs);
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
