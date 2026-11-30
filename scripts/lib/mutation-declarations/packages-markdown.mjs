/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/markdown` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */

export const PKG_MUTATIONS = [
  {
    id: 106,
    label: "@tasuki/markdown のリンクの表示と URL の上限を外す",
    patch: "m106-markdown-link-unbounded.patch",
    pkg: "packages/markdown",
    tests: ["tests/performance.test.ts"],
    note:
      "#91 PR 3・spec §5.4（PR #311 の申し送り）。`INLINE_RE` の `{0,200}` / `{0,2000}` を `*` に戻す。" +
      "`[` を並べた本文の解析が O(N²) になる（20 万字で手元約 23 秒・上限 7 秒）。本文はサーバーが長さしか" +
      "見ずに配るので、そのルームでお題を表示する全員のタブが固まる。",
  },
  {
    id: 107,
    label: "@tasuki/markdown の改行の正規化から U+2028 / U+2029 を外し、前進の保証を消す",
    patch: "m107-markdown-line-separator.patch",
    pkg: "packages/markdown",
    tests: ["tests/blocks.test.ts"],
    note:
      "#91 PR 3・spec §5.4。m94 / m95 の引き継ぎ。**m94 / m95 と違い、無限ループにはならない**" +
      "（実測。ワーカーのメモリ切れではなくアサーションで落ち、手元で数秒）。`@tasuki/markdown` は" +
      "見出しの判定と段落の停止条件が同じ `HEADING_RE` を使うので両者が食い違わず、前進の保証は" +
      "いま到達しない（保証だけを外す変異は等価）。殺すのは「行区切りを改行と同じに扱う」ことを" +
      "見る等値のアサーションで、行区切りを含む本文が 1 行の段落として解析されるため赤になる。",
  },
  {
    id: 280,
    label: "@tasuki/markdown が文の無いタスクの項目もタスクにする",
    patch: "m280-markdown-task-empty-text.patch",
    pkg: "packages/markdown",
    tests: ["tests/blocks.test.ts"],
    note: "#315 PR 1・spec D2・NFR-002。**対応表より後に足した変異。** 280〜289 は #315 に割り当てた（267〜269 は #402 のために、270〜279 は #405 のために空けてある）。印の後が空白だけの項目が名前の無いチェックボックスになる。",
  },
  {
    id: 281,
    label: "@tasuki/markdown が [X] をチェック済みにしない",
    patch: "m281-markdown-task-upper-x.patch",
    pkg: "packages/markdown",
    tests: ["tests/blocks.test.ts"],
    note: "#315 PR 1・spec D2・FR-002。**対応表より後に足した変異。** 280〜289 は #315 に割り当てた。GitHub と同じ `- [X]` が「[X] 文」という文のまま出る。",
  },
];
