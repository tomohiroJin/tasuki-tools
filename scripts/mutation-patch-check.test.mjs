/**
 * `scripts/mutation-patch-check.mjs` の自己テスト（#830）。
 *
 * 入口は自分の置き場からリポジトリの根を決める（`lib/mutation-paths.mjs`）。本物の置き場で起動すると全パッチ（3000 件余り）を
 * 確かめることになるので、入口と lib の複製を、作業ツリーの外の使い捨てのリポジトリへ置いて起動する
 * （`mutation-check.test.mjs` の `makeMutationCheckSandbox` と同じ形）。判定そのものは `lib/mutation-patch-apply.test.mjs` が見る。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));

const GOOD = "--- a/target.txt\n+++ b/target.txt\n@@ -1 +1 @@\n-keep\n+broken\n";
const BAD = "--- a/target.txt\n+++ b/target.txt\n@@ -1 +1 @@\n-gone\n+broken\n";

/**
 * 入口と lib の複製・1 行のファイル・渡したパッチを持つ使い捨てのリポジトリを作る。
 * lib は列挙せずディレクトリごと写す（取り込みを足しただけで足場が壊れないように。#197）。
 * @param {Record<string, string>} patches `scripts/mutations/` に置くパッチ（名前 → 中身）
 */
function makeSandbox(patches) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-patch-check-"));
  const libFiles = fs
    .readdirSync(path.join(SCRIPTS_DIR, "lib"), { recursive: true })
    .filter((n) => n.endsWith(".mjs") && !n.endsWith(".test.mjs"))
    .map((n) => path.join("lib", n));
  for (const rel of ["mutation-patch-check.mjs", ...libFiles]) {
    fs.mkdirSync(path.dirname(path.join(root, "scripts", rel)), { recursive: true });
    fs.copyFileSync(path.join(SCRIPTS_DIR, rel), path.join(root, "scripts", rel));
  }
  fs.mkdirSync(path.join(root, "scripts", "mutations"), { recursive: true });
  for (const [name, text] of Object.entries(patches)) fs.writeFileSync(path.join(root, "scripts", "mutations", name), text);
  fs.writeFileSync(path.join(root, "target.txt"), "keep\n");
  // 複製先でも `git rev-parse --show-toplevel` が解決できるようにする
  execFileSync("git", ["init", "-q", root]);
  return root;
}

function run(scriptPath, args = []) {
  return spawnSync(process.execPath, [scriptPath, ...args], { encoding: "utf8", timeout: 60_000 });
}

/** 経過の秒数（`（1.2 秒）`）を伏せる。起動ごとに揺れる値を、出力の比較に持ち込まない。 */
function maskSeconds(text) {
  return text.replace(/（\d+(?:\.\d+)? 秒）/g, "（N 秒）");
}

function withSandbox(patches, fn) {
  const root = makeSandbox(patches);
  try {
    return fn(root, path.join(root, "scripts", "mutation-patch-check.mjs"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

describe("mutation-patch-check.mjs", () => {
  test("当たるパッチだけなら 0 で終わり、確かめた件数を出す", () => {
    withSandbox({ "a--good.patch": GOOD, "b--good.patch": GOOD }, (root, entry) => {
      // When
      const r = run(entry);
      // Then
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /走査対象: 2 件/);
      assert.match(r.stdout, /2 件すべて当たります/);
    });
  });

  test("当たらないパッチがあれば非 0 で終わり、その名前だけを 1 行ずつ並べる", () => {
    withSandbox({ "a--good.patch": GOOD, "b--bad.patch": BAD, "c--bad.patch": BAD }, (root, entry) => {
      // When
      const r = run(entry);
      // Then
      assert.equal(r.status, 1);
      assert.match(r.stderr, /当たらないパッチが 2 件あります/);
      assert.match(r.stderr, /^ {2}b--bad\.patch$/m);
      assert.match(r.stderr, /^ {2}c--bad\.patch$/m);
      assert.doesNotMatch(r.stderr, /a--good\.patch/);
      // 作業ツリーを書き換えない（`--check` だけを使う）
      assert.equal(fs.readFileSync(path.join(root, "target.txt"), "utf8"), "keep\n");
    });
  });

  test("引数を受けたら（別の作業ツリーのパス・--changed）、何も確かめずに使い方を出して 2 で終わる", () => {
    // Given: 当たらないパッチを持つ足場。引数を黙って捨てると、置き場のこのパッチを確かめて 1 になる
    withSandbox({ "b--bad.patch": BAD }, (root, entry) => {
      for (const args of [["/some/other/clone"], ["--changed"], ["--help"]]) {
        // When
        const r = run(entry, args);
        // Then
        assert.equal(r.status, 2, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
        assert.match(r.stderr, /使い方: node <作業ツリー>\/scripts\/mutation-patch-check\.mjs/);
        assert.match(r.stderr, /別の作業ツリー/);
        assert.doesNotMatch(r.stdout, /走査対象/, `${args.join(" ")}: 確かめを始めている`);
      }
    });
  });

  test("パッチが 0 件なら、空振りとして非 0 で終わる", () => {
    withSandbox({}, (root, entry) => {
      // When
      const r = run(entry);
      // Then
      assert.equal(r.status, 1);
      assert.match(r.stderr, /0 件/);
    });
  });

  test("symlink 経由で起動しても同じ結果になる（#197。entry-point-wiring.test.mjs の実起動から外した分をここで見る）", () => {
    withSandbox({ "b--bad.patch": BAD }, (root, entry) => {
      // Given: 対照（実体パスでの起動）が赤であること
      const direct = run(entry);
      assert.equal(direct.status, 1, "対照（実体パス起動）が赤になっていません。足場が壊れています");
      const linkDir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-patch-check-link-"));
      try {
        const link = path.join(linkDir, "linked-mutation-patch-check.mjs");
        fs.symlinkSync(entry, link);
        // When
        const viaLink = run(link);
        // Then
        assert.equal(viaLink.status, direct.status);
        assert.equal(maskSeconds(viaLink.stderr), maskSeconds(direct.stderr));
      } finally {
        fs.rmSync(linkDir, { recursive: true, force: true });
      }
    });
  });
});
