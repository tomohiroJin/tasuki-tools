import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadDeclarationsAt } from "./mutation-git.mjs";
import { MUTATIONS } from "./mutation-declarations.mjs";

/**
 * `scripts/lib/mutation-git.mjs` の自己テスト。git に聞く部分のうち、`--changed` の基準の宣言を読む部分（#829）を見る。
 * 選び方（足した・変えた宣言を選ぶ）は `mutation-select.test.mjs` が純粋関数で見る。ここは本物の git から読めることだけを見る。
 */
const ENTRY = "scripts/lib/mutation-declarations.mjs";

describe("loadDeclarationsAt: 基準の宣言を git から読む（#829）", () => {
  test("HEAD の宣言を、入口と割った先を git から取り出して読む", () => {
    // When
    const loaded = loadDeclarationsAt("HEAD", ENTRY);
    // Then: 表の全体が読め、ID が決まっている（入口の withMutationId を通っている）
    assert.ok(Array.isArray(loaded) && loaded.length > 100, `読めた件数: ${loaded?.length}`);
    assert.equal(new Set(loaded.map((m) => m.id)).size, loaded.length);
    for (const m of loaded) assert.ok(m.id !== undefined && typeof m.patch === "string" && typeof m.pkg === "string");
    // 凍結した宣言は、作業ツリーの宣言と同じ中身で読める（予約の帯の文言も取り出せている）
    const frozen = MUTATIONS.find((m) => m.id === 3830);
    assert.deepEqual(
      loaded.find((m) => m.id === 3830),
      frozen,
    );
  });

  test("基準と HEAD で宣言が違えば、基準（merge-base）の側の宣言を返す（HEAD の宣言を返さない）", () => {
    // Given: 一時のリポジトリに、宣言の tests だけが違う 2 つのコミット（基準 → HEAD）を作る
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "tasuki-829-git-"));
    try {
      const git = (...args) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], {
          cwd: repo,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        }).trim();
      const write = (rel, text) => {
        fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
        fs.writeFileSync(path.join(repo, rel), text);
      };
      const declaration = (tests) =>
        `export const PKG_MUTATIONS = [{ id: 1, patch: "m1-x.patch", pkg: "apps/x", tests: [${JSON.stringify(tests)}], label: "x" }];\n`;
      git("init", "-q");
      write(ENTRY, `import { PKG_MUTATIONS } from "./mutation-declarations/apps-x.mjs";\nexport const MUTATIONS = [...PKG_MUTATIONS];\n`);
      write("scripts/lib/mutation-declarations/apps-x.mjs", declaration("tests/base.test.ts"));
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      const base = git("rev-parse", "HEAD");
      write("scripts/lib/mutation-declarations/apps-x.mjs", declaration("tests/head.test.ts"));
      git("commit", "-q", "-am", "head");
      // When
      const loaded = loadDeclarationsAt(base, ENTRY, { cwd: repo });
      // Then: 基準の側の tests が返る。HEAD の側を返すと、tests だけを書き換えた宣言が「変えた」に数えられない
      assert.deepEqual(loaded.map((m) => m.tests), [["tests/base.test.ts"]]);
      assert.deepEqual(loadDeclarationsAt("HEAD", ENTRY, { cwd: repo }).map((m) => m.tests), [["tests/head.test.ts"]]);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test("基準が無ければ投げる（呼び出し側が全件に倒す）", () => {
    assert.throws(() => loadDeclarationsAt("refs/heads/no-such-branch-829", ENTRY));
  });

  test("入口が基準に無ければ投げる", () => {
    assert.throws(() => loadDeclarationsAt("HEAD", "scripts/lib/no-such-entry-829.mjs"));
  });
});
