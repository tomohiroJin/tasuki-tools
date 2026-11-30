# docs/plans — SDD 期の記録

SDD（Specification-Driven Development）期の成果物の記録です。**新しい設計文書はここへ足しません**
（置き場は [`docs/superpowers/`](../superpowers/README.md)。決まりは
[`docs/adr/0002`](../adr/0002-document-system-three-layers.md) 決定 4）。

- **入っているもの**: 機能ごとのディレクトリ（`<topic>/`）に `spec.md`（要件）・`plan.md`（設計）・`tasks.md`（作業）。
  ものによって `baseline.md`・`verification.md`・`acceptance/`・`example-maps/`・`features/` が付く。
  `archive/` は実装前の最終設計書の置き場（1 本）
- **探し方**: 一覧は `git ls-files docs/plans`。言葉からは `git grep -n '<語>' -- docs/plans`。ここに一覧は書きません
- **いつ読むか**: timer の初期の機能（ルーム・役割・再接続ほか）が、なぜその形になったかを辿るとき。
  いまの決定は ADR（[`docs/adr/`](../adr/README.md)・[`docs/timer/adr/`](../timer/adr/)）、いまの形はコードが正本
- **書き換えない**: 追記のみで、完了しても移動・改名しません（`docs/adr/0002` の追記（2026-08-16・#71））。
  当時のパス（改名前の `packages/core` ほか）が残るので、リンク検査はここのコードパスを見ません（`scripts/check-links.mjs` の `DORMANT_DOCS`）
