/**
 * ci.yml の `ci-times`（ジョブの時間を job summary に出すジョブ・#856）の形の自己テスト。
 *
 * - **全部のジョブを待つ**: needs に無いジョブは、終わる前に表を作られて黙って数えられない。
 * - **見せるだけ**: ジョブと全段が continue-on-error で、どのジョブにも待たれない（必須チェックに入らない）。上限の時間を持つ。
 * - **取り消しでは走らない**: `always()` のジョブは取り消された run でも走り、次の push の run がそれを待つ。
 * - **権限を広げない**: 読むだけ（`contents: read` と `actions: read`。ADR 0012 D8）。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { jobTimeoutMinutes, splitJobs, splitSteps, stripComments } from "./lib/workflow.mjs";

const CI = fs.readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
/** needs に入れないジョブ。screens はどのジョブにも待たせない（scripts/screens-workflow.test.mjs）。 */
const NOT_AWAITED = ["ci-times", "screens"];

const code = (workflow, name) => {
  const job = splitJobs(workflow).find((j) => j.name === name);
  assert.ok(job, `${name} ジョブがある`);
  return stripComments(job.lines.map((l) => l.text).join("\n"));
};

/** ジョブが待つジョブ名。`needs: a`・`needs: [a, b]`・複数行の `- a` のどれも読む。 */
function needsOf(workflow, name) {
  const found = /^ {4}needs:(.*(?:\n {6}.*)*)/m.exec(code(workflow, name));
  return found ? found[1].match(/[\w-]+/g) ?? [] : [];
}

/** ci-times を待っているジョブ。 */
const awaiting = (workflow) => splitJobs(workflow).map((j) => j.name).filter((n) => needsOf(workflow, n).includes("ci-times"));

/** ci-times の needs に無いジョブ。 */
function missingNeeds(workflow) {
  const needs = needsOf(workflow, "ci-times");
  return splitJobs(workflow).map((j) => j.name).filter((n) => !NOT_AWAITED.includes(n) && !needs.includes(n));
}

describe("ci.yml の ci-times ジョブ（#856）", () => {
  test("needs にほかの全部のジョブ（screens を除く）が並ぶ", () => {
    assert.deepEqual(missingNeeds(CI), []);
  });

  test("ジョブを足して needs に足し忘れたら、そのジョブ名を返す", () => {
    assert.deepEqual(missingNeeds(`${CI}\n  new-check:\n    runs-on: ubuntu-latest\n`), ["new-check"]);
    assert.deepEqual(missingNeeds(CI.replace("needs: [ci, e2e-shard,", "needs: [e2e-shard,")), ["ci"]);
  });

  test("取り消されていなければ走り、ジョブも全段も continue-on-error で、どのジョブにも待たれない", () => {
    const text = code(CI, "ci-times");
    assert.match(text, /^ {4}if: \$\{\{ !cancelled\(\) \}\}\s*$/m);
    assert.doesNotMatch(text, /always\(\)/);
    assert.ok(jobTimeoutMinutes(CI, "ci-times") > 0, "timeout-minutes がある");
    assert.match(text, /^ {4}continue-on-error: true\s*$/m);
    const steps = splitSteps(splitJobs(CI).find((j) => j.name === "ci-times").lines);
    assert.ok(steps.length > 0);
    for (const s of steps) assert.match(stripComments(s.text), /^\s+continue-on-error: true\s*$/m, s.text);
    assert.deepEqual(awaiting(CI), []);
  });

  test("ほかのジョブが ci-times を待つ形は、1 行でも複数行でも見つける", () => {
    for (const needs of ["    needs: ci-times\n", "    needs: [ci, ci-times]\n", "    needs:\n      - ci\n      - ci-times\n"]) {
      assert.deepEqual(awaiting(`${CI}\n  new-check:\n${needs}    runs-on: ubuntu-latest\n`), ["new-check"], needs);
    }
  });

  test("権限は contents と actions の read だけ", () => {
    const block = /^ {4}permissions:\n((?: {6}.+\n)+)/m.exec(code(CI, "ci-times"))?.[1];
    assert.deepEqual(block?.trim().split("\n").map((l) => l.trim()), ["contents: read", "actions: read"]);
  });

  test("今の回（attempt）の jobs を全ページ読み、要約を summary へ流す", () => {
    const text = code(CI, "ci-times");
    assert.match(text, /gh api --paginate --slurp "[^"]*\/attempts\/\$GITHUB_RUN_ATTEMPT\/jobs\?/);
    assert.match(text, /node scripts\/summarize-ci-times\.mjs ci-jobs\.json >> "\$GITHUB_STEP_SUMMARY"/);
  });

  test("遅い単体テストは、ci ジョブのログを取って summary へ流す。読む先のジョブ名と段の見出しが実在する", () => {
    const text = code(CI, "ci-times");
    // 先の段（時間の表）が落ちても流し、取り消しでは流さない
    const step = splitSteps(splitJobs(CI).find((j) => j.name === "ci-times").lines).find((s) => s.text.includes("summarize-unit-test-times.mjs"));
    assert.match(step.text, /^ {8}if: \$\{\{ !cancelled\(\) \}\}\s*$/m);
    assert.match(text, /select\(\.name == "ci"\)/);
    assert.match(text, /\/actions\/jobs\/\$job_id\/logs" -o ci-job\.log/);
    assert.match(text, /node scripts\/summarize-unit-test-times\.mjs ci-job\.log >> "\$GITHUB_STEP_SUMMARY"/);
    // ログの見出し（Run pnpm test）は段の run から決まる。ci ジョブの段を書き換えると読めなくなる
    assert.match(code(CI, "ci"), /^ {6}- run: pnpm test$/m);
  });
});
