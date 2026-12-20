/**
 * ci.yml の `e2e-shard`（E2E を --shard で分けたジョブ）と、集約ジョブ `e2e`（main の必須チェックの名前）の自己テスト（#801）。
 *
 * 集約ジョブが `if: always()` と `test "$RESULT" = success` を持たないと、シャードが落ちても・取り消されても `e2e` が
 * 緑や「飛ばした」になり、必須チェックが偽の緑で通る。変異検査の集約（mutation-all）と同じ形を、同じ関数で見る。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { aggregateJobProblems, jobTimeoutMinutes } from "./lib/workflow.mjs";

const CI = fs.readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
const AGG = { job: "e2e", needs: "e2e-shard" };

describe("ci.yml の e2e 集約ジョブ（#801）", () => {
  test("集約ジョブ e2e は e2e-shard を needs に持ち、いつも走り、結果が success でなければ赤くなる", () => {
    assert.deepEqual(aggregateJobProblems(CI, AGG), []);
  });

  test("ずれたら捕まえる: if: always() を外す・RESULT の出どころを変える・success の判定を外す・needs を外す", () => {
    for (const [from, to] of [
      ["    if: always()\n", ""],
      ["RESULT: ${{ needs.e2e-shard.result }}", "RESULT: ${{ needs.e2e.result }}"],
      ['test "$RESULT" = success', "true"],
      ["    needs: e2e-shard\n", ""],
    ]) {
      const [head, tail] = [CI.slice(0, CI.indexOf("\n  e2e:\n")), CI.slice(CI.indexOf("\n  e2e:\n"))];
      assert.ok(tail.includes(from), `前提: e2e ジョブに ${JSON.stringify(from)} があること`);
      assert.ok(aggregateJobProblems(head + tail.replace(from, to), AGG).length > 0, from);
    }
  });

  test("集約ジョブが無ければ問題として返す（名前を戻した・消した形）", () => {
    assert.ok(aggregateJobProblems(CI.replace("\n  e2e:\n", "\n  e2e-all:\n"), AGG).length > 0);
  });

  test("シャードのジョブに上限の時間がある（子が固まっても既定の 360 分まで待たない）", () => {
    const minutes = jobTimeoutMinutes(CI, "e2e-shard");
    assert.ok(Number.isInteger(minutes) && minutes > 0 && minutes <= 360, `timeout-minutes: ${minutes}`);
    assert.equal(jobTimeoutMinutes(CI.replace("    timeout-minutes: 40\n", ""), "e2e-shard"), null);
  });

  test("成果物の名前はシャードごとに変わり、ジョブの表示（matrix.shard・1 始まり）と同じ番号を使う", () => {
    assert.match(CI, /name: e2e-artifacts-\$\{\{ matrix\.shard \}\}/);
  });
});
