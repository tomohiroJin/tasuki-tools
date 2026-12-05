# dice（ダイス）固有の運用メモ

共通の手順は [`../README.md`](../README.md) を参照。

> **まだ配っていない**（`deploy/README.md` の「アプリ一覧」では「未公開」）。以下は配る前に書いた手順で、配った後の記録の PR で実際の結果を足す。

## 配る時機（#725）

入力・結果・3D・外回りの 4 本（と土台）が揃って**ダイスが完成してから、利用者が 1 回で配る**（利用者の決め・2026-12-05）。
それまでのほかの道具の配布では `/dice/` を配らない。

⚠ **3 つの注意**

- **`pnpm e2e:prod` には、ダイスの `@core` が入っている**（`e2e/specs/dice.spec.ts`・`e2e/specs/dice-hub.spec.ts` の 1 つ目）。
  ダイスを配る前の配布で本番に `e2e:prod` を当てると、`/dice/` がまだ無いので落ちる。ほかの道具の配布では、dice の落ちを見分けて読む
- **同期サーバーと画面を同じ回に配る。** 3D の PR が、転がる時間の式（`packages/dice-core` の `rollDurationMs` など）を直す。
  同期サーバーが決める時間と、画面が描く時間がずれると、止まる前に出目が出る・止まってから出目が出るまで待つ形になる
- **Caddy の断片 `caddy/85-dice.conf` の置き忘れ。** 置き忘れると `/dice/` は包括フォールバック（玄関）に吸われ、状態コードは 200 のまま。
  置く作業（設置・検証・再読込）は root が要るので、**利用者が流す**

## 配布の手順（#725）

### 順序

**同期サーバー（timer の配布）が先、画面が後。** wire の決め（[`docs/adr/0026`](../../docs/adr/0026-facilitator-roulette.md)）に従う。
断片を置いてから dice の配布までは、続けて流す（空の web root を指す窓を短くする）。

| # | やること | なぜこの位置か |
|---|---|---|
| 1 | timer の配布（同期サーバーが入れ替わる） | 新しい同期サーバーが `?tool=dice` を受けられるようにする（古い同期サーバーは `dice` を知らず、接続を拒む）。wire が増える。接続が 0 本の時間帯に行う（ルームがすべて消える） |
| 2 | 初回の用意（下）で web root を作り、`caddy/85-dice.conf` を設置して検証・再読込する（[`../caddy/README.md`](../caddy/README.md) の「設置」） | **置き忘れると `/dice/` は包括フォールバック（玄関）に吸われ、小道具を押しても玄関が描き直されるだけになる** |
| 3 | dice の配布 | 2 から間を空けずに流す |
| 4 | main 側に未配布の変更がある静的アプリの配布 | `packages/web-kit` の `TOOL_DESTINATIONS` に dice が増えるので、**呼びかけの知らせを持つ全部の道具の画面が対象**。配る直前に `git log --oneline <最後のタグ>..HEAD -- 'apps/*-web' packages/ui packages/invite-ui packages/web-kit` で数える |
| 5 | landing の配布 | 玄関の小道具と、在席の表示の名前（「Dice にいます」）が出る。静的の最後に回す |
| 6 | 動作確認（下） | `pnpm verify:prod` で確かめるなら、先に `deploy/README.md` の「アプリ一覧」の dice を手元で「公開中」に直す（直さないと dice を飛ばしたまま exit 0 になる）。`pnpm verify:prod --e2e` は 5 まで配り終えてから |

`verify:prod` は、`index.html` に載らない遅延読み込みの塊（3D）も、手元の `dist/assets/` から引いて 200 と JavaScript の種類で返るかを見る（#725）。
**手元の `dist` を配った時のビルドのままにして流す**こと。

#### 呼びかけの行き先は wire に効かない

「全員を同じ道具へ呼ぶ」（`room.call`）の行き先に dice を足しても、wire の形は変わらない。
同期サーバーは `isKnownToolId`（`application/tool-id.ts` の `TOOL_IDS`）で綴りだけを確かめ、`dice` は土台で既に含まれる。
行き先の名前と公開パスは画面側の表（`TOOL_DESTINATIONS`）だけが持つ。

### 配布中の窓

いずれも再読込と同期サーバーの再起動で閉じる。

1. **古い landing × 新しい同期サーバー**: 名簿の `tools` に `"dice"` が載る。古い玄関は対応表に無い綴りを隠さず生のまま出すので、「dice にいます」と出る（再読込で「Dice にいます」に直る）
2. **古い道具の画面 × 新しい呼びかけ**: 古い道具の画面は `dice` を知らない。dice への呼びかけは、知らせを出さない（`packages/web-kit/src/room/room-call-notice.tsx` は、表に無い道具を何も描かない）。古い玄関の「呼ぶ道具」の欄にも dice は出ない
3. **断片を置いてから dice を配るまで**: `/dice/` が空の web root を指す。古い玄関には小道具が無いので、URL を直に打たない限り届かない
4. **古い同期サーバー × 新しい画面**: 同期サーバーを先に配ると起きない。逆順で配ると dice の接続が拒まれる

### 配った後の確認

```bash
HOST=https://<公開ドメイン>
# 断片を置き忘れても玄関が 200 を返すので、状態コードでは見分けられない。資材の接頭辞を見る
curl -s "$HOST/dice/" | grep -o '/dice/assets/' | head -1   # 1 行出れば正常
```

実機で見ること: 2 台で同じルームを開き、出目と合計が同時に出ること・ふせて振ると他方に出目が出ないこと・
3D が描けること（軽量版への切り替えも。3D の PR の「実機で確かめる項目」を指す）・玄関の小道具から入れること。

## 静的サイト

同期サーバーを持ちません。`app.env` に `STATIC_ONLY=1` を置いてあるため:

- dice の配布はビルドと転送だけを行う（バンドル・再起動は飛ばす）
- `setup.sh` は不要（systemd ユニットも sudoers も要らない）
- 用意するのは web root（`/var/www/tasuki-dice`）と Caddy 断片だけ

## 初回の用意（ホスト側・root）

```bash
# web root を DEPLOY_USER 所有で作る（転送が sudo 不要になる）
sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 755 /var/www/tasuki-dice
# 断片の設置（85-dice.conf）と、検証（caddy validate）・再読込（reload）は ../caddy/README.md の手順に従う
```

**root の作業と再読込は利用者が流す。**

## ログは揮発する

ダイスのログ（直近 50 件）は同期サーバーのメモリにだけある。**同期サーバーの再起動（timer の配布）で消える。**
配布は接続が 0 本の時間帯に行う。

## base パスに注意

公開パス `/dice/` は **`apps/dice-web/vite.config.ts` の `base`・`app.env` の `PUBLIC_PATH`・`caddy/85-dice.conf`・
`apps/landing/src/tools.ts` の `OFF_HAND_TOOLS`・`packages/web-kit/src/room/tool-destinations.ts` の 5 か所**で揃えている。
どれか 1 つでも取り残すと、白画面か 404 になる。

## CSP を変えない

3D は本番の CSP のまま動く（[`docs/adr/0039`](../../docs/adr/0039-dice.md) 決定 4）。配った後に CSP の違反がコンソールに出たら、
CSP を緩めずに 3D の作りを疑う。

## 古い資材について（確かめられていない）

配布の転送が古い `assets/` を消すかどうかは、このメモを書いた時点では確かめていない（配布のスクリプトを読んでいない）。
消すなら、配った後に古い画面を開いたままの人は 3D の塊を取れず、退避の画面（数字の盤）になる。配る前に `deploy/<app>/` の配布の流れで確かめる。
