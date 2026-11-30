/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/topic-core` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */

export const PKG_MUTATIONS = [
  {
    id: 76,
    label: "language の検証を許可リストから任意の非空文字列へ戻す",
    patch: "m76-topic-language-not-enumerated.patch",
    pkg: "packages/topic-core",
    tests: ["tests/schemas.test.ts"],
    note:
      "#91・E13・docs/adr/0012 D10。`language` の検証を許可リスト（v.picklist）から" +
      "任意の非空文字列（v.pipe(v.string(), v.minLength(1))）へ戻す。プロンプトへ" +
      "任意の文字列が届く——2026-08-13 に持ち出し経路が本番で成立した入口。",
  },
  {
    id: 2431,
    label: "定型の本文を組むとき、選ばれた言語を無視して JavaScript の値を差し込む",
    patch: "m2431-topic-render-ignores-language.patch",
    pkg: "packages/topic-core",
    tests: ["tests/fallback.test.ts"],
    note:
      "#634 のレビュー（PR #643 の 2 回目）。topic-render.ts の renderTopicBody。壊れると、言語を選んでも" +
      "定型のコードが JavaScript で出る（言語を選ぶ意味が無くなる。PR #643 で人が指摘した状態に戻る）。",
  },
];
