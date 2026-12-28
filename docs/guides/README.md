# docs/guides — ガイドの入口

ガイドは「今日どう書くか」の正本です（三層のうちの 1 つ。書き分けは
[`docs/adr/0002`](../adr/0002-document-system-three-layers.md)）。決定と根拠は ADR に、原則は憲法にあり、
ガイドはそれを指して手順・基準・例だけを持ちます。ADR の改版なしに育ててよい層です。

**ここは一覧と「いつ読むか」だけを持ちます。** 中身は各ガイドの冒頭（「このガイドの位置づけ」の節か、題の直後の説明）が正本です。
ガイドを足した・消した・割ったときは、この表を同じ変更で直します。

## 作業の流れで読むもの

| ガイド | いつ読むか |
|---|---|
| [`development.md`](./development.md) | アプリを起動する・テストを流す・道具の版が合わないとき。開発の手順の入口で、すぐ下に並ぶ分けたファイルの「どこに何があるか」の表を持つ |
| [`development-environments.md`](./development-environments.md) | 手元の Node が古い・クラウドのセッション・Codex・9p マウントの上で作業するとき |
| [`dependency-updates.md`](./dependency-updates.md) | 依存を更新する・脆弱性の勧告に気づいた・供給網の検証で止まった・Renovate の PR を扱うとき |
| [`dependency-overrides.md`](./dependency-overrides.md) | 推移依存の脆弱な版を `overrides` で塞ぐか迷ったとき・塞いだ行を消すとき |
| [`testing.md`](./testing.md) | テストや E2E を書く・ランダムな順のテストが落ちた・E2E の不安定さを測るとき |
| [`checks.md`](./checks.md) | 検査（監査・変異・リンク）が何を見るかを知りたい・検査を足す・検査が赤くなったとき |
| [`ci.md`](./ci.md) | `pnpm check:fast`・`pnpm check:full` を流す・CI のジョブと結果を読むとき |
| [`architecture.md`](./architecture.md) | コードをどの層・どのディレクトリに置くか迷ったとき。ユビキタス言語を確かめるとき・画面側の共有の部品を探すとき |
| [`security.md`](./security.md) | ログを出す・新しい値（設定・秘密・合言葉）を足す・秘密を比べるとき。レビューのチェックリストもここ |
| [`counting-and-writing.md`](./counting-and-writing.md) | 件数を言う・文書やコメントを書く前に（繰り返し踏んだ誤りの型） |
| [`procedures/`](./procedures/README.md) | 繰り返す作業（レビュー・実画面での確認・変異ほか）を始めるとき。手順書の一覧の正本は [`procedures/README.md`](./procedures/README.md) |

## 何を作るか・どう切るかを決めるとき

| ガイド | いつ読むか |
|---|---|
| [`product-positioning.md`](./product-positioning.md) | 次に作る機能を選ぶ・機能を提案する前に（利用の場・作らないもの・組み合わせで勝つ・名前の扱い） |
| [`ears-writing.md`](./ears-writing.md) | 機能系の ISSUE の「振る舞い」節を書くとき |
| [`plan-writing.md`](./plan-writing.md) | 実装計画（`docs/superpowers/plans/`）を書くとき。Constitution Check ゲートの様式 |
| [`design-doc-revision.md`](./design-doc-revision.md) | マージ済みの設計文書（`docs/superpowers/` の設計・実装計画）を直すとき |
| [`pr-granularity.md`](./pr-granularity.md) | 1 つの ISSUE を何本の PR に切るか決めるとき |

## 終えるとき

| ガイド | いつ読むか |
|---|---|
| [`definition-of-done.md`](./definition-of-done.md) | PR を出す前・マージの前に（DoD の項目の正本） |
| [`retrospective.md`](./retrospective.md) | epic・大きめの ISSUE を終えて振り返りを書くとき（置き場は [`docs/retrospectives/`](../retrospectives/README.md)） |
