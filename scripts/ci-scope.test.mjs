import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { decideScope, parseDiffOutput, formatOutputs, buildOutputs, decideScreensOrAll } from "./ci-scope.mjs";

describe("decideScope", () => {
  test("文書だけの変更では code が false", () => {
    // Given
    const files = ["docs/adr/0009-ci-scope-and-checks.md", "README.md"];
    // When / Then
    assert.deepEqual(decideScope(files), { code: false });
  });

  test("コードが 1 行でも混ざれば code は true", () => {
    // Given
    const files = ["docs/README.md", "packages/timer-core/src/evolve.ts"];
    // When / Then
    assert.equal(decideScope(files).code, true);
  });

  test("依存の変更も code として走らせる", () => {
    // Given: 依存だけを変える PR（Renovate の PR がこの形）
    // When / Then
    assert.deepEqual(decideScope(["pnpm-lock.yaml"]), { code: true });
    assert.deepEqual(decideScope(["pnpm-workspace.yaml"]), { code: true });
    assert.deepEqual(decideScope(["apps/timer-web/package.json"]), { code: true });
  });

  test("未知の拡張子は走らせる側へ倒す", () => {
    // Given: 分類の付かないファイル
    // When / Then
    assert.equal(decideScope(["foo.txt"]).code, true);
    assert.equal(decideScope([".github/workflows/ci.yml"]).code, true);
    assert.equal(decideScope(["turbo.json"]).code, true);
  });

  test("差分が空なら全部走らせる（fail-open）", () => {
    assert.deepEqual(decideScope([]), { code: true });
  });

  test("配列でない入力でも全部走らせる（fail-open）", () => {
    assert.deepEqual(decideScope(null), { code: true });
    assert.deepEqual(decideScope(undefined), { code: true });
  });
});

describe("parseDiffOutput", () => {
  test("改行区切りを配列にし、空行を落とす", () => {
    // Given: git diff --name-only の出力（末尾に改行）
    const stdout = "docs/a.md\npackages/timer-core/src/evolve.ts\n\n";
    // When / Then
    assert.deepEqual(parseDiffOutput(stdout), ["docs/a.md", "packages/timer-core/src/evolve.ts"]);
  });

  test("空の出力は空配列", () => {
    assert.deepEqual(parseDiffOutput(""), []);
    assert.deepEqual(parseDiffOutput("\n"), []);
  });
});

describe("formatOutputs", () => {
  test("GITHUB_OUTPUT の形式で書き出す", () => {
    // Given
    const scope = { code: false };
    // When / Then
    assert.equal(formatOutputs(scope), "code=false\n");
  });
});

describe("画面の判定が壊れても、code の出力は変わらない（#806）", () => {
  const broken = () => {
    throw new Error("表が壊れています");
  };

  test("表が読めないときは全アプリを撮る側へ倒す（apps が空＝全アプリ）", () => {
    assert.deepEqual(decideScreensOrAll(["apps/dice-web/src/a.tsx"], broken), { screens: true, apps: [] });
  });

  test("code の行は、表が正しいときと壊れているときで同じ", () => {
    for (const files of [["docs/a.md"], ["scripts/x.mjs"], ["apps/dice-web/src/a.tsx"]]) {
      const scope = decideScope(files);
      const ok = buildOutputs(scope, files);
      const ng = buildOutputs(scope, files, broken);
      assert.equal(ng.split("\n")[0], ok.split("\n")[0], files.join(","));
      assert.equal(ng, `code=${scope.code}\nscreens=true\nscreen_apps=\n`);
    }
  });

  test("読めても形が壊れた表（apps が無い）で判定が落ちる場合も同じ", () => {
    const files = ["docs/a.md"];
    assert.equal(buildOutputs({ code: false }, files, () => ({})), "code=false\nscreens=true\nscreen_apps=\n");
  });
});
