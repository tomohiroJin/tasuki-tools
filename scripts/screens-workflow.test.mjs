/**
 * ci.yml の `screens` ジョブ（PR ごとの画面の撮影・#806）の自己テスト。形を守る。
 *
 * 1. **見せるだけで、PR を赤くしない**: 必須チェックの集約に入らず（どのジョブの needs にもならない）、ジョブも撮影の段も continue-on-error。
 *    撮影の結果を合否にしない（ADR 0035 決定 4）。
 * 2. **権限を広げない**: PR へのコメントは書かない（ADR 0012 D8）。`permissions` を足さず、書き込みの権限・`pull_request_target` を使わない。
 * 3. **画面に触れない PR では飛ぶ**: scope の段より後の段は、すべて `screens == 'true'` の条件を持つ。
 * 4. **準備の段は e2e-shard の写し**（scope の出力の名前だけが違う）。ずれたらここで落ちる。
 * 5. **通常の E2E に混ざらない**: 撮影は別の設定（`playwright.screenshots.config.ts`）・別の置き場（`screenshots/`）で流す。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { splitJobs, splitSteps, stripComments } from "./lib/workflow.mjs";
import { normalizeStep } from "./lib/workflow-compare.mjs";
import { formatScreenOutputs } from "./lib/ci-screens.mjs";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const CI = read(".github/workflows/ci.yml");

const job = (workflow, name) => {
  const found = splitJobs(workflow).find((j) => j.name === name);
  if (!found) throw new Error(`${name} ジョブがありません`);
  return found;
};
const code = (j) => stripComments(j.lines.map((l) => l.text).join("\n"));
const stepsOf = (workflow, name) => splitSteps(job(workflow, name).lines).map((s) => stripComments(s.text, { dropBlank: true }));
const SCOPE_ID = /^\s*- id: scope\s*$/m;
// screens の準備の段は、すべての段に continue-on-error を持つ。e2e-shard は apt のキャッシュの段だけが持つ（#856。
// どの段が持つかは ci-apt-cache.test.mjs が見る）ので、写しの比べでは両側から外す
const withoutContinue = (step) => step.split("\n").filter((l) => !/^\s*continue-on-error: true\s*$/.test(l)).join("\n");
// 準備の段の比べで許す違い: scope の出力の名前と、apt のキャッシュを読むだけにすること（#856。ci-apt-cache.test.mjs が見る）
const asShard = (step) => step.replaceAll("outputs.screens", "outputs.code").replace("actions/cache/restore@", "actions/cache@");

describe("screens ジョブは見せるだけで PR を赤くしない（#806）", () => {
  test("PR のときだけ走り、ジョブも continue-on-error で、時間の上限がある", () => {
    const text = code(job(CI, "screens"));
    assert.match(text, /^ {4}if: github\.event_name == 'pull_request'$/m);
    assert.match(text, /^ {4}continue-on-error: true$/m);
    assert.match(text, /^ {4}timeout-minutes: \d+$/m);
  });

  test("どのジョブの needs にもならない（必須チェックの集約に入らない）", () => {
    for (const j of splitJobs(CI)) {
      if (j.name === "screens") continue;
      const needs = /^ {4}needs: (.+)$/m.exec(code(j))?.[1] ?? "";
      assert.doesNotMatch(needs, /screens/, `${j.name} が screens を待っている`);
    }
  });

  test("撮影の段は continue-on-error で、流すのは pnpm e2e:screens だけ（pnpm e2e は流さない）", () => {
    const steps = stepsOf(CI, "screens");
    const shoot = steps.find((s) => /^\s*run: pnpm --filter @tasuki\/e2e e2e:screens$/m.test(s));
    assert.ok(shoot, "撮影の段がありません");
    assert.match(shoot, /continue-on-error: true/);
    assert.match(shoot, /TASUKI_SHOT_APPS: \$\{\{ steps\.scope\.outputs\.screen_apps \}\}/);
    assert.match(shoot, /TASUKI_SHOT_DIR: screens-out/);
    assert.ok(!steps.some((s) => /\bpnpm e2e( |$)/m.test(s)), "pnpm e2e を流している（通常の E2E に混ざる）");
  });

  test("成果物の upload と job summary の段があり、どれも落ちても赤くしない", () => {
    const steps = stepsOf(CI, "screens");
    const upload = steps.find((s) => s.includes("actions/upload-artifact@"));
    assert.ok(upload, "upload の段がありません");
    assert.match(upload, /continue-on-error: true/);
    assert.match(upload, /if: always\(\) && steps\.scope\.outputs\.screens == 'true'/);
    assert.match(upload, /path: screens-out\//);
    const summary = steps.find((s) => s.includes('>> "$GITHUB_STEP_SUMMARY"'));
    assert.ok(summary, "job summary の段がありません");
    assert.match(summary, /continue-on-error: true/);
    assert.match(summary, /scripts\/summarize-screens\.mjs/);
    assert.match(summary, /ARTIFACT_URL: \$\{\{ steps\.upload-screens\.outputs\.artifact-url \}\}/);
    // 撮るはずのアプリを渡し、一部の撮り損ねも summary に出す
    assert.match(summary, /SCREEN_APPS: \$\{\{ steps\.scope\.outputs\.screen_apps \}\}/);
    assert.match(summary, /--apps "\$SCREEN_APPS"/);
  });
});

describe("screens ジョブは、準備の段が落ちても Checks を赤くしない（#806）", () => {
  test("全段が continue-on-error（install・playwright install・build・setup-bun・cache も）", () => {
    const steps = stepsOf(CI, "screens");
    assert.ok(steps.length >= 15, `段が少なすぎます（${steps.length}）。読み違いの疑い`);
    for (const s of steps) assert.match(s, /^ {8}continue-on-error: true$/m, s.split("\n")[0]);
  });
});

describe("screens ジョブは権限を広げない（ADR 0012 D8）", () => {
  test("ワークフローの既定は contents: read のまま。書き込みの権限・pull_request_target・permissions の追加がない", () => {
    const text = stripComments(CI);
    assert.match(text, /^permissions:\n {2}contents: read$/m);
    assert.doesNotMatch(text, /: write\b/);
    assert.doesNotMatch(text, /pull_request_target/);
    assert.doesNotMatch(code(job(CI, "screens")), /^ {4}permissions:/m);
  });

  test("PR へコメントを書く道具を使わない", () => {
    const text = code(job(CI, "screens"));
    assert.doesNotMatch(text, /gh pr comment|gh api|github-script|createComment|sticky-pull-request-comment/);
  });
});

describe("画面に触れない PR では撮影の手順が飛ぶ（#806）", () => {
  test("scope の段より後の段は、すべて screens == 'true' の条件を持つ（upload と summary は always() と合わせる）", () => {
    const steps = stepsOf(CI, "screens");
    const scope = steps.findIndex((s) => SCOPE_ID.test(s));
    assert.ok(scope >= 0, "scope の段がありません");
    const after = steps.slice(scope + 1);
    assert.ok(after.length >= 10, `scope より後の段が少なすぎます（${after.length}）。読み違いの疑い`);
    for (const s of after) assert.match(s, /^\s*if: .*steps\.scope\.outputs\.screens == 'true'/m, s);
  });
});

describe("scope の出力の名前が、ci-scope.mjs の出す名前と合う", () => {
  test("screens ジョブが読む steps.scope.outputs.<名前> は、ci-scope.mjs が書く名前（code・screens・screen_apps）だけ", () => {
    const written = new Set(["code", ...[...formatScreenOutputs({ screens: true, apps: ["x"] }).matchAll(/^(\w+)=/gm)].map((m) => m[1])]);
    assert.deepEqual([...written].sort(), ["code", "screen_apps", "screens"]);
    const read = new Set([...code(job(CI, "screens")).matchAll(/steps\.scope\.outputs\.(\w+)/g)].map((m) => m[1]));
    assert.ok(read.has("screens") && read.has("screen_apps"), "前提: 画面の判定の出力を読んでいること");
    for (const name of read) assert.ok(written.has(name), `ci-scope.mjs が書かない出力を読んでいる: ${name}`);
  });
});

describe("準備の段が e2e-shard と同じ（scope の出力の名前と、apt のキャッシュを読むだけにすることだけが違う）", () => {
  const prep = (name, rename) => {
    const steps = stepsOf(CI, name).map((s) => normalizeStep(withoutContinue(s)));
    const build = steps.findIndex((s) => /^\s*- run: pnpm build$/m.test(s));
    assert.ok(build > 0, `${name} に pnpm build の段がありません`);
    return steps.slice(0, build + 1).map((s) => (rename ? asShard(s) : s));
  };

  test("checkout から build まで同じ", () => {
    const shard = prep("e2e-shard", false);
    assert.ok(shard.length >= 10);
    assert.deepEqual(prep("screens", true), shard);
  });

  test("ずれたら捕まえる: action の固定・版の読み方・scope の条件を変えた写しは同じと見なさない", () => {
    const start = CI.indexOf("\n  screens:");
    const end = CI.indexOf("\n  shuffle:");
    assert.ok(start > 0 && end > start, "前提: screens ジョブの範囲");
    for (const [from, to] of [
      ["actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020", "actions/setup-node@v4"],
      ["devDependencies['@playwright/test']", "devDependencies['playwright-core']"],
      ["bun-version: ${{ steps.toolchain.outputs.bun }}", "bun-version: latest"],
      ["if: steps.scope.outputs.screens == 'true' && steps.playwright-cache.outputs.cache-hit != 'true'", "if: steps.playwright-cache.outputs.cache-hit != 'true'"],
    ]) {
      const section = CI.slice(start, end);
      assert.ok(section.includes(from), `前提: screens に ${from} があること`);
      const changed = CI.slice(0, start) + section.replace(from, to) + CI.slice(end);
      const norm = stepsOf(changed, "screens").map((s) => asShard(normalizeStep(withoutContinue(s))));
      const build = norm.findIndex((s) => /^\s*- run: pnpm build$/m.test(s));
      assert.notDeepEqual(norm.slice(0, build + 1), prep("e2e-shard", false), from);
    }
  });
});

describe("撮影は通常の E2E に混ざらない（#806）", () => {
  test("通常の設定は specs/ だけを拾い、撮影の設定は screenshots/ の *.shots.ts だけを拾う", () => {
    assert.match(read("e2e/playwright.config.ts"), /testDir: '\.\/specs'/);
    const shots = read("e2e/playwright.screenshots.config.ts");
    assert.match(shots, /testDir: '\.\/screenshots'/);
    assert.match(shots, /testMatch: '\*\*\/\*\.shots\.ts'/);
    assert.match(shots, /retries: 0/);
  });

  test("通常の E2E のコマンド（pnpm e2e・e2e:webkit・e2e:prod）は撮影の設定を指さない", () => {
    const scripts = JSON.parse(read("e2e/package.json")).scripts;
    for (const name of ["e2e", "e2e:webkit", "e2e:prod"]) assert.doesNotMatch(scripts[name], /screenshots/, name);
    assert.match(scripts["e2e:screens"], /-c playwright\.screenshots\.config\.ts/);
  });

  test("ci.yml の e2e-shard・e2e-webkit・e2e は撮影に触れない", () => {
    for (const name of ["e2e-shard", "e2e-webkit", "e2e"]) assert.doesNotMatch(code(job(CI, name)), /screens|screenshots/, name);
  });
});
