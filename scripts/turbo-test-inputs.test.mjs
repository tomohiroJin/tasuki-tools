/**
 * `turbo.json` の `test` 系タスクの入力を見る自己テスト（`docs/adr/0017` の追記（2026-11-14・#599）決まり 3）。
 *
 * 決まり: `test`・`test:unit` と、個別に定義した `<パッケージ>#test`・`<パッケージ>#test:unit` は、`inputs` に
 * `$TURBO_DEFAULT$`・`packages/ui/src/tokens/fonts.css`・`packages/test-css/src/**` を必ず持つ
 * （パッケージの外で試験が読むファイルを、キャッシュの鍵に入れるため）。
 * `package#task` は基底を継承しないので、個別の定義にも要る。足し忘れた 1 つを、ここで止める。
 * 比べるのは「基準の入力をすべて含む」こと。1 つのタスクだけに入力を足すのは正当なので、完全一致にはしない。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TURBO = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "turbo.json"), "utf8"));

/** `test` 系のタスクが必ず含む入力。 */
export const REQUIRED_TEST_INPUTS = [
  "$TURBO_DEFAULT$",
  "$TURBO_ROOT$/packages/ui/src/tokens/fonts.css",
  "$TURBO_ROOT$/packages/test-css/src/**",
];

/** `test` 系のタスク（`test`・`test:unit` と、`<パッケージ>#` 付きのそれ）の名前。`@tasuki/e2e#test` は除く。 */
export function testTaskNames(tasks) {
  return Object.keys(tasks).filter((name) => {
    if (name === "@tasuki/e2e#test") return false;
    const task = name.includes("#") ? name.slice(name.indexOf("#") + 1) : name;
    return task === "test" || task === "test:unit";
  });
}

/** 基準の入力で欠けているもの。 */
export function missingInputs(inputs) {
  return REQUIRED_TEST_INPUTS.filter((i) => !(inputs ?? []).includes(i));
}

/**
 * 単体（`test`・`test:unit` と `<パッケージ>#` 付きのそれ。e2e の単体も含む）は turbo の cache を使わない。
 *
 * 試験はパッケージの外のファイル（他のアプリの CSS・同期サーバーの src・`vite.config.ts`・`deploy/` の Caddy の断片など）を
 * いろいろな書き方で読む。inputs を宣言して鍵に入れる方式は、書き方を拾い損ねるたびに穴が開いた
 * （2026-12-12: `packages/ui` の単体が `apps/landing` の CSS を読んでいたのに入力に無く、手元は古い緑・CI は赤。
 * 読み方を正規表現で拾う検査も試したが、敵対的レビューで別名の関数・`join` で分ける形・`deploy/` の 3 つの穴が見つかった）。
 * 単体は cache なしでも 1〜2 分で終わるので、鍵の正しさに頼らず毎回流す。`package#task` は基底を継承しないので、個別の定義にも要る。
 */
export function cachedTestTasks(tasks) {
  return Object.keys(tasks).filter((name) => {
    const task = name.includes("#") ? name.slice(name.indexOf("#") + 1) : name;
    return (task === "test" || task === "test:unit") && tasks[name].cache !== false;
  });
}

test("単体のタスクはすべて cache: false（外のファイルを読む試験が、手元で古い緑を再生しない）", () => {
  assert.deepEqual(cachedTestTasks(TURBO.tasks), []);
});

test("cachedTestTasks は cache: false でない単体のタスクを拾い、ほかのタスクは拾わない", () => {
  assert.deepEqual(
    cachedTestTasks({
      test: { cache: false },
      "test:unit": {},
      "@tasuki/a#test": { cache: true },
      "@tasuki/e2e#test": { cache: false },
      "@tasuki/b#test:watch": {},
      lint: {},
    }),
    ["test:unit", "@tasuki/a#test"],
  );
});

test("入力に足した fonts.css と test-css/src が実在する（相対パスが空振りしない）", () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, "packages/ui/src/tokens/fonts.css")), true);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, "packages/test-css/src")), true);
});

test("test 系のタスクがすべて、基準の入力を含む", () => {
  const names = testTaskNames(TURBO.tasks);
  assert.ok(names.includes("test") && names.includes("test:unit"), "基底の test・test:unit が無い");
  assert.ok(names.length >= 8, `個別の <パッケージ>#test が見つかりません: ${names.join(", ")}`);
  for (const name of names) {
    assert.deepEqual(missingInputs(TURBO.tasks[name].inputs), [], `${name} の inputs に足りない入力`);
  }
});

test("基準に加えて入力を足したタスクは通り、基準が欠けたら赤になる", () => {
  assert.deepEqual(missingInputs([...REQUIRED_TEST_INPUTS, "$TURBO_ROOT$/extra"]), []);
  assert.deepEqual(missingInputs(REQUIRED_TEST_INPUTS.slice(1)), [REQUIRED_TEST_INPUTS[0]]);
  assert.deepEqual(missingInputs(undefined), REQUIRED_TEST_INPUTS);
});

test("testTaskNames は test・test:unit と <パッケージ># 付きのそれを拾い、e2e の test は拾わない", () => {
  assert.deepEqual(
    testTaskNames({
      test: {},
      "test:unit": {},
      "@tasuki/e2e#test": {},
      "@tasuki/a#test": {},
      "@tasuki/b#test:unit": {},
      "@tasuki/c#test:watch": {},
      lint: {},
    }),
    ["test", "test:unit", "@tasuki/a#test", "@tasuki/b#test:unit"],
  );
});
