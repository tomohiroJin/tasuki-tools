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
  {
    label: "一覧の件数の上限を 1 件超えて受ける",
    patch: "packages-topic-core--list-full-boundary.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。一覧が 31 件になり、進行タイマーへ取り込める数の前提が崩れる。",
  },
  {
    label: "ちょうど 40 字の話題を長すぎるとして拒む",
    patch: "packages-topic-core--list-title-length-boundary.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。上限ちょうどの話題が足せない。",
  },
  {
    label: "ほかの話題との重複を見ず、自分自身とだけ比べる",
    patch: "packages-topic-core--list-duplicate-allowed.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。同じ話題が 2 つ並び、投票の候補にできない。",
  },
  {
    label: "話題の番号を件数から作り、消した番号を使い回す",
    patch: "packages-topic-core--list-id-reused.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。古い画面の「消す」が、後から足した別の話題に当たる。",
  },
  {
    label: "1 行だけの貼り付けでも箇条書きの印を落とす",
    patch: "packages-topic-core--list-single-line-marker-stripped.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。打った 1 件の字が勝手に削れる。",
  },
  {
    label: "後ろに空白の無い記号や番号も印として落とす",
    patch: "packages-topic-core--list-marker-without-space.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。「3.5 の話」「-1 の扱い」が削れる。",
  },
  {
    label: "list の無い topic フレームを契約違反にする",
    patch: "packages-topic-core--list-frame-requires-list.patch",
    pkg: "packages/topic-core",
    tests: ["tests/schemas.test.ts"],
    note: "#448。新しい画面が古い同期サーバーのお題を読めない。",
  },
  {
    label: "1 桁の番号の印だけを落とす",
    patch: "packages-topic-core--list-marker-single-digit.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。番号つきの一覧を貼ると、10 件目から番号が話題に残る。",
  },
  {
    label: "話題を場に出しても「出した」を付けない",
    patch: "packages-topic-core--list-raise-unmarked.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。もう話した話題が分からなくなる。",
  },
  {
    label: "場に出ている話題を直しても、場のお題の題を変えない",
    patch: "packages-topic-core--list-edit-leaves-stage.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。直した話題が場に出ていないことになり、全員の画面の題が古いまま残る。",
  },
  {
    label: "直し始めた後にほかの人が直した題を、そのまま上書きする",
    patch: "packages-topic-core--list-edit-overwrites.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。先の直しが黙って消える。",
  },
  {
    label: "場に出ている話題をもう一度掲げると、本文が消える",
    patch: "packages-topic-core--list-raise-wipes-body.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。書き足した本文が全員の画面から消える。",
  },
  {
    label: "全部消すが、同時に足された話題まで知らせずに消す",
    patch: "packages-topic-core--list-clear-takes-unseen.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#448。PR #930 のコードレビュー。",
  },
  {
    label: "順を戻すとき、候補に無かった話題の前の票数を残す",
    patch: "packages-topic-core--apply-order-keeps-old-votes.patch",
    pkg: "packages/topic-core",
    tests: ["tests/apply-list-order.test.ts"],
    note: "#423。今回の投票に無い話題に、古い票数が付いて見える。",
  },
  {
    label: "戻す話題がすべて消えていても、前の票数を外す",
    patch: "packages-topic-core--apply-order-clears-when-gone.patch",
    pkg: "packages/topic-core",
    tests: ["tests/apply-list-order.test.ts"],
    note: "#423。何も戻せないのに一覧が変わる。",
  },
  {
    label: "順を戻すと、後から足した話題を消す",
    patch: "packages-topic-core--apply-order-drops-rest.patch",
    pkg: "packages/topic-core",
    tests: ["tests/apply-list-order.test.ts"],
    note: "#423。投票の後に足した話題が失われる。",
  },
  {
    label: "番号で見つからない候補を、題で探さない",
    patch: "packages-topic-core--apply-order-no-title-match.patch",
    pkg: "packages/topic-core",
    tests: ["tests/apply-list-order.test.ts"],
    note: "#423。消して元に戻した話題や手で書いた候補が、黙って抜ける。",
  },
  {
    label: "番号で結ぶ分を先に決めず、題の一致で横取りする",
    patch: "packages-topic-core--apply-order-title-steals-id.patch",
    pkg: "packages/topic-core",
    tests: ["tests/apply-list-order.test.ts"],
    note: "#423。違う話題に票数と順が付く。",
  },
  {
    label: "足せない行が混じると、後の行に別の行の票数が付く",
    patch: "packages-topic-core--list-add-votes-shift.patch",
    pkg: "packages/topic-core",
    tests: ["tests/topic-list.test.ts"],
    note: "#423",
  },
];
