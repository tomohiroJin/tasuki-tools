import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decideScreens, formatScreenOutputs, loadTargets } from "./lib/ci-screens.mjs";

const targets = loadTargets();
const ALL = targets.apps.map((a) => a.app);

describe("decideScreens（画面に触れる PR か・どのアプリか。#806）", () => {
  test("文書・CI・同期サーバーだけの変更では撮らない", () => {
    for (const files of [
      ["docs/guides/ci.md", "README.md"],
      [".github/workflows/e2e-repeat.yml", "scripts/ci-scope.mjs"],
      ["apps/tasuki-sync/src/server.ts"],
      ["packages/protocol/src/index.ts"],
    ]) {
      assert.deepEqual(decideScreens(files, targets), { screens: false, apps: [] }, files.join(","));
    }
  });

  test("アプリの置き場に触れたら、そのアプリだけを撮る（並びは表の順）", () => {
    assert.deepEqual(decideScreens(["apps/roulette-web/src/App.tsx"], targets), { screens: true, apps: ["roulette"] });
    assert.deepEqual(
      decideScreens(["packages/poker-core/src/a.ts", "apps/timer-web/src/b.css", "apps/timer-web/src/c.tsx"], targets),
      { screens: true, apps: ["timer", "poker"] },
    );
  });

  test("共有の置き場（ui など）に触れたら、全アプリを撮る", () => {
    assert.deepEqual(decideScreens(["packages/ui/src/tokens/space.css"], targets), { screens: true, apps: ALL });
    assert.deepEqual(decideScreens(["packages/web-kit/src/x.ts", "apps/landing/src/y.ts"], targets), { screens: true, apps: ALL });
  });

  test("撮影の仕組み（e2e/screenshots/）の変更は、全アプリを撮って確かめる", () => {
    assert.deepEqual(decideScreens(["e2e/screenshots/openers.ts"], targets), { screens: true, apps: ALL });
  });

  test("撮り方・まとめ方の仕組みの変更（設定・補助・まとめのスクリプト・ci.yml）は、全アプリを撮って確かめる", () => {
    for (const f of [
      "e2e/playwright.screenshots.config.ts",
      "e2e/package.json",
      "e2e/support/poker.ts",
      "e2e/harness/paths.ts",
      "scripts/summarize-screens.mjs",
      "scripts/lib/ci-screens.mjs",
      ".github/workflows/ci.yml",
    ]) {
      assert.deepEqual(decideScreens([f], targets), { screens: true, apps: ALL }, f);
    }
  });

  test("表に無いアプリ（apps/ の新顔）は、全アプリを撮る側へ倒す", () => {
    assert.deepEqual(decideScreens(["apps/new-web/src/App.tsx"], targets), { screens: true, apps: ALL });
  });

  test("試験と文書だけの変更は、アプリの置き場でも撮らない", () => {
    for (const f of [
      "apps/roulette-web/src/App.test.tsx",
      "packages/dice-core/src/roll.spec.ts",
      "apps/vote-web/tests/x.ts",
      "apps/vote-web/README.md",
    ]) {
      assert.deepEqual(decideScreens([f], targets), { screens: false, apps: [] }, f);
    }
  });

  test("試験と一緒でも、画面のファイルが混ざれば撮る", () => {
    assert.deepEqual(decideScreens(["apps/dice-web/src/a.test.ts", "apps/dice-web/src/a.tsx"], targets), { screens: true, apps: ["dice"] });
  });

  test("変更の一覧が空・配列でないときは、全アプリを撮る側へ倒す（fail-open）", () => {
    assert.deepEqual(decideScreens([], targets), { screens: true, apps: ALL });
    assert.deepEqual(decideScreens(undefined, targets), { screens: true, apps: ALL });
  });
});

describe("formatScreenOutputs", () => {
  test("GITHUB_OUTPUT の形（screens と apps）", () => {
    assert.equal(formatScreenOutputs({ screens: true, apps: ["timer", "poker"] }), "screens=true\nscreen_apps=timer,poker\n");
    assert.equal(formatScreenOutputs({ screens: false, apps: [] }), "screens=false\nscreen_apps=\n");
  });
});

describe("表（e2e/screenshots/targets.json）", () => {
  test("apps/ の全ディレクトリが表にある（同期サーバーだけは画面が無いので notScreens）", () => {
    const dirs = fs.readdirSync(new URL("../apps/", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `apps/${d.name}/`);
    const known = new Set([...targets.apps.flatMap((a) => a.paths.filter((p) => p.startsWith("apps/"))), ...targets.notScreens]);
    assert.ok(dirs.length >= 10, `apps/ の読み違いの疑い（${dirs.length}）`);
    assert.deepEqual(dirs.filter((d) => !known.has(d)), []);
  });

  test("表の置き場は実在し、アプリの名前は重ならない", () => {
    for (const p of [...targets.apps.flatMap((a) => a.paths), ...targets.shared]) {
      assert.ok(fs.existsSync(new URL(`../${p}`, import.meta.url)), `${p} がありません`);
    }
    assert.equal(new Set(ALL).size, ALL.length);
  });
});
