/**
 * audit-adr-index.mjs の配線（#723）: main が実物の索引と ADR を読み、判定を呼び、0 件と宣言のずれで落ちること。
 *
 * 純粋関数の自己テスト（`audit-adr-index.test.mjs`）だけでは、main が置き場を列挙しなくなった・判定の結果を捨てた状態を検知できない。
 * 入口の複製を書き換えて、実物のリポジトリに対して起動する（補助は `lib/script-copy-harness.mjs`）。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createScriptCopyHarness, assertBrokenBy } from "./lib/script-copy-harness.mjs";

const SCRIPT = "audit-adr-index.mjs";
const { runScriptCopy } = createScriptCopyHarness(".wiring-adrindex-");

/** 1 か所を書き換えた複製を走らせる。壊す対象が実装に 1 つだけ在り、書き換えで消えたことを先に確かめる。 */
function runBroken(from, to, label) {
  const r = runScriptCopy(SCRIPT, (s) => s.replace(from, to));
  assertBrokenBy(SCRIPT, r.source, from, label);
  return r;
}

describe("配線: scripts/audit-adr-index.mjs（#723）", () => {
  test("対照実行: 書き換えない複製は、実物のリポジトリに対して exit 0 で走査量を出す", () => {
    // Given / When（恒等関数なので対照実行）
    const r = runScriptCopy(SCRIPT, (s) => s);
    // Then
    assert.equal(r.status, 0, `対照実行が緑になりません:\n${r.stdout}${r.stderr}`);
    assert.match(
      r.stdout,
      /\[audit-adr-index\] 走査対象: 置き場 3 件 \/ docs\/adr ADR \d+ 件・一覧の行 \d+ 件・地図のリンク \d+ 本・追記の見出し \d+ 件・追記の索引の行 \d+ 件（節 \d+ 件） \/ docs\/timer\/adr ADR \d+ 件・一覧の行 \d+ 件 \/ docs\/poker\/adr ADR \d+ 件・一覧の行 \d+ 件/,
    );
    assert.match(r.stdout, /\[audit-adr-index\] OK/);
  });

  test("置き場の宣言から 1 つ消すと、実在するが宣言に無い置き場として名指しする（新しい置き場が黙って対象外にならない）", () => {
    // Given: poker の置き場を宣言から消す
    const r = runBroken('  { dir: "docs/poker/adr", others: [INDEX_FILE], addenda: null, topicMap: false },\n', "", "置き場の宣言");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /実在するが宣言に無い:\s+docs\/poker\/adr/);
    assert.doesNotMatch(r.stdout, /\[audit-adr-index\] OK/);
  });

  test("実在しない置き場を宣言すると、宣言にあるが実在しない置き場として名指しし、0 件も報告する", () => {
    // Given: poker の置き場を、無い名前に替える
    const r = runBroken('{ dir: "docs/poker/adr",', '{ dir: "docs/no-such-app/adr",', "置き場の宣言");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /宣言にあるが実在しない: docs\/no-such-app\/adr/);
    assert.match(r.stderr, /走査対象が 0 件です（docs\/no-such-app\/adr の ADR）/);
  });

  test("ADR の列挙が空になると、置き場ごとに 0 件として落ちる（検査が丸ごと空振りする経路）", () => {
    // Given: 追跡下の列挙を、何にも当たらない pathspec に替える
    const r = runBroken('const ADR_PATHSPECS = ["docs/adr/*.md", "docs/*/adr/*.md"];', 'const ADR_PATHSPECS = ["docs/adr/*.md-does-not-exist"];', "列挙の pathspec");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /走査対象が 0 件です（docs\/adr の ADR）/);
    assert.match(r.stderr, /走査対象が 0 件です（docs\/adr の追記の見出し）/);
    assert.match(r.stderr, /走査対象が 0 件です（docs\/timer\/adr の ADR）/);
  });

  test("一覧の表を読めなくなると、3 つの置き場とも名指しで落ちる（main が実物の README を読んでいる）", () => {
    // Given: 見出しの行の形を、実物に無い形へ
    const r = runBroken('c[1] === "タイトル"', 'c[1] === "題名"', "一覧の表の見出しの形");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    for (const dir of ["docs/adr", "docs/timer/adr", "docs/poker/adr"]) {
      assert.ok(r.stderr.includes(`${dir}/README.md: 一覧の表（見出しの行が「| # | タイトル | ステータス | …」）が見つかりません`), `${dir} を名指ししていません:\n${r.stderr}`);
      assert.ok(r.stderr.includes(`走査対象が 0 件です（${dir}/README.md の一覧の行）`), `${dir} の 0 件を報告していません:\n${r.stderr}`);
    }
  });

  test("地図の見出しの名前を取り違えると落ちる（main が実物の地図を見ている）", () => {
    // Given
    const r = runBroken('const TOPIC_MAP_HEADING = "主題別の地図";', 'const TOPIC_MAP_HEADING = "主題から探す";', "地図の見出し");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /docs\/adr\/README\.md: 「## 主題から探す」の見出しがありません/);
    assert.match(r.stderr, /走査対象が 0 件です（docs\/adr\/README\.md の「主題から探す」のリンク）/);
  });

  test("追記の見出しの型を広げると、索引に無い実物の見出しを名指しする（main が実物の ADR と追記の索引を突き合わせている）", () => {
    // Given: 「背景」で始まる見出しも追記として数える（実物の索引には載っていない）
    const r = runBroken("/^(追記|改定|実施状況|更新|却下の理由)/.test(text)", "/^(追記|改定|実施状況|更新|却下の理由|背景)/.test(text)", "追記の見出しの型");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /docs\/adr\/addenda\.md: 追記の見出しが索引にありません → 0001-design-system-scope\.md:\d+「背景」/);
  });

  test("ステータスの比べ方を壊すと、実物の一覧のステータスを読めないと名指しする（main が実物の ADR のステータスを比べている）", () => {
    // Given: Rejected を読めなくする（実物には Rejected の ADR が 1 件ある）
    const r = runBroken("(Accepted|Proposed|Rejected|Superseded)", "(Accepted|Proposed|Superseded)", "ステータスの語");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /docs\/adr\/README\.md:\d+ 一覧のステータスが読めません → 0034-scheduled-mutation-survey\.md「Rejected」/);
    assert.match(r.stderr, /docs\/adr\/0034-scheduled-mutation-survey\.md: 冒頭のステータスの行が読めません/);
  });
});
