# vote（Quick Vote・投票）固有の運用メモ

共通の手順は [`../README.md`](../README.md) を参照。

> **2026-12-17 に初めて配った**（`v4.9.0`）。順は timer（同期サーバー）→ 初回の用意（root。dice・vote・amida の web root と断片 85・87・88 を 1 本のスクリプトでまとめて置き、validate・reload。置いた直後に 3 つのパスが 404 を確かめた）→ dice → vote → amida → ほかの静的アプリ → landing。下の手順表と違うのは、3 つの道具の用意をまとめたため、vote と amida は用意から配布までの間に先の道具の配布が挟まったこと（間の長さは測っていない）。配った後は `verify:prod` でハッシュ一致、e2e:prod は 1 件落ちた（説明のページの試験の競合）。記録は [`../RELEASES.md`](../RELEASES.md) の先頭。以下は配る前に書いた手順。

## 配る時機（#573）

⚠ **投票を配る前に、玄関（landing）や、行き先の表（`TOOL_DESTINATIONS`）を含むほかの画面を main から配ってはいけない。**
main には投票の札・行き先が入っている。投票より先にそれらだけを配ると、本番では次のことが起きる。

- 玄関に 8 枚目の札「Quick Vote」が出るが、`/vote/` がまだ無いので、押しても玄関が描き直されるだけになる（包括フォールバックに吸われる）
- 呼びかけを持つ道具の「呼ぶ道具」の欄に Quick Vote が出る。同期サーバーが古いと `vote` を知らず、呼びかけが拒まれる

どうするか: **投票を含めて 1 回で配る**（下の順序）。
ほかの道具だけを急いで配る必要があるときは、`apps/landing`・`packages/web-kit` など投票の札・行き先を含む変更を外した状態で配るかどうかを、配る前に利用者へ聞く。

## 配布の手順（#573）

### 順序

**同期サーバー（timer の配布）が先、画面が後。** wire の決め（[`docs/adr/0026`](../../docs/adr/0026-facilitator-roulette.md)）に従う。
**#765（投票の作り直し）は「同期サーバーが先」が必須。** 問いなしの投票（空の問い）は、古い同期サーバーが `VOTE_INVALID_QUESTION` で拒む。画面を先に配ると、問いを書かずにひな形を押した投票が失敗する。
新しいアプリの断片を置いてから vote の配布までは、続けて流す（空の web root を指す窓を短くする。
[`../checkin/NOTES.md`](../checkin/NOTES.md) の冒頭の記録）。

| # | やること | なぜこの位置か |
|---|---|---|
| 1 | timer の配布（同期サーバーが入れ替わる） | 新しい同期サーバーが `?tool=vote` を受けられるようにする（古い同期サーバーは `vote` を知らず、接続を拒む）。wire が増える。接続が 0 本の時間帯に行う（ルームがすべて消える） |
| 2 | 初回の用意（下）で web root を作り、`caddy/87-vote.conf` を設置して検証・再読込する（[`../caddy/README.md`](../caddy/README.md) の「設置」） | **置き忘れると `/vote/` は包括フォールバック（玄関）に吸われ、札を押しても玄関が描き直されるだけになる** |
| 3 | vote の配布 | 2 から間を空けずに流す |
| 4 | main 側に未配布の変更がある静的アプリの配布 | `packages/web-kit` の `TOOL_DESTINATIONS` に vote が増えるので、**呼びかけの知らせを持つ全部の道具の画面が対象**。配る直前に `git log --oneline <最後のタグ>..HEAD -- 'apps/*-web' packages/ui packages/invite-ui packages/web-kit` で数える |
| 5 | landing の配布 | 玄関に 8 枚目の札が出る。静的の最後に回す |
| 6 | 動作確認（下） | **`pnpm e2e:prod` は 5 まで配り終えてから流す**。`pnpm verify:prod` で確かめるなら、先に `deploy/README.md` の「アプリ一覧」の vote を手元で「公開中」に直す（直さないと vote を飛ばしたまま exit 0 になる。`deploy/README.md` の「配る時の確認の一覧」） |

