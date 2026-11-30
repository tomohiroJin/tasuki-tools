# docs/guides — ガイドの入口

ガイドは「今日どう書くか」の正本です（三層のうちの 1 つ。書き分けは
[`docs/adr/0002`](../adr/0002-document-system-three-layers.md)）。決定と根拠は ADR に、原則は憲法にあり、
ガイドはそれを指して手順・基準・例だけを持ちます。ADR の改版なしに育ててよい層です。

**ここは一覧と「いつ読むか」だけを持ちます。** 中身は各ガイドの冒頭の「このガイドの位置づけ」が正本です。
ガイドを足した・消した・割ったときは、この表を同じ変更で直します。

## 作業の流れで読むもの

| ガイド | いつ読むか |
|---|---|
| [`development.md`](./development.md) | アプリを起動する・依存を更新する・テストや検査を流す・道具の版が合わない・CI が赤いとき（起動・テスト・検査の手順の正本） |
| [`architecture.md`](./architecture.md) | コードをどの層・どのディレクトリに置くか迷ったとき。ユビキタス言語を確かめるとき |
| [`security.md`](./security.md) | ログを出す・新しい値（設定・秘密・合言葉）を足す・秘密を比べるとき。レビューのチェックリストもここ |
| [`counting-and-writing.md`](./counting-and-writing.md) | 件数を言う・文書やコメントを書く前に（繰り返し踏んだ誤りの型） |
| [`procedures/`](./procedures/README.md) | 繰り返す作業（敵対的レビュー・実画面での確認・変異・並行実装のまとめ役）を始めるとき。一覧の正本は [`procedures/README.md`](./procedures/README.md) |

## 何を作るか・どう切るかを決めるとき

| ガイド | いつ読むか |
|---|---|
| [`product-positioning.md`](./product-positioning.md) | 次に作る機能を選ぶ・機能を提案する前に（利用の場と、作らないもの） |
| [`ears-writing.md`](./ears-writing.md) | 機能系の ISSUE の「振る舞い」節を書くとき |
| [`plan-writing.md`](./plan-writing.md) | 実装計画（`docs/superpowers/plans/`）を書くとき。Constitution Check ゲートの様式 |
| [`design-doc-revision.md`](./design-doc-revision.md) | マージ済みの設計文書（`docs/superpowers/` の設計・実装計画）を直すとき |
| [`pr-granularity.md`](./pr-granularity.md) | 1 つの ISSUE を何本の PR に切るか決めるとき |

## 終えるとき

| ガイド | いつ読むか |
|---|---|
| [`definition-of-done.md`](./definition-of-done.md) | PR を出す前・マージの前に（DoD の 8 項目の正本） |
| [`retrospective.md`](./retrospective.md) | epic・大きめの ISSUE を終えて振り返りを書くとき（置き場は [`docs/retrospectives/`](../retrospectives/README.md)） |
