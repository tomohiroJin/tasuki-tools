# アーキテクチャ決定記録（poker）

このディレクトリには、`apps/poker-web` / poker の同期サーバー / `packages/poker-core` に
閉じた設計判断を記録します。各 ADR は Michael Nygard 形式（背景 / 決定 / 影響 /
ステータス）に従い、「なぜその選択をしたか」を残します。

**このファイルは索引です。決定の中身の正本は各 ADR で、ここには写しません。**

> ADR は不変の記録です。判断が覆ったら ADR を削除せず、新しい ADR で `Superseded`（置換）します。
>
> 採択しなかった ADR も削除せず、ステータスを `Rejected` にして残します（`docs/adr/0002` の追記（2026-11-07・#561））。
>
> 決定は変えず、本文が語る現況が事実でなくなったときの直し方は、`docs/adr/0002` の追記（2026-09-09・#258）が定めます。

**採番はこのディレクトリで独立**です。参照するときは `docs/poker/adr/0001` のように
置き場ごと書いてください（採番規約の正本は `docs/adr/0002`）。
横断的な判断は [`docs/adr/`](../../adr/README.md) に置きます。

## 一覧

ステータスは各 ADR の冒頭の行のものです。備考には、追記の所在を書いています。

| # | タイトル | ステータス | 備考 |
|---|---|---|---|
| [0001](./0001-poker-domain-direct-transition.md) | poker のドメインは直接遷移関数 ＋ Result を採る | Accepted | 追記（2026-09-10・#95 S4a）がある（根拠が名指しする関数の現況） |
| [0002](./0002-discarded-frame-disclosure.md) | 契約に合わないサーバーメッセージを捨てたことを利用者へ伝える | Accepted | |
| [0003](./0003-error-frame-forward-compatibility.md) | サーバー→クライアントの `error` フレームを前方互換にする | Accepted | |
| [0004](./0004-server-frame-forward-compatibility.md) | `joined` / `room-state` も前方互換にする | Accepted | |

**ADR に追記を足したら、この一覧の備考にも書いてください。**
一覧の行・題・ステータスの語が ADR の実体と合っているかは、検査 `scripts/audit-adr-index.mjs` が見ます。
備考（追記の所在）は検査が見ないので、手で揃えます。