#### 呼びかけの行き先は wire に効かない

「全員を同じ道具へ呼ぶ」（`room.call`）の行き先に vote を足しても、呼びかけの wire の形は変わらない。
同期サーバーは `isKnownToolId`（`application/tool-id.ts` の `TOOL_IDS`）で綴りだけを確かめる。行き先の名前と公開パスは画面側の表（`TOOL_DESTINATIONS`）だけが持つ。

### 配布中の窓

いずれも再読込と同期サーバーの再起動で閉じる。

1. **古い landing × 新しい同期サーバー**: 名簿の `tools` に `"vote"` が載る。古い玄関は対応表に無い綴りを隠さず生のまま出すので、「vote にいます」と出る（再読込で「Quick Vote にいます」に直る）
2. **古い道具の画面 × 新しい呼びかけ**: 古い道具の画面は `vote` を知らない。vote への呼びかけは、知らせを出さない（`packages/web-kit/src/room/room-call-notice.tsx` は、表に無い道具を何も描かない）。古い玄関の「呼ぶ道具」の欄にも vote は出ない
3. **断片を置いてから vote を配るまで**: `/vote/` が空の web root を指す。古い玄関には `/vote/` への札が無いので、URL を直に打たない限り届かない
4. **古い同期サーバー × 新しい画面**: 同期サーバーを先に配ると起きない。逆順で配ると vote の接続が拒まれる

### 配った後の確認

```bash
HOST=https://<公開ドメイン>
# 断片を置き忘れても玄関が 200 を返すので、状態コードでは見分けられない。資材の接頭辞を見る
curl -s "$HOST/vote/" | grep -o '/vote/assets/' | head -1   # 1 行出れば正常
```

⚠ **配布前の本番へ `pnpm e2e:prod` を当てると、`/vote/` を見るテストが落ちる。** 配り終えてから流す。

実機で見ること: 2 台で同じルームを開き、一方が始めた投票が両方に出ること・締め切る前に他方の票の中身が見えないこと・
締め切ると両方に同じ結果が出ること・匿名で始めた投票の結果に名前が出ないこと・結果の Markdown のコピーを Slack と Markdown のエディタに貼って崩れないこと。

## 静的サイト

同期サーバーを持ちません。`app.env` に `STATIC_ONLY=1` を置いてあるため:

- vote の配布はビルドと転送だけを行う（バンドル・再起動は飛ばす）
- `setup.sh` は不要（systemd ユニットも sudoers も要らない）
- 用意するのは web root（`/var/www/tasuki-vote`）と Caddy 断片だけ

## 初回の用意（ホスト側・root）

```bash
# web root を DEPLOY_USER 所有で作る（転送が sudo 不要になる）
sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 755 /var/www/tasuki-vote
# 断片の設置（87-vote.conf）と、検証（caddy validate）・再読込（reload）は ../caddy/README.md の手順に従う
```

**root の作業と再読込は利用者が流す。**

## 投票は揮発する

投票（問い・選択肢・票・締め切った結果）は同期サーバーのメモリにだけある（[`docs/adr/0041`](../../docs/adr/0041-vote.md) 決定 4）。
**同期サーバーの再起動（timer の配布）で、投票中のものも締め切った結果もすべて消える。** 端末にも残さない。
利用者が持ち帰る手段は Markdown のコピーと持ち帰りの箱だけなので、配布は接続が 0 本の時間帯に行う。

## base パスに注意

公開パス `/vote/` は **`apps/vote-web/vite.config.ts` の `base`・`app.env` の `PUBLIC_PATH`・`caddy/87-vote.conf`・
`apps/landing/src/tools.ts` の `TOOLS`・`packages/web-kit/src/room/tool-destinations.ts` の 5 か所**で揃えている。
どれか 1 つでも取り残すと、白画面か 404 になる。
