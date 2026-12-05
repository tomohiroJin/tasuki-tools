# ADR-0018: 入口を LP に一本化し、URL 体系を揃える

- **ステータス**: Accepted（2026-09-06）
- **関連**: [#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) /
  [設計正本](../superpowers/specs/2026-09-06-shared-identity-and-rooms-design.md) /
  [`docs/timer/adr/0007`](../timer/adr/0007-volatile-in-memory-state.md)（揮発インメモリ状態）

## 背景

ルームの作成と名乗りの画面が 3 つある（timer の `Setup` / `Join`、poker の
`TopPage` / `NameForm`）。ツールを足すたびに増える。

`deploy/timer/caddy/40-timer-legacy-room.conf` は「`/` かつ `?room=` が付いていたら
`/timer/` へ 301」する救済断片である。これは本 ADR が定める参加用 URL と**完全に同じ形**であり、
両立しない。

## 決定

### 決定 1: 入口は LP のみ

ルームの作成と名乗りは LP でだけ行う（**MUST**）。ツール側は名乗りの画面を持たない
（**MUST NOT**）。ルームコードを伴わずにツールの URL が開かれた場合は LP へ送る。

### 決定 2: URL 体系

| 経路 | URL |
|---|---|
| 参加用 URL（配るもの） | `/?room=CODE` |
| タイマー | `/timer/?room=CODE` |
| ポーカー | `/poker/?room=CODE` |
| お題ツール（#91 で追加。末尾の改定節） | `/topic/?room=CODE` |
| 選択画面へ戻る | `/?room=CODE` |

パス方式（`/poker/room/<id>`）は使わない（**MUST NOT**）。ルームコードには日本語が
入りうるため、符号化をクエリに任せる。

### 決定 3: WebSocket の入口は `/ws` 1 つ

`/timer/ws` と `/poker/ws` は移行期間だけ受け付け、移行完了時に撤去する（**MUST**）。

### 決定 4: 旧救済断片を撤去する

`40-timer-legacy-room.conf` を削除する。**削除は、新しい参加用 URL を配り始める変更と
同じ PR で行う**（**MUST**）。先に消すと旧リンクの救済だけが失われ、後で消すと新しい
招待リンクがタイマーへ飛ばされる期間ができる。

救済の実質的価値が失われている根拠: ルームは揮発インメモリ（`docs/timer/adr/0007`）で
あり、救済対象のリンクが指すルームはとうに存在しない。

## 影響

- LP が同期クライアントになる。静的 SPA ではなくなる
- `apps/poker-web/src/router.ts` が `?room=` を解するようになる
- Caddy 断片が 1 本増え（`/ws`）、**2 本減る**（`10-timer-ws.conf`・旧救済 `40-timer-legacy-room.conf`）。`/poker/ws` は `20-poker.conf` 内の `handle` ブロックとして落とす
- 旧リンク `/?room=CODE` は LP に着地し、そのルームが在れば入れる（救済より良い挙動になる）

## 改定（2026-09-25・#91 PR 3）

決定 2 の URL の表に **お題ツール `/topic/?room=CODE`** の行を足した。
[#91](https://github.com/tomohiroJin/tasuki-tools/issues/91) で玄関に 3 枚目の札（お題ツール・`apps/topic-web`）が
加わったためである（[`docs/adr/0021`](./0021-topic-as-shared-context.md)）。本文が URL 体系の現況を記述しているので、
[`docs/adr/0002`](./0002-document-system-three-layers.md) の「追記（2026-09-09・#258）」に従い改定節つきで直した。

**決定 1〜4 はそのまま当てはまる。** お題ツールも名乗りの画面を持たず（決定 1）、ルームコードを伴わずに開かれたら
玄関へ送る。パス方式を使わない（決定 2）。WebSocket の入口は `/ws` の 1 本で、お題ツールはクエリ `?tool=topic` で
宣言する（決定 3）。配信断片は `deploy/topic/caddy/40-topic.conf` である
（撤去済みの旧 `40-timer-legacy-room.conf` とは番号が同じだけの別物）。


## 追記（2026-11-19・#638） — 合言葉の設定を玄関へ移し、道具から送り返された人を通ったら戻す（Accepted）

決定 1（入口は LP のみ。名乗りと合言葉の入力は玄関に 1 つ）の続きとして、[#638](https://github.com/tomohiroJin/tasuki-tools/issues/638) で次を足した。**決定 1〜4 は覆さない。**

- **設定の口は玄関のルームの画面（選択画面）に置く**。作成画面には置かない（作るときの欄を増やさない）。コマンドはハブのものである（`docs/adr/0011` の同日の追記）
- **道具から玄関へ送るとき、元の道具を `?from=<道具の ID>` で運ぶ**（`@tasuki/room-core` の `RETURN_PARAM`・`roomHubPath` の第 3 引数）。
  玄関は入れたあと、その道具の同じルームへ**置き換えて**戻す（選択画面を経由しない）。復帰の組は戻る前に端末へ置くので、道具が復帰できる
  - **URL を信じて遷移しない**: 行き先は玄関の札の一覧（`TOOLS`）から引く。知らない値・外部の URL・パスを混ぜた値は戻さない
  - **退出の告知（`?left=`）を持つ人は戻さない**（外された人が入り直してまた外される往復を作らない）。`departed` の送り返しは `?from=` を運ばない
  - ルームの作成（`room.created`）は戻る理由を持たないので戻さない
- `?from=` つきで玄関へ送るのは、次の 2 つの場面である。
  - **復帰の組が無いとき**: 6 つの道具（timer・poker・topic・roulette・agenda・checkin）すべて
  - **合言葉の失敗（`PASSPHRASE_REQUIRED`・`PASSPHRASE_MISMATCH`）**: topic・roulette・agenda・checkin だけ。
    timer と poker は、復帰の組で入り直して合言葉を求められても玄関へは送らず、帯にエラーを出すだけである（timer は `error-action.ts` で一時的なエラーとして、poker は `useSync.ts` で帯に）

## 追記（2026-11-26・#476） — 端末の記録を見るだけの画面は、ルームコードが無くても開く（Accepted）

> 冒頭のステータスは、この追記より前の決定を指す。この追記は利用者が採択した（Accepted・2026-11-27）。

決定 1 の「ルームコードを伴わずにツールの URL が開かれた場合は LP へ送る」には、記録の無いまま例外が 1 つあった。
timer の `?view=history`（端末の完成記録を見る画面）は `?room=` の有無を問わず開き、接続しない（`apps/timer-web/src/sync/use-timer-entry.ts`）。
#476 で、うちわけの `?view=saved`（端末に残した記録を見る画面）が 2 つ目の例外になるので、例外の条件を書いておく。

- **例外にしてよいのは、端末に残した記録を見るだけの画面である。** ルームに接続しない（`room.join` を送らない。見ているだけの人を名簿に載せない）・名乗りの画面を持たない（決定 1 の MUST NOT は変わらない）・サーバーへ何も送らない
- **該当する画面**: timer の `?view=history`・うちわけの `?view=saved`・進行タイマー（agenda）・ルーレット（roulette）・Check-in Cards（checkin）の `?view=history`（#671・2026-11-29 に足した。条件は同じ）
- 経路の判定は、ルームの経路（`packages/room-core/src/room-route.ts` の `parseRoomRoute`）より前で、その画面の `view=` を見る
- ルームに接続する画面（映す画面〈うちわけの `?view=display`〉を含む）は、今までどおりルームコードが無ければ LP へ送る

## 追記（2026-12-05・#725） — ダイスの公開パスと接続の種類を足し、玄関の札には並べない（Accepted）

> この追記は [`docs/adr/0039`](./0039-dice.md) と一緒に採択した（2026-12-05）。

[#725](https://github.com/tomohiroJin/tasuki-tools/issues/725) で、ダイスの公開パス `/dice/`（`apps/dice-web`・base `/dice/`）と接続の種類 `?tool=dice` を足す。
決定 2 の URL の体系（道具ごとの `/<道具>/`・同期は `/ws` の 1 本・道具はクエリ `?tool=` で宣言する）にそのまま従い、決定 1〜4 は覆さない。

- **玄関の札の一覧（`apps/landing/src/tools.ts` の `TOOLS`）には入れない。** 札は会議の中で役目を持つ機能で、ダイスは役目を持たない道具そのものなので、
  札の脇の小道具として出す予定である（玄関の小道具・在席の名前の引き方・「全員を同じ道具へ呼ぶ」の行き先は、外回りの PR が足す。**この追記の時点では足していない**）
- 決定 1 の「ルームコードを伴わずに道具の URL が開かれた場合は LP へ送る」は、ダイスにもそのまま当てはまる。端末の記録を見るだけの画面は、第 1 段では持たない
- dev では、玄関の dev サーバーが `/dice` を `5181` へ転送する（`apps/landing/vite.config.ts`）。本番の断片は `deploy/dice/caddy/85-dice.conf`（新しい断片なので、置き忘れると `/dice/` は玄関に吸われる）

## 追記（2026-12-05・#725 の 2） — 玄関から戻す先の許可の一覧を、札に載せない道具へ広げる（Proposed）

> この追記は採択を待つ案である。**Proposed のあいだは決定でない。採択するのは人。**

- **背景**: #638 の追記は、戻す行き先を玄関の札の一覧（`TOOLS`）から引くと決めた。#725 の追記でダイスは札に並べないと決めたので、そのままでは
  `/dice/?room=<コード>` を直接開いて玄関へ送られた人が、名乗ったあとダイスへ戻れない（PR #727 の `/code-review` で見つかった）
- **決定の案**: 戻す行き先の許可の一覧を、**玄関の札（`TOOLS`）＋札に載せない道具**（`apps/landing/src/tools.ts` の `OFF_HAND_TOOLS`。いまはダイスだけ）に広げる。
  これは #638 の追記の「札の一覧から引く」を広げる変更である
- **変えないこと**: URL の値をそのまま行き先にしない（許可の一覧から引く）。`?left=` を持つ人は戻さない。サーバーが確かめたコードで作る。
  札の一覧・在席の表示・「記録を見る」には載せない
- **実装との関係**: PR #727 はこの案のとおりに実装している（利用者が 2026-12-05 に「直してほしい」と指示した）。採択されなければ、実装を人の決めた形に合わせて直す
- **拠り所**: 設計 [`docs/superpowers/specs/2026-12-04-dice-design.md`](../superpowers/specs/2026-12-04-dice-design.md) §5（「札に無いダイスでも戻れる」）
