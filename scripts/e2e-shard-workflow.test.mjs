/**
 * ci.yml の `e2e-shard`（E2E を --shard で分けたジョブ）と、集約ジョブ `e2e`（main の必須チェックの名前）の自己テスト（#801）。
 *
 * 集約ジョブが `if: always()` と `test "$RESULT" = success` を持たないと、シャードが落ちても・取り消されても `e2e` が
 * 緑や「飛ばした」になり、必須チェックが偽の緑で通る。変異検査の集約（mutation-all）と同じ形を、同じ関数で見る。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { aggregateJobProblems, jobTimeoutMinutes, splitJobs, splitSteps, stripComments } from "./lib/workflow.mjs";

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

describe("ci.yml の E2E のシャードの重み（#856）", () => {
  test("e2e の段が PWTEST_SHARD_WEIGHTS を渡し、重みの数が matrix の行数と合い、どれも正の数", () => {
    // Given
    const step = stepsOf("e2e-shard").find((s) => s.includes("run: pnpm e2e "));
    const rows = /^\s+shard: \[([\d, ]+)\]\s*$/m.exec(CI.slice(CI.indexOf("\n  e2e-shard:\n")))[1].split(",");
    // When
    const weights = /^\s+PWTEST_SHARD_WEIGHTS: "([\d:]+)"\s*$/m.exec(step)?.[1].split(":").map(Number);
    // Then
    assert.ok(weights, "PWTEST_SHARD_WEIGHTS がある");
    assert.equal(weights.length, rows.length);
    assert.ok(weights.every((w) => w > 0), "0 の重みは、そのシャードで 1 件も流さない");
  });
});

/** ジョブの段（コメントを外したテキスト）。 */
const stepsOf = (job) => {
  const found = splitJobs(CI).find((j) => j.name === job);
  assert.ok(found, `${job} ジョブがある`);
  return splitSteps(found.lines).map((s) => stripComments(s.text));
};
const summaryStepOf = (job) => stepsOf(job).find((s) => s.includes("scripts/summarize-e2e-ci.mjs"));

