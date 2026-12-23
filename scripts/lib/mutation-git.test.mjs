import { test, describe } from "node:test";
import assert from "node:assert/strict";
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

  test("基準が無ければ投げる（呼び出し側が全件に倒す）", () => {
    assert.throws(() => loadDeclarationsAt("refs/heads/no-such-branch-829", ENTRY));
  });

  test("入口が基準に無ければ投げる", () => {
    assert.throws(() => loadDeclarationsAt("HEAD", "scripts/lib/no-such-entry-829.mjs"));
  });
});
