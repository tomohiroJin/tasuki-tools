# memo（Memo・メモ）固有の運用メモ

共通の手順は [`../README.md`](../README.md) を参照。

> **まだ配っていない**（#956）。[`../README.md`](../README.md) の「アプリ一覧」の状態は「未公開」。配ったら「公開中」へ直す。

## 配る時機

⚠ **メモを配る前に、玄関（landing）や、行き先の表（`TOOL_DESTINATIONS`）を含むほかの画面を main から配ってはいけない。**
main には Memo の札・行き先が入っている。メモより先にそれらだけを配ると、本番では次のことが起きる。

- 玄関に札「Memo」が出るが、`/memo/` がまだ無いので、押しても玄関が描き直されるだけになる（包括フォールバックに吸われる）
- 呼びかけを持つ道具の「呼ぶ道具」の欄に Memo が出る。同期サーバーが古いと `memo` を知らず、呼びかけが拒まれる

ほかの道具だけを急いで配る必要があるときは、札・行き先を含む変更を外した状態で配るかどうかを、配る前に利用者へ聞く。

## 配布の手順

**同期サーバー（timer の配布）が先、画面が後**（[`docs/adr/0026`](../../docs/adr/0026-facilitator-roulette.md)）。

| # | やること | なぜこの位置か |
|---|---|---|
| 1 | timer の配布（同期サーバーが入れ替わる） | 新しい同期サーバーが `?tool=memo` を受けられるようにする。接続が 0 本の時間帯に行う（ルームがすべて消える） |
| 2 | 初回の用意（下）で web root を作り、`caddy/89-memo.conf` を設置して検証・再読込する（[`../caddy/README.md`](../caddy/README.md) の「設置」） | 置き忘れると `/memo/` は玄関に吸われる |
| 3 | memo の配布 | 2 から間を空けずに流す |
| 4 | main 側に未配布の変更がある静的アプリの配布 | `TOOL_DESTINATIONS` に memo が増えるので、呼びかけの知らせを持つ道具の画面が対象 |
| 5 | landing の配布 | 玄関に札が出る。静的の最後に回す |
| 6 | 動作確認 | 先に [`../README.md`](../README.md) の「アプリ一覧」の memo を手元で「公開中」に直す（直さないと `verify:prod` が memo を飛ばしたまま exit 0 になる） |

### 配った後の確認

```bash
HOST=https://<公開ドメイン>
# 断片を置き忘れても玄関が 200 を返すので、状態コードでは見分けられない。資材の接頭辞を見る
curl -s "$HOST/memo/" | grep -o '/memo/assets/' | head -1   # 1 行出れば正常
```

実機で見ること: 2 台で同じルームを開き、一方が足した 1 件が両方に同じ順で出ること・日本語の変換を確定する Enter で送られないこと・
欄に書いている間に他方が足しても字とカーソルが動かないこと。

## 静的サイト

同期サーバーを持ちません。`app.env` に `STATIC_ONLY=1` を置いてあるため、配布はビルドと転送だけを行います。
`setup.sh` は不要で、用意するのは web root（`/var/www/tasuki-memo`）と Caddy 断片だけです。

## 初回の用意（ホスト側・root）

```bash
# web root を DEPLOY_USER 所有で作る（転送が sudo 不要になる）
sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 755 /var/www/tasuki-memo
# 断片の設置（89-memo.conf）と、検証（caddy validate）・再読込（reload）は ../caddy/README.md の手順に従う
```

**root の作業と再読込は利用者が流す。**

## メモは揮発する

メモは同期サーバーのメモリにだけある（[`docs/adr/0045`](../../docs/adr/0045-memo.md)）。
**同期サーバーの再起動（timer の配布）で、すべて消える。** 端末にも残さない。

## base パスに注意

公開パス `/memo/` は **`apps/memo-web/vite.config.ts` の `base`・`app.env` の `PUBLIC_PATH`・`caddy/89-memo.conf`・
`apps/landing/src/tools.ts` の `TOOLS`・`packages/web-kit/src/room/tool-destinations.ts` の 5 か所**で揃えている。
どれか 1 つでも取り残すと、白画面か 404 になる。