describe("ci.yml の E2E の結果を job summary に出す段（#803）", () => {
  test("e2e-shard・e2e-webkit・e2e のどれにも、結果を summary へ流す段がある", () => {
    for (const job of ["e2e-shard", "e2e-webkit", "e2e"]) {
      const step = summaryStepOf(job);
      assert.ok(step, `${job} に summarize-e2e-ci.mjs の段がある`);
      assert.match(step, />> "\$GITHUB_STEP_SUMMARY"/, job);
    }
  });

  test("どの段も、先の段が落ちた後でも走り（always）、集計の失敗でジョブを赤にしない（continue-on-error）", () => {
    for (const job of ["e2e-shard", "e2e-webkit", "e2e"]) {
      const step = summaryStepOf(job);
      assert.match(step, /^\s+if: always\(\)/m, `${job}: if: always()`);
      assert.match(step, /^\s+continue-on-error: true\s*$/m, `${job}: continue-on-error`);
    }
  });

  test("見せるだけの段は、どれも continue-on-error（シャードのアップロード・集約の checkout・download・集計）。判定の段は持たない", () => {
    const shardUpload = stepsOf("e2e-shard").find((s) => s.includes("name: e2e-summary-${{ matrix.shard }}"));
    assert.ok(shardUpload, "前提: シャードのアップロードの段があること");
    assert.match(shardUpload, /^\s+continue-on-error: true\s*$/m, "e2e-shard のアップロード");
    // 流し直し（Re-run failed jobs）で同じ名前の成果物とぶつかっても落ちない
    assert.match(shardUpload, /^\s+overwrite: true\s*$/m, "e2e-shard のアップロード: overwrite");
    const agg = stepsOf("e2e");
    for (const needle of ["actions/checkout@", "actions/download-artifact@", "scripts/summarize-e2e-ci.mjs"]) {
      const step = agg.find((s) => s.includes(needle));
      assert.ok(step, `前提: 集約に ${needle} の段があること`);
      assert.match(step, /^\s+continue-on-error: true\s*$/m, `e2e（集約）の ${needle}`);
    }
  });

  test("main の必須チェックの判定の段は continue-on-error にしない（集計の段を足しても判定を弱めない）", () => {
    const gate = stepsOf("e2e").find((s) => s.includes('test "$RESULT" = success'));
    assert.ok(gate, "前提: 判定の段があること");
    assert.doesNotMatch(gate, /continue-on-error/);
  });

  test("シャードは要約を成果物に上げ、集約が同じ鍵の組で受ける（上げる名前の頭・受ける pattern・置き場）", () => {
    const shard = summaryStepOf("e2e-shard");
    const jsonOut = /--json-out (\S+)/.exec(shard)?.[1];
    assert.ok(jsonOut, "--json-out がある");
    const upload = stepsOf("e2e-shard").find((s) => s.includes("name: e2e-summary-${{ matrix.shard }}"));
    assert.ok(upload, "成果物の名前は e2e-summary-<番号>");
    assert.match(upload, /^\s+if: always\(\)/m);
    assert.ok(upload.includes(`path: ${jsonOut}`), "上げるファイルは --json-out と同じ");
    const download = stepsOf("e2e").find((s) => s.includes("actions/download-artifact@"));
    assert.ok(download, "集約が成果物を受ける");
    assert.match(download, /^\s+pattern: e2e-summary-\*\s*$/m);
    const dir = /^\s+path: (\S+)\s*$/m.exec(download)?.[1];
    assert.ok(summaryStepOf("e2e").includes(`summarize-e2e-ci.mjs ${dir} `), "集計は受けた置き場を読む");
    // 成果物の名前はシャードごとに変わる（同じ名前は 1 つの run で重複すると upload が落ちる）
    assert.doesNotMatch(upload, /name: e2e-summary-\d/);
  });

  test("シャードの番号は matrix の値を --shard で要約へ入れ、集約はシャードの数を --shard-total で渡す（matrix の行数と合う）", () => {
    const shard = stepsOf("e2e-shard").find((s) => s.includes("scripts/summarize-e2e-ci.mjs"));
    assert.match(shard, /^\s+SHARD: \$\{\{ matrix\.shard \}\}\s*$/m);
    assert.match(shard, /--shard "\$SHARD"/);
    const agg = stepsOf("e2e").find((s) => s.includes("scripts/summarize-e2e-ci.mjs"));
    assert.match(agg, /--shard-total "\$SHARD_TOTAL"/);
    const total = Number(/^\s+SHARD_TOTAL: (\d+)\s*$/m.exec(agg)?.[1]);
    const matrix = /^\s+shard: \[([\d, ]+)\]\s*$/m.exec(stripComments(CI.slice(CI.indexOf("\n  e2e-shard:\n"), CI.indexOf("\n  e2e:\n"))))?.[1];
    assert.ok(matrix, "e2e-shard の matrix.shard がある");
    const rows = matrix.split(",").map((n) => Number(n.trim()));
    assert.deepEqual(rows, Array.from({ length: rows.length }, (_, i) => i + 1), "matrix.shard は 1 から続く");
    assert.equal(total, rows.length, "集約の SHARD_TOTAL は matrix の行数");
  });

  test("集約の段は、checkout の後ろ（スクリプトを読むため）に並ぶ", () => {
    const steps = stepsOf("e2e");
    const at = (needle) => steps.findIndex((s) => s.includes(needle));
    assert.ok(at("actions/checkout@") >= 0 && at("actions/checkout@") < at("summarize-e2e-ci.mjs"));
    assert.ok(at("actions/download-artifact@") < at("summarize-e2e-ci.mjs"));
  });

  test("入力は Playwright の設定が CI で書く JSON。シャードと WebKit は同じ置き場（e2e/test-results）を読む", () => {
    const config = fs.readFileSync(new URL("../e2e/playwright.config.ts", import.meta.url), "utf8");
    assert.match(config, /if \(isCi\) reporters\.push\(\['json', \{ outputFile: `\$\{TEST_RESULTS_DIR\}\/results\.json` \}\]\)/);
    for (const job of ["e2e-shard", "e2e-webkit"]) assert.match(summaryStepOf(job), /summarize-e2e-ci\.mjs e2e\/test-results /, job);
  });
});
