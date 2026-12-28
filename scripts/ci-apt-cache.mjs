#!/usr/bin/env node
/**
 * CI だけで使う、apt が取った `.deb` を actions/cache に残すための段（#856）。
 *
 * `playwright install-deps` の中身は `sudo sh -c "apt-get update && apt-get install …"` で、入れる物の大半は字形。
 * ミラーが遅い回は、この取り寄せだけで数分かかりジョブが一番長くなる。取った物を残し、次は取り寄せない。
 * **入れる物は変えない**（字形は E2E の折り返し・画面の写真に効く）。
 *
 * - `setup`: apt の置き場を利用者の持つディレクトリへ向け、キャッシュの鍵に使うイメージの名前を出力する
 * - `prune`: もう取り寄せられない版の `.deb` を消す（restore-keys で引き継いだ古い版を溜めない）
 *
 * どちらも失敗してよい（ワークフローの段は continue-on-error。これまでどおり取り寄せて入る）。
 * `/etc` を書くので、GitHub Actions の外では何もせずに落ちる。手元の check:full も流さない（scripts/local-check.mjs）。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { isDirectRun } from "./lib/direct-run.mjs";

/** ワークフローの actions/cache の path（`~/.cache/apt-archives/*.deb`）と同じ場所。 */
export const CACHE_SUBDIR = ".cache/apt-archives";
export const CONF_PATH = "/etc/apt/apt.conf.d/99tasuki-ci-cache";

export function aptConfig(dir) {
  return `Dir::Cache::archives "${dir}/";\nAPT::Keep-Downloaded-Packages "true";\n`;
}

/**
 * 鍵に使う出力。`ImageOS`・`ImageVersion` は式の `env` の文脈に無く、シェルの環境変数にだけある。
 * `os` は restore-keys の前置き（別の Ubuntu の `.deb` は引き継がない）。
 */
export function imageOutputs(env) {
  const imageOs = env.ImageOS || "unknown";
  return `os=${imageOs}\nimage=${imageOs}-${env.ImageVersion || "unknown"}\n`;
}

export function setup({ env, dir, run }) {
  // 鍵は先に出す。後ろで失敗しても、キャッシュの段が空の鍵にならない
  fs.appendFileSync(env.GITHUB_OUTPUT, imageOutputs(env));
  // partial は apt が取り寄せ中の物を置く場所。先に作り、作れないときは置き場を向けない
  fs.mkdirSync(path.join(dir, "partial"), { recursive: true });
  const draft = path.join(env.RUNNER_TEMP || os.tmpdir(), "99tasuki-ci-cache");
  fs.writeFileSync(draft, aptConfig(dir));
  run("sudo", ["install", "-m", "0644", draft, CONF_PATH]);
}

/** 置き場の `.deb` の数と大きさ。CI のログで、引き継げたか・溜まっていないかを見る。 */
export function describeCache(dir) {
  const debs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(".deb")) : [];
  const bytes = debs.reduce((sum, name) => sum + fs.statSync(path.join(dir, name)).size, 0);
  return `${debs.length} 個・${(bytes / 1e6).toFixed(1)} MB`;
}

export function prune({ dir, run, log = console.log }) {
  log(`[ci-apt-cache] 掃除の前: ${describeCache(dir)}`);
  // autoclean は、今の一覧から取り寄せられない版だけを消す（install-deps の apt-get update の後に流す）。
  // APT::Clean-Installed=false が無いと、入れてある版は取り寄せられなくなっていても残る
  run("sudo", ["apt-get", "-o", `Dir::Cache::archives=${dir}/`, "-o", "APT::Clean-Installed=false", "autoclean"]);
  log(`[ci-apt-cache] 掃除の後: ${describeCache(dir)}`);
}

function main() {
  const command = { setup, prune }[process.argv[2]];
  if (!command) {
    console.error("使い方: node scripts/ci-apt-cache.mjs <setup|prune>");
    process.exitCode = 2;
    return;
  }
  if (process.env.GITHUB_ACTIONS !== "true") {
    console.error("[ci-apt-cache] GitHub Actions の外では流しません（apt の設定を変えるため）");
    process.exitCode = 1;
    return;
  }
  command({
    env: process.env,
    dir: path.join(os.homedir(), CACHE_SUBDIR),
    run: (file, args) => execFileSync(file, args, { stdio: "inherit" }),
  });
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
