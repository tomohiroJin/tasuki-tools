# アーキテクチャ決定記録（ADR）

このディレクトリには、TDD Mob Pro Timer の重要な設計判断を記録します。各 ADR は
Michael Nygard 形式（背景 / 決定 / 影響 / ステータス）に従い、「なぜその選択をしたか」を残します。

**このファイルは索引です。決定の中身の正本は各 ADR で、ここには写しません。**

> ADR は不変の記録です。判断が覆ったら ADR を削除せず、新しい ADR で `Superseded`（置換）します。
>
> 採択しなかった ADR も削除せず、ステータスを `Rejected` にして残します（`docs/adr/0002` の追記（2026-11-07・#561））。
>
> 決定は変えず、本文が語る現況が事実でなくなったときの直し方は、`docs/adr/0002` の追記（2026-09-09・#258）が定めます。

**採番はこのディレクトリで独立**です。参照するときは `docs/timer/adr/0001` のように
置き場ごと書いてください（採番規約の正本は `docs/adr/0002`）。
横断的な判断は [`docs/adr/`](../../adr/README.md) に置きます。

## 一覧

ステータスは各 ADR の冒頭の行の語です。備考には、追記・改定の所在と、
**横断の ADR が後継になっているもの**を書いています。

| # | タイトル | ステータス | 備考 |
|---|---|---|---|
| [0001](./0001-monorepo-shared-core.md) | モノレポ + 共有 core パッケージ | Accepted | 「更新 (2026-07-31)」の節がある |
| [0002](./0002-decider-pure-domain.md) | Decider パターンと純粋ドメイン | Accepted | 「更新」の節がある。追記（2026-11-23・#660）は 2026-11-25 に Accepted |
| [0003](./0003-server-authoritative-clock.md) | サーバー権威 ServerClock と時刻導出 | Accepted | 「影響」の中に追記（2026-08-19・#167 / #72 E4） |
| [0004](./0004-full-snapshot-sync.md) | full snapshot による状態同期（差分なし） | Accepted | |
| [0005](./0005-secret-zero-byok-problem.md) | 秘密ゼロ + BYOK + 代表生成によるお題 | Superseded by 0008 | 改定（2026-09-25・#91 PR 3）の節がある |
| [0006](./0006-result-and-boundary-validation.md) | Result 型のエラー処理と Valibot 境界検証 | Accepted | **全体の標準は [`docs/adr/0005`](../../adr/0005-result-and-boundary-validation.md) が後継**（冒頭の「昇格」の注記）。ここは timer 固有の詳細の正本。追記（2026-08-31・#209） |
| [0007](./0007-volatile-in-memory-state.md) | 揮発インメモリ状態と再起動安全 | Accepted | 本文は改定されている（冒頭のステータスの行）。追記（2026-08-17・#72 E1）の中に改定が重なっている。追記（2026-11-20・#408） |
| [0008](./0008-server-resident-ai-generation.md) | AI お題生成はサーバー常駐 `claude -p` + 合言葉解錠 | Accepted（0005 を置換） | 追記（2026-08-17・#72 E1）、追記（2026-09-08・#95 S3。中に訂正（#258））、追記（2026-09-25・#91 PR 3）、追記（2026-11-19・#459）は見出しに Accepted |
| [0009](./0009-test-conventions.md) | テストの書き方の規約（G3: 名前・構造・関心の一括是正） | Accepted | **全体の標準は [`docs/adr/0006`](../../adr/0006-test-conventions.md) が後継**（冒頭の「昇格」の注記）。ここは timer 固有の詳細と移行の記録。本文の中に追記（#168・#184） |
| [0010](./0010-design-doc-source.md) | 設計文書の正本は `docs/plans/`（`docs/superpowers/` は移行前の履歴アーカイブ） | Superseded by docs/adr/0002 | 設計文書の置き場の全体向けの宣言は [`docs/adr/0002`](../../adr/0002-document-system-three-layers.md) が後継（冒頭の「置換」の注記。ステータスの行は改定（2026-11-30・#723）で置換後の語に直した） |
| [0011](./0011-timer-break-in-aggregate.md) | 休憩を復活させ、状態を集約に置く | Accepted | 追記（2026-12-31・#938。エージェント待ちを同じく集約に置く）は見出しに Accepted |
| [0012](./0012-extension-rules-and-overtime.md) | 時間を足すルールと「交代を待つ」を集約に置く | Accepted | #742。2026-12-08 に採択。追記（2026-12-08。画面の言葉を「延長」へ戻す）も Accepted（2026-12-14） |
| [0013](./0013-mini-view-and-display-screen.md) | ミニ表示と映す画面をブラウザの API で足し、窓の部品を web-kit に置く | Accepted | #736。`docs/adr/0038` の追記（#476 第 2 段）の決定 3 を timer にも広げる。追記（2026-12-09・#768。ミニ表示にスキップを足す）も Accepted（2026-12-14）。追記（2026-12-31・#938。ミニ表示に「待ちを終える」を足す）は見出しに Accepted |

**ADR に追記を足したら、この一覧の備考にも書いてください。**
一覧の行・題・ステータスの語が ADR の実体と合っているかは、検査 `scripts/audit-adr-index.mjs` が見ます。
備考（追記の所在）は検査が見ないので、手で揃えます。
