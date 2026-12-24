/**
 * `scripts/lib/mutation-patch-apply.mjs` の自己テスト（#830）。
 *
 * 判定（どのパッチが当たらないか・並べる順・同時に走らせる数）は偽の確かめを渡して見る。
 * `git apply --check` を呼ぶ既定の確かめは、作業ツリーの外の一時リポジトリで本物の git を通して見る。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { findUnappliablePatches, gitApplyCheck } from "./mutation-patch-apply.mjs";

/** 名前に "bad" を含むパッチだけを当たらないとする偽の確かめ。 */
const fakeCheck = async (patch) => (patch.includes("bad") ? { ok: false, message: `error: ${patch} does not apply` } : { ok: true, message: "" });

describe("findUnappliablePatches", () => {
  test("当たるパッチだけなら、空の一覧を返す", async () => {
    // Given / When
    const failures = await findUnappliablePatches(["a.patch", "b.patch"], { cwd: "/repo", jobs: 2, check: fakeCheck });
    // Then
    assert.deepEqual(failures, []);
  });

  test("当たらないパッチを、名前と git の言い分つきで、渡した順に返す", async () => {
    // Given: 後ろのものほど早く終わる確かめ（終わった順に並べると順が入れ替わる）
    const slowFirst = async (patch, cwd) => {
      await new Promise((resolve) => setTimeout(resolve, patch.startsWith("1") ? 30 : 1));
      return fakeCheck(patch, cwd);
    };
    // When
    const failures = await findUnappliablePatches(["1-bad.patch", "2-ok.patch", "3-bad.patch"], { cwd: "/repo", jobs: 3, check: slowFirst });
    // Then
    assert.deepEqual(failures, [
      { patch: "1-bad.patch", message: "error: 1-bad.patch does not apply" },
      { patch: "3-bad.patch", message: "error: 3-bad.patch does not apply" },
    ]);
  });

  test("確かめには、渡した作業ツリー（cwd）を渡す", async () => {
    // Given
    const seen = [];
    const record = async (patch, cwd) => {
      seen.push(cwd);
      return { ok: true, message: "" };
    };
    // When
    await findUnappliablePatches(["a.patch", "b.patch"], { cwd: "/some/worktree", jobs: 1, check: record });
    // Then
    assert.deepEqual(seen, ["/some/worktree", "/some/worktree"]);
  });

  test("同時に走らせる確かめは jobs まで、かつ jobs まで使い切る", async () => {
    // Given: 走っている数を数える確かめ
    let running = 0;
    let peak = 0;
    const counting = async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return { ok: true, message: "" };
    };
    const patches = Array.from({ length: 20 }, (_, i) => `${i}.patch`);
    // When
    await findUnappliablePatches(patches, { cwd: "/repo", jobs: 4, check: counting });
    // Then
    assert.equal(peak, 4);
  });

  test("jobs が正の整数でなければ、何も確かめずに投げる", async () => {
    // Given
    let called = 0;
    const counting = async () => {
      called++;
      return { ok: true, message: "" };
    };
    // When / Then
    for (const jobs of [0, -1, 1.5, Number.NaN]) {
      await assert.rejects(findUnappliablePatches(["a.patch"], { cwd: "/repo", jobs, check: counting }), /jobs/);
    }
    assert.equal(called, 0);
  });
});

describe("gitApplyCheck（本物の git）", () => {
  /** 1 行のファイルを 1 つ持つ一時リポジトリと、そこへ当たるパッチ・当たらないパッチを作る。 */
  function makeRepo() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-patch-apply-"));
    execFileSync("git", ["init", "-q", root]);
    fs.writeFileSync(path.join(root, "target.txt"), "keep\n");
    const good = path.join(root, "good.patch");
    const bad = path.join(root, "bad.patch");
    fs.writeFileSync(good, "--- a/target.txt\n+++ b/target.txt\n@@ -1 +1 @@\n-keep\n+broken\n");
    fs.writeFileSync(bad, "--- a/target.txt\n+++ b/target.txt\n@@ -1 +1 @@\n-gone\n+broken\n");
    return { root, good, bad };
  }

  test("当たるパッチは ok、当たらないパッチは ok でなく git の言い分を返し、どちらも作業ツリーを書き換えない", async () => {
    // Given
    const { root, good, bad } = makeRepo();
    try {
      // When
      const okResult = await gitApplyCheck(good, root);
      const badResult = await gitApplyCheck(bad, root);
      // Then
      assert.deepEqual(okResult, { ok: true, message: "" });
      assert.equal(badResult.ok, false);
      assert.match(badResult.message, /patch does not apply/);
      assert.equal(fs.readFileSync(path.join(root, "target.txt"), "utf8"), "keep\n", "作業ツリーが書き換わった");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
