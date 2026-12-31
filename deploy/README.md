# デプロイ手順（アプリ共通）

Tasuki の各アプリは「自分の systemd ユニット + 固有ポート + Caddy 断片 + env」を持ち、
**互いに無干渉でデプロイできる**。共通のドライバがアプリ名を受け取って動く。

アプリ固有の値は `deploy/<app>/app.env` にのみ書く。スクリプトやテンプレートに値を
散らさないのは、Issue #51 で起きた「ユニットのユーザー名がスクリプトとテンプレートで
食い違い、片方だけ直っていた」を構造的に防ぐため。

## アプリ一覧

| アプリ | サービス | ポート | 配置先 | 公開パス | 状態 |
|---|---|---|---|---|---|
| `landing` | （無し・静的） | — | `/var/www/tasuki-home` | `/`（玄関） | 公開中 |
| `timer` | `tasuki-sync` | 8787 | `/opt/tasuki` / `/var/www/tasuki` | `/timer/` | 公開中 |
| `poker` | （無し・静的） | — | `/var/www/tasuki-poker` | `/poker/` | 公開中 |
| `topic` | （無し・静的） | — | `/var/www/tasuki-topic` | `/topic/` | 公開中 |
| `roulette` | （無し・静的） | — | `/var/www/tasuki-roulette` | `/roulette/` | 公開中 |
| `agenda` | （無し・静的） | — | `/var/www/tasuki-agenda` | `/agenda/` | 公開中 |
| `checkin` | （無し・静的） | — | `/var/www/tasuki-checkin` | `/checkin/` | 公開中 |
| `track` | （無し・静的） | — | `/var/www/tasuki-track` | `/track/` | 公開中 |
| `dice` | （無し・静的） | — | `/var/www/tasuki-dice` | `/dice/` | 公開中 |
| `vote` | （無し・静的） | — | `/var/www/tasuki-vote` | `/vote/` | 公開中 |
| `amida` | （無し・静的） | — | `/var/www/tasuki-amida` | `/amida/` | 公開中 |
| `memo` | （無し・静的） | — | `/var/www/tasuki-memo` | `/memo/` | 未公開（#956。配る順は [`memo/NOTES.md`](memo/NOTES.md)） |

> **配った回ごとの記録（新しい回から遡る。日付・タグ・配った順とその理由・確かめた結果）は [`RELEASES.md`](RELEASES.md) にある。**
> ほかの文書が「`deploy/README.md` の冒頭の注記」「配った回の注記」と呼ぶのは、この記録のこと（#723 で分けた）。
>
> 記録から、今も効く注意:
>
> - 同期サーバーの再起動でルームが全消滅するため、デプロイは指示を得てまとめて 1 回行う（下の「[⚠ 再起動でルームは全消滅する](#-再起動でルームは全消滅する)」）
> - `setup.sh` は既存の env を上書きしない。`env.example` を直しただけでは本番の実 env に届かないので、実 env は手で直す

### 公開範囲の方針

公開中かどうかはアプリごとに上の表の「状態」が正本である（timer / poker / landing は 2026-08-28・#66、
`topic` は 2026-09-27・#91、`roulette` は 2026-10-14・#94 に初回公開）。同期サーバーはすべてのアプリで共用の 1 本（`tasuki-sync`）で、
`topic`・`roulette`・`agenda`・`checkin`・`track`・`dice`・`vote`・`amida`・`memo` は `poker` / `landing` と同じ静的アプリである。
デプロイはアプリ単位（`./deploy/deploy.sh <app>`）で、指定したアプリだけが転送される。

`timer` 以外（表で「サービス」が無いもの）は **sync サーバーを持たない静的サイト**で、Caddy が直接配信する。`app.env` に
`STATIC_ONLY=1` を置くと、`deploy.sh` はバンドルとサービス再起動の段を飛ばし、
`setup.sh`（systemd ユニット・sudoers）も不要になる。

> `timer` のサービス名が命名規約（`tasuki-<tool>-sync`）から外れているのは、
> **稼働中のユニットを改名しない**と決めたため。改名は「旧停止 → 新起動」の切り替えを
> 伴い、失敗すればサービス断になる。得られるのは命名の一貫性だけで機能上の利得が無い。

## 配る時の確認の一覧

配る回ごとに、上から順にたどる（#675）。**配布そのものは自動化しない**（下の「[自動化していない作業](#自動化していない作業)」）。
機械が流すのは、配った後の読むだけの確かめ（`pnpm verify:prod`）だけで、ほかは人が見て決める。

### 配る前

- [ ] **main の CI が緑**。配る元は main の HEAD で、作業ツリーに未コミットの変更が無い（`deploy.sh` は手元の作業ツリーをそのまま配る）
- [ ] **道具の版が宣言と合う**: `node scripts/check-toolchain.mjs test`（Node・pnpm・Bun。`deploy.sh` は版を確かめない。
      v4.7.1 では人の端末が Node 22 で画面をビルドしていた）
- [ ] **wire の差分**: `git diff <前のタグ>..HEAD --stat -- 'packages/*-core/src/*'` と、各 PR 本文の「配布の注意」。
      `apps/tasuki-sync/src` に差分が無いことを「wire が変わっていない」と取り違えない（v4.6.0 の記録）。
      末尾の `/*` を落とさない（引用符つきの `'packages/*-core/src'` は下のファイルに届かず、差分があっても何も出ない。#675 のレビューで実測）
- [ ] **`deploy/` の差分**: `git diff <前のタグ>..HEAD --stat -- deploy`。文書だけなら root の作業は無い。
      Caddy 断片・`app.env`・`service.tmpl`・`setup.sh` が変わっていれば、その道具の `NOTES.md` の手順を先に済ませる
- [ ] **新しい道具を出す回**は、初回の用意（web root と Caddy 断片）の中身を確かめておく。**流すのは、同期サーバーを配った後の `deploy.sh <app>` の直前**で、続けて `deploy.sh <app>` を流す
      （断片を先に置くと、配るまでの間〈約 4 分〉その公開パスが空の web root を指す）。冒頭の「[アプリ一覧](#アプリ一覧)」の状態は、
      ここではまだ直さない（配る元は未コミットの変更が無い main の HEAD。直すのは下の「配った後」）
- [ ] **接続数が 0 本**（流す直前ごとに）: `ssh <ホスト別名> "ss -Htn state established '( sport = :8787 )' | wc -l"`。
      同期サーバーの再起動でルームは全消滅する（下の「[⚠ 再起動でルームは全消滅する](#-再起動でルームは全消滅する)」）。
      443 は共用の Caddy の接続も数えるので 0 にならないことがある。見るのは 8787 の生きた WS: `ss -Htni state established '( sport = :8787 )'` で、
      `lastrcv` が数秒なら heartbeat が生きている（開いたタブがある）。開いている時間は `data_segs_in` × 15 秒で見積もる（5.2 時間で +1246 を実測。「÷ 2」は誤り）。
      生きていたら、閉じてよいかを人に聞いて待つ（置き忘れたタブだったことがある）。短命の接続が約 10 分おきに現れ、約 50 秒で消えることもある（heartbeat に応えない、開いたタブではない接続。0 本になるのを待ってから流す）
- [ ] **配布は、次の開発も含めてまとめる。** マージのたびに配布を促さない（同期サーバーの再起動でルームが消え、人の手と接続 0 本の時間が要る）。
      マージの報告には、未配布の変更があることと、配るときの注意だけを書く

### 配る順

- [ ] **前のタグからの変更を並べる**: `pnpm changes:since <前のタグ>`（例: `pnpm changes:since v4.7.1`。#675）。
      コミット（PR）ごとに、wire（`packages/<名前>-core/src`）・同期サーバー（`apps/tasuki-sync/src`）・`deploy/`（文書だけか、それ以外か）に
      触れたかの印と、種類ごとの PR の番号が出る。**印の付いた PR は、本文の「配布の注意」を必ず読む**
  - 読むだけで、順は出さない。印は読む PR を漏らさないためのもので、wire が変わったかどうかの判定ではない
    （`*-core/src` の内部の整理にも印が付く。逆に、印の無い PR が受け方を変えていることもある）
  - 手元にタグが無い・タグが HEAD の祖先でない（浅い複製・別の枝）ときは、空の一覧を出さずに止まる。
    `git fetch origin tag <前のタグ>` で取り、main で流す。浅い複製（`git clone --depth`）では、タグを取っても履歴がつながらず
    「祖先ではありません」で止まるので、`git fetch --unshallow` で履歴を取り足す
  - 印の範囲は上の 3 つだけ。同期サーバーの束に入るほかのパッケージ（`packages/protocol`・`packages/rate-limit`）や
    `apps/tasuki-sync/package.json` だけの変更には印が付かない（一覧には出る）
- [ ] **順は人が決める。** 標準は、同期サーバー（`deploy.sh timer`）が先・画面が後（[`../docs/guides/architecture.md`](../docs/guides/architecture.md)・`docs/adr/0026`）
  - 投票の持ち票（#423）: 新しい画面 × 古い同期サーバーでは、持ち票の投票が始められない（失敗の文が出る。ほかの型は動く）。同期サーバーを先に配る
    - 逆向き（開いたままの古い画面 × 新しい同期サーバー）では、持ち票の投票で割合が 100% を超え、1 票しか入れられない。画面を開き直せば直る
- [ ] wire が変わった PR は、本文の「配布の注意」と各 `NOTES.md` の注記を突き合わせ、すべての決まりを満たす順にする。
      決まりどうしが食い違ったら、どれに従い、どれに従わなかったかと理由を、配った回の注記（[`RELEASES.md`](RELEASES.md)）に書く（v4.7.0 の記録）
- [ ] 窓を短くするため、間を空けずに続けて流す

### 配った後

- [ ] **新しい道具を出した回**は、確かめの前に、手元の「[アプリ一覧](#アプリ一覧)」のその道具の状態を「公開中」に直す
      （`pnpm verify:prod` は、この表で「未公開」の道具を飛ばし、飛ばしたと出す。直さないと、出した道具を確かめないまま exit 0 で終わる）。
      この変更はコミットせずに置き、下の「記録」の文書 PR に入れる
- [ ] **すべて配り終えてから**、配った端末（配ったビルドの `dist` が残っている作業ツリー）で流す:
      `TASUKI_E2E_BASE_URL=https://<公開ドメイン> pnpm verify:prod --e2e`
      （公開中の道具すべての配信ハッシュ・公開パス・`/ws` の 426 を読み、揃っていれば続けて `pnpm e2e:prod` を流す。下の「[動作確認](#動作確認)」）
- [ ] **時間をおいて**、同期サーバーの `ActiveState`・`NRestarts` を見直す（「動作確認」の ③。`ssh` が要るので `pnpm verify:prod` には含めていない）
- [ ] 配る前に本番の env・Caddy・Bun に触った回は、その手順の確かめ（起動ログ・`/proc/<PID>/exe --version` ほか）も済ませる

### タグ

- [ ] **版の番号**を人が確かめる（前のタグ `git ls-remote --tags origin` と、上げる桁）
- [ ] **本文**を、前のタグからの PR 本文と突き合わせて書く
- [ ] **本文を、書いたのとは別のエージェントのレビューに回してから push する**（[敵対的レビュー](../docs/guides/procedures/adversarial-review.md)。
      v4.6.0・v4.6.1 では本文の誤りが push の後に見つかった。push したタグは打ち直さない）

### 記録

- [ ] [`RELEASES.md`](RELEASES.md) の先頭に、配った回（日付・タグ・配った順とその理由・確かめた結果）を足す文書 PR を出す
- [ ] 道具ごとの `NOTES.md`・「アプリ一覧」の状態に、変わったことがあれば同じ PR で直す

## 通常運用（更新）

> AI のエージェント（Claude Code）がこのディレクトリのスクリプトや `systemctl`・`caddy reload` を走らせようとすると、
> フックが人に承認を求める（`docs/adr/0032`）。人が自分の端末で叩く手順は変わらない。

接続先は環境変数で必ず指定する。**既定値は用意していない**（実在しないホスト名を
既定にしていたため README の手順がそのまま失敗していた＝ #51 B）。

```bash
# 事前に ~/.ssh/config へホスト別名を定義しておく（下記「SSH の準備」）
TASUKI_SSH_HOST=<ホスト別名> ./deploy/deploy.sh timer
```

実行される内容:

1. `turbo --filter` で**対象アプリの web だけ**をビルド
2. `bun build` で sync を単一ファイルにバンドル
3. `rsync -az --delete` で web dist を配置（`index.html` の存在を確認してから）
4. 前版の `server.js` を `server.js.bak-<日時>` へ退避してから、`scp` で新しい `server.js` を配置
5. `sudo systemctl restart <そのアプリの service>` （他アプリには触れない）
6. **起動し続けていることを確かめる**（#146）。失敗すれば `deploy.sh` は**非 0 で終了**し、
   切り戻しのコマンドをそのまま出す

何が実行されるかを先に見たいときは `DRY_RUN=1` を付ける。

```bash
DRY_RUN=1 TASUKI_SSH_HOST=<ホスト別名> ./deploy/deploy.sh timer
```

### 起動の確認は deploy.sh が行う（#146）

再起動のあと、`deploy.sh` は次の 3 つを確かめてから「完了」と言う。どれかに引っかかれば
**非 0 で終了**し、切り戻しのコマンドと `journalctl` の見方を出力する。

1. `systemctl restart` そのものが成功したか
2. **間を空けて 2 回**、`systemctl is-active --quiet` が通るか
3. その 2 回の間に `NRestarts` が増えていないか（クラッシュループの検知）

2 と 3 を分けているのは、ユニットが `Restart=on-failure` を持つため
**落ちて再起動している最中でも一瞬 active に見える**から。待ち時間は既定 5 秒 × 2 回で、
`SETTLE_SECS` で変えられる。

**実測（2026-08-29）。** 本番 VPS に使い捨ての `tasuki-probe.service` を一時的に置き、
実際の systemd で 4 パターンを確かめた（**本番サービスには触れていない**。確認後に削除済み）。

| ダミーの振る舞い | `deploy.sh` の再起動段 | 出力 |
|---|---|---|
| 起動して生き続ける | `exit 0` | `OK: … active のままで、NRestarts は 0 から増えていません` |
| 即座に落ちる（fail-closed と同じ形） | `exit 1` | `ERROR: … が起動していません` |
| 1 回目は通り、あとで落ちる | `exit 1` | `ERROR: … が起動後に落ちました` |
| 2 回とも active に見えるが再起動を繰り返す | `exit 1` | `ERROR: … が再起動を繰り返しています（NRestarts 0 → 1）` |

**同じ壊れたサービスに対して、旧実装の 1 行は `exit 0` で終わった。**

**以前は再起動の失敗を検知できなかった**（`;` 区切りと `| head -5` により、リモートの
終了コードが握り潰されていた）。#103 が足した 3 つの fail-closed（`ALLOWED_ORIGINS` 未設定・
`HOST` がループバック外・`NODE_ENV` が未知の値）は「起動しないことで守る」設計なので、
起動失敗を検知できることが前提になっている。

### ⚠ 再起動でルームは全消滅する

sync サーバーは**揮発インメモリ設計**で、再起動すると稼働中のルームが全て消える
（仕様どおり）。**利用者のいない時間帯に実施すること。**

## 合言葉の設定の移設（#638）

合言葉（ルームのパスフレーズ）の設定が、timer のコマンド（`room.passphrase.set`）から玄関のルームの画面（ハブのコマンド）へ移った。
**サーバーが新旧の両方を受ける段は挟まない**（利用者の判断。この 1 つの変更で、ハブのコマンドを足し、玄関に口を足し、timer の口とコマンドを外す）。

配る順は次のとおり。**`deploy.sh timer`（同期サーバーと timer の画面を一緒に配る）→ `deploy.sh landing`（玄関）**。そのあとに `topic`・`roulette`・`agenda`・`checkin`・`poker` を順不同で。

```bash
TASUKI_SSH_HOST=<ホスト別名> ./deploy/deploy.sh timer   # 同期サーバーを含む（sync は単一ファイルで全アプリが共有する）
TASUKI_SSH_HOST=<ホスト別名> ./deploy/deploy.sh landing
```

- **窓**: `deploy.sh timer` は同期サーバーと timer の画面を一緒に配る（上の「通常運用」）ので、配り終えた時点で timer の画面から口が消え、サーバーは timer 経由の設定を受けない。
  玄関（`landing`）を配るまでの間は、**合言葉を設定する口がどこにも無い**。同期サーバーの再起動でルームは全消滅する（上の注意）ので、合言葉の付いたルームも元から消える。
  古い timer の画面を開いたままの人の「設定」は失敗する（サーバーは `INVALID_COMMAND` を返す）
- 窓を短くするため、**`deploy.sh timer` と `deploy.sh landing` を続けて流す**。各アプリの `NOTES.md` に個別の注意はない（資材の置き場・環境変数は変わらない）
- 合言葉の付いたルームへ各道具の URL から入った人は、玄関で合言葉を求められ、通ると元の道具へ戻る（`?from=`）。古い道具（まだ配っていない画面）は `?from=` を運ばないので、
  通ったあとは選択画面に着く（機能は失われない。道具を選び直す）
- 確かめるもの: `e2e/specs/landing-passphrase.spec.ts`（`e2e:prod` ではなく `local` 専用。本番では玄関で設定し、別の文脈から道具の URL を開いて戻ることを手で見る）

## 全員を同じ道具へ呼ぶ（#677）

玄関に「みんなを呼ぶ」が増え、wire にハブのコマンド `room.call`・呼んだ人への受け付け `room.called`・ルームの全接続へ届く知らせ（`room.call` フレーム）が増える
（決めたことは `docs/superpowers/plans/2026-11-27-room-call.md`）。

配る順は標準どおり **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `landing` と道具の画面（poker・topic・roulette・agenda・checkin・track）を続けて流す。

- **窓（サーバーが先・画面が後の間）**: 呼ぶ口は新しい玄関にしかないので、玄関を配るまでは誰も呼べない。古い画面に知らせが届くことはない
- **窓（画面を配った後）**: 配る前から開いたままの**古い道具の画面**が、新しい玄関から呼ばれると、知らない形のフレームとして捨て、「同期できていません」の告知を出す（次の正しいフレームで下りる。定期的なフレームを持たない道具（poker ほか）では、誰かが操作して状態が変わるまで残る。どれも読み込み直せば消える）。古い玄関は黙って捨てる。どちらも画面が壊れることはない
- 逆の順（画面が先）にすると、新しい玄関の「呼んで移る」が古いサーバーに `INVALID_COMMAND` で拒まれ、押した人は移れない
- 確かめるもの: `e2e/specs/room-call.spec.ts`（`local` 専用。本番では 2 つの文脈で同じルームに入り、片方を別の道具に置いたまま玄関から呼び、知らせと「移る」を手で見る）

## あみだの wire が変わる（#784）＝同期サーバーが先

あみだの用意（行き先の並び・割り振る人・伏せる設定）を、サーバーの部屋の状態に持って全員で共有する。wire は、道具の接続の命令 `amida.draft`（用意を丸ごと置き換える）が増え、
`amida.start` の形が `{ destinations, memberIds, hidden }` から `{ rev }` に**変わり**、`amida` フレームに用意の段だけ `draft` が載り、選ぶ段の写しに
`destinations`（伏せる回でも）と `slots`（伏せない回だけ）が足される（決めたことは `docs/superpowers/specs/2026-12-15-amida-shared-setup-design.md`・`docs/adr/0042`・`0011` の 2026-12-15 の追記）。
**後ろ向きの互換は持たない**（古い `amida.start` は受けない）。新しいアプリ・Caddy の断片・root の用意は要らない。
**直し 16（PR #789 の 6 回目のレビュー）で、返事の取り方を替えた**: `amida.draft` に送り手が付ける通し番号 `seq` が増え、サーバーは**どの `amida.draft` にも、送った接続へちょうど 1 つ**、新しい返事のフレーム `{ "type": "amida.ack", "seq", "outcome" }` を返す（`outcome` は `applied`・`unchanged`・`rejected`。当てた配信より後に届く）。画面は、返事待ちをこの番号で下ろす（中身の一致では見分けない）。`amida.start` には、始める人の画面に出ていた割り振る人の ID の並び `members` が増え、サーバーが導いた顔ぶれと集合で違えば `AMIDA_DRAFT_CHANGED` で拒む（名簿の変化は版を進めないため、版だけでは見えない顔ぶれの違いを見る）。頻度の枠（`AMIDA_DRAFT_CAPACITY`）に当たった `amida.draft` には、失敗のコード `AMIDA_DRAFT_RATE_LIMITED`（始めるの `RATE_LIMITED` と分けた）といまのフレーム 1 通のあと、返事（`rejected`）が返る。回が進んでいる間の `amida.draft` は、これまでどおり失敗を返さず捨て、返事（`rejected`）だけ返す。`excluded` の上限は 30 から 400（`MAX_EXCLUDED`）に広がる。名簿から去った人を外した人から刈っても、版・送り主は変えない。
**古い画面 × 新しいサーバー**: 古い画面の `amida.draft`（`seq` 無し）と `amida.start`（`members` 無し）は境界で `INVALID_COMMAND` になり、用意の書き換えも始めるも通らない（読み込み直せば新しい画面になる）。**古いサーバー × 新しい画面**: `seq`・`members` を余計な項目として `INVALID_COMMAND` で拒む。どちらも、同期サーバーを先に配る順なら、窓は配布の数分に収まる。

配る順は **同期サーバーが先・画面が後**（変えない）。同期サーバーを含む `timer` を先頭に置き、そのあと `amida`。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古いあみだの画面 | 古い画面の「始める」が境界で `INVALID_COMMAND` になり、汎用の失敗の文が出る。`draft`・`slots` は読まない（非 strict）。進行中の回の選ぶ・開く・手直しは動く | 配布の数分の窓。読み込み直せば新しい画面になる |
| 古い同期サーバー × 新しいあみだの画面 | `amida.draft` が `INVALID_COMMAND` で、用意が共有されない | **この組み合わせを作らないため、同期サーバーを先に配る** |

- 同期サーバーの再起動でルームは全消滅する（上の注意）。あみだの用意はルームの揮発の状態にだけ置く
- 確かめるもの: `e2e/specs/amida-shared-setup.spec.ts`・`amida.spec.ts`（`local`。本番では 2 つの文脈で同じルームのあみだを開き、片方が入れた行き先がもう片方に出ること・伏せない回で縦線の下に行き先が出ることを手で見る）

## #900 の wire: 同期サーバーが先・画面が後

ダイスの「振る」の長押しで、転がりの強さを選べるようになる。wire は、命令 `dice.roll` に任意の `power`（`soft`・`normal`・`strong`。無ければふつう）が増え、
`dice` フレームの振りに `power` が載る（決めたことは `docs/adr/0039` の 2026-12-29・#900 の追記）。新しいアプリ・Caddy の断片・root の用意は要らない。
画面は「ふつう」のとき `power` を送らず、受ける側の `power` は任意。

配る順は **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `dice`。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古いダイスの画面 | 古い画面は `power` を送らず（ふつうになる）、届く `power` は読み飛ばす（非 strict） | 無い |
| 古い同期サーバー × 新しいダイスの画面 | 短く押した振りは通る。長押しの弱・強は、余計な項目として `INVALID_COMMAND` で拒まれて振れない | **この組み合わせを作らないため、同期サーバーを先に配る** |

- 確かめるもの: `e2e/specs/dice-hold.spec.ts`（`local`。本番では 2 つの文脈で同じルームのダイスを開き、長押しで振って、両方で強く転がることを手で見る）

## #909 の wire: 同期サーバーが先・画面が後

ダイスのログを、参加者の誰でもリセットできるようになる。wire は、命令 `dice.clear`（引数なし）が増える（決めたことは `docs/adr/0039` の 2026-12-30・#909 の追記）。
新しいアプリ・Caddy の断片・root の用意は要らない。

配る順は **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `dice`。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古いダイスの画面 | 古い画面は `dice.clear` を送らない。ほかの人がリセットすると、古い画面のログも空になる | 無い |
| 古い同期サーバー × 新しいダイスの画面 | 「リセット」だけが `INVALID_COMMAND` で拒まれる。ほかの操作は通る | **この組み合わせを作らないため、同期サーバーを先に配る** |

- 確かめるもの: `e2e/specs/dice-log-reset.spec.ts`（`local`。本番では 2 つの文脈で同じルームのダイスを開き、片方のリセットで両方のログが空になることを手で見る）

## #919 の wire: 同期サーバーが先・画面が後

ダイスの保存したパターンの名前が、直前の札・ログ・書き出しに出るようになる。wire は、命令 `dice.roll` と `dice` フレームの振りに任意の `name` が増える（決めたことは `docs/adr/0039` の 2026-12-30・#919 の追記）。
新しいアプリ・Caddy の断片・root の用意は要らない。

配る順は **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `landing`、`dice` の順。`landing` はデータの扱いのページが変わる（パターンの名前がルームの人に見えると書く）。`dice` より先に配り、名前が送られるのにページが「送らない」と言い続ける時間を作らない。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古いダイスの画面 | 古い画面は `name` を送らず、届く `name` は読み飛ばす（非 strict） | 無い |
| 古い同期サーバー × 新しいダイスの画面 | 名前のあるパターンの札で振ると `INVALID_COMMAND` で拒まれて振れない。名前の無い札と「振る」は通る | **この組み合わせを作らないため、同期サーバーを先に配る** |

- 確かめるもの: `e2e/specs/dice-roll-name.spec.ts`（`local`。本番では 2 つの文脈で同じルームのダイスを開き、名前のあるパターンで振って、両方のログに名前が出ることを手で見る）

## #941 の wire: 同期サーバーが先・画面が後

玄関と timer に、ルームの「いまどこ」の一行メモが増える。wire は、ハブと timer の接続の命令 `room.note.set` と、同じ 2 種類の接続だけへ送る知らせ `room.note`（参加の直後と変わるたび）・
送った接続だけへ返す `room.note.receipt`（命令の保存の番号 `id` をそのまま返す）が増える（決めたことは `docs/adr/0017` と `docs/adr/0011` の 2026-12-31・#941 の追記）。
新しいアプリ・Caddy の断片・root の用意は要らない。

配る順は **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `landing`（データの扱いのページにメモが加わる）。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古い玄関 | `room.note` は契約に合わないフレームとして黙って捨てられる | 無い |
| 新しい同期サーバー × 古い timer の画面 | 古い画面は `room.note` を知らない。参加・作成の直後の 1 通は snapshot より先に送るので、告知はすぐ下りる。メモが変わるたびには「同期できていません」が出て、次の snapshot（誰かの操作）まで続く | 配っている間の開きっぱなしの画面だけ。読み込み直すと直る |
| 古い同期サーバー × 新しい画面 | 知らせが届かないので、メモの表示も書くボタンも出ない | 無い |

- 確かめるもの: `e2e/specs/room-note.spec.ts`（`local`。本番では 2 つの文脈で同じルームを開き、玄関で書いた文が timer に出ることと、後から入った側の最初の画面に出ることを手で見る）

## #938 の wire: どちらが先でもよい

timer に「エージェント待ち」が増える。wire は、命令 `agentWait.start`・`agentWait.end`（引数なし）と、
snapshot の任意の `session.agentWait`、完成記録の任意の `agentWait` が増える（決めたことは `docs/timer/adr/0011` の 2026-12-31・#938 の追記）。
新しいアプリ・Caddy の断片・root の用意は要らない。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古い timer の画面 | 古い画面は命令を送らない。ほかの人が待ちを入れると、古い画面では時計が止まって見え、終える操作は無い。記録の回数と合計は読み飛ばす | 新しい画面の人が終える。全員が古い画面なら待ちは始まらない |
| 古い同期サーバー × 新しい timer の画面 | `session.agentWait` が届かないので、画面は待ちの操作を出さない | 無い |

- 確かめるもの: `e2e/specs/timer-agent-wait.spec.ts`（`local`。本番では 2 つの画面で同じルームを開き、待ちを入れて終えるのを手で見る）

## #942 の wire: 同期サーバーが先・画面が後

進行タイマーに「あとで話す」置き場が増える。wire は、命令 `agenda.parking.add`・`agenda.parking.remove` が増え、`agenda` フレームに `parking` が載る
（決めたことは `docs/adr/0027` の 2026-12-31・#942 の追記）。新しいアプリ・Caddy の断片・root の用意は要らない。

配る順は **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `landing`、`agenda` の順。`landing` はデータの扱いのページが変わる（置いた字がルームの人に見えると書く）。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古い進行タイマーの画面 | 古い画面は置き場を出さず、届く `parking` は読み飛ばす（非 strict） | 無い |
| 古い同期サーバー × 新しい進行タイマーの画面 | 置き場は空で出る。置こうとすると `INVALID_COMMAND` で拒まれ、打った字は欄に戻る。ほかの操作は通る | **この組み合わせを作らないため、同期サーバーを先に配る** |

- 同期サーバーの再起動でルームは全消滅する（上の注意）。置き場はルームの揮発の状態にだけ置く
- 確かめるもの: `e2e/specs/agenda-parking.spec.ts`（`local`。本番では 2 つの文脈で同じルームを開き、片方が置いた字がもう片方に出て、消すと両方から消えることを手で見る）

## #940 の wire: 同期サーバーが先・画面が後

進行役ルーレットで、入る人の全員を組に分けられる。wire は、命令 `roulette.group.set` と、`roulette.mode.set` の値 `groups` が増え、
組に分ける間の `roulette` フレームに任意の `grouping` が載る（`mode` は `once` のまま。決めたことは `docs/adr/0026` の 2026-12-31・#940 の追記）。
新しいアプリ・Caddy の断片・root の用意は要らない。

配る順は **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `roulette`。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しい同期サーバー × 古いルーレットの画面 | 組に分ける間は「1 回で決める」に見え、組は出ない。「回す」を押すと組に分かれる（古い画面の表示は変わらない）。決め方の「1 回で決める」を押すと戻る。新しいエラーコードはハブの形の失敗として文だけ出る | 読み込み直せば新しい画面になる |
| 古い同期サーバー × 新しいルーレットの画面 | 「組に分ける」が `INVALID_COMMAND` で拒まれる。ほかの操作は通る | **この組み合わせを作らないため、同期サーバーを先に配る** |

- 確かめるもの: `e2e/specs/roulette-groups.spec.ts`（`local`。本番では 2 つの文脈で同じルームのルーレットを開き、組に分けて、両方で同じ組が出ることを手で見る）

## 持ち帰り（#741）

玄関に区画「持ち帰り」が増え、各道具の画面のコピーの隣に「持ち帰りに入れる」が増える。wire は、道具の接続の命令 `takeaway.put`・ハブの命令 `takeaway.remove`・
ハブの接続へ配る箱の中身（`takeaway` フレーム）・送った道具の接続だけへ返す受け取り（`takeaway.receipt` フレーム）が増える
（決めたことは `docs/adr/0040`・設計は `docs/superpowers/specs/2026-12-07-takeaway-design.md`）。箱は同期サーバーのメモリにだけ置き、ルームの破棄で消える。

配る順は標準どおり **同期サーバーが先・画面が後**。同期サーバーを含む `timer` を先頭に置き、そのあと `landing` と道具の画面（poker・topic・roulette・agenda・checkin・track・dice）を続けて流す。
root の用意は要らない（新しいアプリ・Caddy の断片は無い）。

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しいサーバー ＋ 古い玄関 | `takeaway` フレームが届くが、古い玄関は契約に合わないフレームを黙って捨てる | 無い（区画が無いだけ） |
| 新しいサーバー ＋ 古い道具の画面 | 古い画面は `takeaway.put` を送らない。受け取りは送った接続にだけ返るので、古い画面には届かない | 無い |
| 古いサーバー ＋ 新しい玄関 | `takeaway` フレームが来ないので区画を描かない | 無い |
| 古いサーバー ＋ 新しい道具の画面 | 古いサーバーは `takeaway.put` を道具の言葉として拒む（`INVALID_COMMAND`・poker は `invalid-message`）が、受け取り（`takeaway.receipt`）は返さない。道具の画面は失敗の帯を出し、「持ち帰りに入れる」ボタンの字は受け取りを待って「入れています…」になり、待つ間は押しても送らない（`aria-disabled`）。10 秒（`TAKEAWAY_RECEIPT_TIMEOUT_MS`）で字が「押し直してください」（読み上げは「入れられませんでした。もう一度押してください」）に倒れ、押し直すまで残る | 入れられないまま、約 10 秒「入れています…」が出る。**配る順を守れば起きない** |

- 確かめるもの: `e2e/specs/takeaway.spec.ts`（`local` 専用でタグ無し。本番では 2 つの道具で入れて玄関の区画に並ぶこと・まとめてコピーを手で見る）

## お題の一覧（#448）

配る順は **同期サーバーが先・画面が後**（`timer` → `topic`）。新しい画面 × 古いサーバーでは、一覧の操作だけが失敗する（`topic.list.*` が `INVALID_COMMAND` になり、足そうとした行は欄に戻る。お題を書く・作る・下ろすは動く）。

「元に戻す」が添える票数（`votes`・#423）は、票数のある一覧でだけ送る。票数を付けられるのは新しい同期サーバーだけなので、古いサーバーとの組み合わせでは送らない。

## お題の一覧を進行タイマーへ取り込む（#423）

配る順は **同期サーバーが先・画面が後**（`timer` → `agenda`）。同期サーバーが、進行タイマーの参加の後にお題を 1 通送るようになる（wire は変えない）。
新しい画面 × 古いサーバーでは、お題が変わるまで「お題の一覧から足す」が出ないだけ。古い画面 × 新しいサーバーは、届くお題を受けて持つだけで変わらない。

## 投票の順をお題の一覧へ戻す（#423）

配る順は **同期サーバーが先・画面が後**（`timer` → `vote`・`topic`）。同期サーバーが、投票の参加の後にお題を 1 通送り、`vote.applyOrder` と `vote.open` の `optionKeys` を受けるようになる。
新しい画面 × 古いサーバーでは、一覧を候補にした投票の開始と順を戻す操作だけが失敗する（`INVALID_COMMAND`）。古い画面 × 新しいサーバーは、足された項目を読み飛ばして今までどおり動く。

## #943 の検索の扱い: どちらを先に配ってもよい

玄関と説明のページだけを検索エンジンに出す（`docs/adr/0018` の 2026-12-31・#943 の追記）。wire は変えない。変わるのは Caddy の `site.conf`（`deploy/caddy/tasuki.conf`）と玄関（`landing`）で、
同期サーバーの再起動は要らない（ルームは消えない）。**片方だけの間は、どちらの順でも noindex のまま**（安全側）。両方が揃ってから出る。

| 組み合わせ | 起きること |
|---|---|
| 新しい Caddy × 古い玄関 | 玄関と説明のページは、`index.html` の `meta robots` で noindex のまま。`robots.txt` は `Disallow: /` のまま |
| 古い Caddy × 新しい玄関 | すべての応答に `X-Robots-Tag` の noindex が付いたまま。`robots.txt` は取得を許すので、検索エンジンは noindex を読む |

`site.conf` の入れ方は [`caddy/README.md`](caddy/README.md)（`<公開ドメイン>` の置換・validate・reload）。両方を配るまで、`pnpm verify:prod` の「検索」の行と `pnpm e2e:prod` の `search-indexing.spec.ts` は赤になる。

## 動作確認

```bash
HOST=https://<公開ドメイン>

# ① 新版が確実に出た決定的証拠: 公開中の道具すべての配信ハッシュと手元のビルドの一致・公開パスの応答・/ws の 426（#675）
#    --e2e を付けると、揃っているときだけ続けて pnpm e2e:prod を流す
TASUKI_E2E_BASE_URL="$HOST" pnpm verify:prod

# ② ヘッダとステータス
curl -sI "$HOST/" | grep -Ei 'HTTP/|x-robots-tag|strict-transport'          # 玄関は x-robots-tag が出ない（#943）
curl -sI "$HOST/timer/" | grep -i x-robots-tag                                   # 道具の入口は noindex, nofollow

# ③ クラッシュループしていないこと（20 秒あけて 2 回・NRestarts と MainPID を見る）
ssh "$TASUKI_SSH_HOST" 'systemctl --no-pager show tasuki-sync -p ActiveState -p NRestarts -p MainPID'
sleep 20
ssh "$TASUKI_SSH_HOST" 'systemctl --no-pager show tasuki-sync -p ActiveState -p NRestarts -p MainPID'

# ④ 起動ログに異常が無いこと
ssh "$TASUKI_SSH_HOST" 'journalctl -u tasuki-sync -n 12 -o cat'
```

### `pnpm verify:prod` が見るもの（#675）

**読むだけ**で、本番へは何も書かない（`scripts/verify-prod.mjs`。判定は `scripts/lib/prod-verify.mjs`）。
接続先は `pnpm e2e:prod` と同じ `TASUKI_E2E_BASE_URL` で、既定値は無い。https だけを受け取り、ローカル宛は拒む。

| 見るもの | 揃っていないとき |
|---|---|
| 公開中の道具ごとに、公開パスが 200 を返す | 道具と状態コードを名指しする |
| 配信の `index.html` が指す `assets/` の js・css の名前が、手元の `<WEB_DIST>/index.html` と同じ | 手元だけにある名前・配信だけにある名前を並べる |
| その js・css の 1 本ずつが 200 で、名前どおりの種類として返る | 名前を名指しする（SPA のフォールバックに吸われると html が返る） |
| `/ws` が 426 | 状態コードを出す（200 なら SPA のフォールバックに吸われている） |

- **道具の一覧は `deploy/<app>/app.env` と冒頭の「アプリ一覧」の表から導く。** 表で「未公開」の道具は飛ばし、飛ばしたことを出す。
  表に行の無い道具・状態が「公開中」「未公開」のどちらでも始まらない道具があれば、本番を読まずに止まる
- **「一致」と言わない形**: 手元の `dist` が無い・手元か配信の `index.html` に `assets/` の js が無い（空の応答・別のページ）・
  対象が 0 本。どれも比べずに NG にする（過去に、空どうしの比較で偽の「一致」が出た）
- **手元の `dist` は作り直さない。** 配った端末で流す。別の場所で流すなら、配ったコミットを同じ版の道具（`toolchain.json`）で
  `pnpm build` してから流す（版が違うとハッシュが変わりうる）
- ずれがあれば exit 1、接続先・引数が決まらなければ exit 2。`--e2e` で E2E まで進んだときは、E2E の終了コードで終わる
  （E2E が赤なら、その終了コードと「NG: E2E が通っていません」の行。起動できない・シグナルで落ちたときは 1）
- **見ないもの**: 同期サーバーの `ActiveState`・`NRestarts`・起動ログ（上の ③・④。`ssh` が要る）、ヘッダ（上の ②）、
  画面の動き（`--e2e` で続けて流す `pnpm e2e:prod`）、js・css の本文（名前・状態コード・種類だけを見る）、
  `index.html` が指さない遅延読み込みのファイル
- **配り忘れは見つけない。** `deploy.sh` は渡した道具だけをビルドするので、配り忘れた道具は手元の `dist` も本番も前のままで、揃って見える。
  配った道具の一覧は、人が配る順の控えと突き合わせる
- **一部だけ配る回**（例: `v4.7.1` は timer だけ）で、配っていない道具に未配布の変更があり、手元でその道具をビルドし直していれば、
  その道具は「ずれ」と出る（本番が手元より古い、という事実どおり）。道具を絞る引数は無い。その回は、配った道具の行が OK なのを読み、
  `pnpm e2e:prod` は別に流す（`--e2e` は 1 本でもずれていれば E2E を流さない）

### e2e:prod が落ちたとき（切り分け）

`pnpm e2e:prod` は再試行 0・1 ワーカーで流れる（`e2e/playwright.config.ts`）ので、1 回落ちただけでは、本番の不具合か試験の揺れかが分からない。
**落ちた試験の名前を出力から写して**、次の順で切り分ける（揺れの原因の分け方は [`docs/guides/procedures/flaky-e2e.md`](../docs/guides/procedures/flaky-e2e.md)）。

1. **その試験だけを、本番に何回か当てる。** 全件を流し直さない（本番の同期サーバーの枠を使う）。

   ```bash
   TASUKI_E2E_BASE_URL="$HOST" pnpm e2e:prod -- specs/<名前>.spec.ts --grep "(@smoke|@core).*<試験の題の一部>" --repeat-each=5 --trace=retain-on-failure
   ```

   `e2e:prod` は `--grep "@smoke|@core"` を既に渡していて、**`--grep` を 2 回渡すと後ろが勝つ**（`--list` で実測: 重ねた `--grep "Given"` は 855 件、タグの絞りが外れる）。
   本番に当てるのはタグつきだけなので、タグを正規表現に含めて 1 回で渡す（タグは題の頭にある。`--list` で 107 件）。

   - 5 回とも落ちる → 本番の不具合か、本番と手元の差（Caddy・ヘッダ・配信の版）。次の 2 へ
   - 一部だけ落ちる → 揺れ。落ちた回の trace で段ごとの所要を測り、手順書の分類に当てる（本番は制限時間が長い: テスト 120 秒・`expect` 10 秒）
   - 5 回とも通る → 最初の 1 回は一時的（配った直後の再起動の途中など）。落ちた時刻と `systemctl` の起動の時刻を並べる
2. **直に開いて比べる。** 試験が見る画面を、本番と手元（`pnpm e2e` と同じビルド）で同じ手順で開き、違う所を見る
   （`pnpm verify:prod` で配信ハッシュ・公開パス・`/ws` の 426 が揃っているかも先に見る。上の「`pnpm verify:prod` が見るもの」）。
   試験の側の前提（開く文書の数・待つ対象）が、本番の配信（ランディングが同じ接続を持つなど）と食い違っていないかを見る
   （v4.9.0 の後に本番でだけ落ちた `site-pages.spec.ts` は、ランディングの接続を数えていた試験の前提の誤りだった。#795）
3. **本番の不具合なら切り戻しを判断する**（下の「切り戻し」）。試験の揺れなら、配布は止めずに ISSUE を起こして直す。**どちらかは、数字と trace を読んでから決める**

## 切り戻し

**退避は `deploy.sh` が毎回行う**（#146。`server.js.bak-<日時>`）。手で退避したいときは次のとおり。

```bash
ssh "$TASUKI_SSH_HOST" "cp -p /opt/tasuki/server.js /opt/tasuki/server.js.bak-$(date +%Y%m%d-%H%M)"
```

戻すとき（起動に失敗した場合は `deploy.sh` がこの形のコマンドを退避先つきで出力する）:

```bash
ssh "$TASUKI_SSH_HOST" 'cp -p /opt/tasuki/server.js.bak-<日付> /opt/tasuki/server.js && sudo systemctl restart tasuki-sync'
```

web 側は前コミットを checkout して `deploy.sh` を再実行する。

## 初回セットアップ（VPS 側・アプリごとに 1 回）

> 前提: VPS は Debian 12・非 root のログインユーザーで運用する。実行ユーザーは
> `deploy/setup.sh` の `DEPLOY_USER` で一元管理する（#51 A）。

```bash
# 1) Bun を VPS に導入し /usr/local/bin/bun へ置く（未導入なら）

# 2) 資材を転送
scp -r deploy "$TASUKI_SSH_HOST:/tmp/tasuki-deploy"

# 3) VPS で実行（root）。DEPLOY_USER は SSH のログインユーザー名。
ssh -t "$TASUKI_SSH_HOST" 'sudo DEPLOY_USER=$(whoami) bash /tmp/tasuki-deploy/setup.sh timer'

# 4) env を実値へ編集（ALLOWED_ORIGINS 等）
ssh -t "$TASUKI_SSH_HOST" 'sudo -e /opt/tasuki/tasuki-sync.env'

# 5) Caddy 断片を設置（deploy/caddy/README.md 参照）

# 6) 配置して起動
TASUKI_SSH_HOST=<ホスト別名> ./deploy/deploy.sh timer
ssh "$TASUKI_SSH_HOST" 'sudo systemctl start tasuki-sync'
```

`setup.sh` が行うこと（冪等・再実行可）:

- ディレクトリ作成と所有権設定（`DEPLOY_USER` 所有 = 転送に sudo が要らなくなる）
- env ファイル作成（**既存があれば上書きしない**）
- systemd ユニットを `service.tmpl` から生成（`DEPLOY_USER` / パス / ポートを置換）
- `deploy.sh` 用の sudoers ルールを `visudo` で検証してから設置

**安全装置**: 既存ユニットの `User=` と指定した `DEPLOY_USER` が食い違う場合、
上書きせず中断する（再起動でサービスが起動しなくなるのを防ぐ）。意図した変更なら
`FORCE=1` を付ける。

生成されるユニットを事前に確認したいときは root なしで実行できる。

```bash
RENDER_ONLY=1 DEPLOY_USER=<user> bash deploy/setup.sh timer
```

## Bun を上げる

Bun は**本番・手元・CI を同じ版に揃えて固定**しています。版の正本はリポジトリ直下の `toolchain.json` の
`bun` の 1 か所で、CI（`.github/workflows/ci.yml`）はそこから読みます。手元の版が違うと、`pnpm test`・
変異検査が始まる前に止まります（`docs/adr/0031`）。CI だけを上げると、本番と違う版で試すことになります
（2026-10-22 に 1.4.4 で同期サーバーの試験が 1 件落ち、CI を固定しました。原因は 1.4.4 の正当な変更で、
上限を超えたフレームの close が 1006 から 1009 になったため。#668 で試験を合わせて 1.4.4 へ上げました）。
Renovate の Bun の更新は Dependency Dashboard の承認制です（`renovate.json`・#442）。
承認すると `renovate/bun` の PR が出るので、その PR の中で次を済ませます。

1. **手元**: `bun upgrade`（公式のインストーラーで入れた `~/.bun/bin/bun` を上げる）または版を指定して入れ直し、
   `bun --version` で確かめる。新しい版で全件（同期サーバーの試験を含む）を流し、赤があれば先に調べる
2. **CI**: Renovate の PR が `toolchain.json` の `bun` を上げる（`renovate.json` の `customManagers`）。`@types/bun` も同じ PR に入る
3. **本番**（root が要る・**人のいない時間に**。同期サーバーの再起動でルームが消える）:
   1. 公式の配布物（GitHub Releases の `bun-linux-x64.zip`）を `SHASUMS256.txt` と照合して取得する
   2. 今の `/usr/local/bin/bun` を `/usr/local/bin/bun-<旧版>` へ退避し、新しい実体に `install -m 755 <新しい実体> /usr/local/bin/bun` で
      入れ替える（入れ替えだけで再起動はしない。動いている実体へ `cp` で上書きすると `Text file busy` で失敗する）
   3. `TASUKI_SSH_HOST=<ホスト別名> ./deploy/deploy.sh timer` で、手元の新しい Bun でバンドルし直して再起動する。
      **手元の作業ツリーの同期サーバーと timer の画面がそのまま配られる**ので、配る元は「本番に出ている中身 ＋ Bun の変更だけ」の
      コミットにする（未配布の変更を混ぜない）。試験と E2E はソースを `bun run` で起動していて、バンドルを起動しないので、
      配る前に新しい Bun で `bun build` したバンドルを手元で 1 回起動して接続を確かめる（#668 のレビュー）。
      流す直前に `ssh <ホスト別名> "ss -Htn state established '( sport = :8787 )' | wc -l"` で WS が 0 本なのを見る
   4. `/proc/<PID>/exe --version` で動いている版を確かめ、`pnpm e2e:prod` を流す
4. PR をマージする

切り戻しは、退避した実体と、`deploy.sh` が退避した前の `server.js` の両方を戻して再起動します。

1. `sudo install -m 755 /usr/local/bin/bun-<旧版> /usr/local/bin/bun`（`cp` は同期サーバーが動いている間は
   `Text file busy` で失敗する。`install` は消してから作り直すので通る。#668 で確かめた）
2. `cp -p /opt/tasuki/server.js.bak-<日時> /opt/tasuki/server.js`（`deploy.sh` が配る前に作った退避。旧い Bun で作ったバンドル）
3. `sudo systemctl restart tasuki-sync` → `/proc/<PID>/exe --version` で旧版を確かめる

`deploy.sh timer` で戻さないこと。手元の Bun（新しい版）と手元の作業ツリーでバンドルし直すので、前の状態には戻らない（#668 の /code-review）。

## Caddy を上げる

Caddy も**本番・E2E・CI を同じ版に揃えて固定**しています。版の正本はリポジトリ直下の `toolchain.json` の
`caddy` の 1 か所で、E2E のハーネス（`e2e/harness/paths.ts`）と CI のキャッシュの鍵はそこから読みます。
版が違うと、本番でだけ効かない書き方が緑のまま出ます（#434 で 2.6.2 と 2.11.4 の差を踏みました）。

本番の Caddy は他のサイトと共用で、Caddy 公式の apt リポジトリ（`dl.cloudsmith.io/public/caddy/stable`）
から入れています（2026-10-25 に Debian の 2.6.2 から 2.11.7 へ切り替え、2026-11-22 に 2.11.9 へ上げた。#668・`v4.7.1`。
上げた理由は、2.11.7 のビルドに使われた Go 1.26.8・`golang.org/x/net` v0.59.0 に HTTP/2 サーバーの脆弱性が残っていたこと）。このリポジトリは
unattended-upgrades の対象外で、さらに `apt-mark hold caddy` で止めています。他のサイトの作業で
`apt upgrade` を流しても上がりません。**上げるときは手で**次を済ませます。

1. **手元**: 本番の設定一式（`/etc/caddy/Caddyfile` と `/etc/caddy/tasuki/`）を写し、今の版と新しい版の両方で
   `caddy adapt` の結果と、起動したときの応答（状態コード・ヘッダー・本文）を比べる。他のサイトの設定も含める。
   `/ws` の先に受け取ったヘッダーを返すだけのサーバーを置き、偽の `X-Forwarded-For` が実際の接続元で
   上書きされることも比べる（IP 単位のレート制限の前提・#103）
2. **E2E と CI**: `toolchain.json` の `caddy` を新しい版へ上げる PR を出し、手元と CI の E2E を通す。**この PR はまだマージしない**
3. **本番**（root が要る・**人のいない時間に**。Caddy の再起動で全サイトが数秒止まる。同期サーバーは再起動しないので
   ルームは残るが、**全員の WebSocket が同時に切れる**。画面は 1→2→4→8 秒と間を空けて繋ぎ直し
   （`packages/sync-client/src/backoff.ts`）、Check-in Cards は切断から 10 秒で回が自動で開く
   （`CHECKIN_DISCONNECT_REVEAL_GRACE_MS`）。8787 の WS が 0 本なのを確かめてから流す）:
   1. 今の版の deb を版を指定して取っておく（`apt-get download caddy=$(dpkg-query -W -f='${Version}' caddy)`。
      版を付けないと新しい版の deb が来て、切り戻せなくなる）。`/usr/bin/caddy` と `/etc/caddy` も退避する
   2. 入れる前に、新しい版の deb を `apt-get download caddy=<新版>` で取り、`dpkg-deb -x` で一時ディレクトリへ
      展開して、その本体で `caddy validate --config /etc/caddy/Caddyfile` を通す（caddy ユーザーで実行する）
   3. `apt-mark unhold caddy` → `apt-get install -o Dpkg::Options::=--force-confold caddy=<新版>`
      （今の Caddyfile を残す。付けないと設定ファイルの置き換えを対話で聞かれる）→ `apt-mark hold caddy`。
      **deb の postinst が自分で `try-restart caddy.service … || true` を流す**ので、`systemctl restart` は重ねない
      （重ねると 2 回切れる。#668 で postinst を読んで確かめた）。`|| true` のため起動に失敗しても apt は成功で終わるので、
      `systemctl is-active caddy` と `/proc/<PID>/exe version` で新しい版が動いていることを見る。
      途中で止まっても `apt-mark hold caddy` を戻す
   4. 各サイトの状態コードと `pnpm e2e:prod` で確かめる。`caddy build-info | grep -E '^go|caddy/v2|golang.org/x/net'` で、ビルドに使われた Go と依存の版も見る
      （脆弱性が Caddy 本体でなく Go や `golang.org/x/net` の側にあることがある。#668）
4. **すぐに** PR をマージする。本番を上げてからマージまでの間は、main の E2E が古い版のままになる。
   その間は Caddy の設定（`deploy/caddy/`）に触る PR をマージしない

切り戻しは、`apt-mark unhold caddy` → 退避した deb を `apt-get install --allow-downgrades -o Dpkg::Options::=--force-confold`
で入れ直す → `apt-mark hold caddy` → `systemctl restart caddy` です。E2E の版も戻します。
`apt-get update` が `EXPKEYSIG` で落ちたら、`/usr/share/keyrings/caddy-stable-archive-keyring.gpg` の署名用の
副鍵の期限が切れています。公式の `gpg.key` を取り直し、主鍵の指紋（`6576 0C51 EDEA 2017 CEA2 CA15 155B 6D79 CA56 EA34`）を
確かめてから置き換えます（2026-10-25 に踏みました）。

## 同一 IP の同時接続数制限（#143）

**同一送信元 IP からの 443 同時接続を 80 本までに制限する。** 適用は
`deploy/firewall/connlimit.sh`（**実際に効く値の正本はこのスクリプトの `CONNLIMIT_MAX`**）。

### 何の対策か

同時接続上限（`MAX_CONNECTIONS`・本番 200）は**グローバルで IP 単位ではない**ため、
単一 IP が枠を占有すると正規利用者を締め出せる（ADR 0011 脅威 S7）。それをネットワーク層で止める。
**アプリ側の IP 単位レート制限（#103）とは別軸**である —— あちらは入室・解錠の**失敗回数**、
こちらは**同時接続数**を見る。

### 上限を 80 にした根拠

1 人あたり約 2 接続（HTTP/2 多重化）なので、**同一拠点 40 人までは無傷**。
グローバル 200 枠に対して単一 IP が取れるのは 40% までで、独占はできない。
想定より大きい拠点が出たら緩める。**値を変えるときは、このスクリプトとこの節の両方を直すこと。**

### 使い方（root が要るので利用者のターミナルで実行する）

```bash
scp deploy/firewall/connlimit.sh niku9:~/connlimit.sh
ssh -t niku9 'sudo bash ~/connlimit.sh status'                          # 現状を見る
ssh -t niku9 'sudo bash ~/connlimit.sh apply --rollback-after 10min'    # 安全網つきで適用
# 正規利用に問題が無いことを確かめてから
ssh -t niku9 'sudo bash ~/connlimit.sh confirm'                         # 確定（自動巻き戻しを取消）
ssh -t niku9 'sudo bash ~/connlimit.sh rollback'                        # 手で戻す
```

- **22/tcp には触らないので SSH ロックアウトは起きない。** 残るリスクは
  「上限が低すぎて正規利用者を締め出す」ことだけなので `--rollback-after` で安全網を掛ける
- `before.rules` / `before6.rules` は適用時に日付つきで退避される
- スクリプトは冪等。既に入っていれば何もしない

### ⚠ CDN・リバースプロキシを前段に置くときは必ず外す

**Cloudflare のような CDN を前に置くと、全利用者の接続が CDN の少数の IP から来る。**
その瞬間、この規則は**全員を 80 本で頭打ちにする**（同一 IP と見なされるため）。
前段を増やすなら、このルールを外すか、CDN の IP を除外する必要がある。
#103 が `X-Forwarded-For` の信頼で同じ構造の罠を持っているのと同じ形である。

**退避ファイルは apply のたびに増える。** `/etc/ufw/before{,6}.rules.bak-<日時>` が
溜まるので、確定後は古いものを消してよい（消さなくても動作には影響しない）。

**`--rollback-after` の機構は確認済み**（2026-09-06）。`status` を積んだ使い捨てタイマーを
1 分後に仕掛け、予約時刻ちょうどに発火して root でスクリプトが完走することを journal で確認した。
`rollback` も手で実行して動作を確認済みだが、**「タイマー経由で `rollback` が走る」という
組み合わせそのものは、まだ観測していない**。

ファイアウォールを触らずに機構だけ試すには次を使う（transient なので完走後に自動で消える）:

```bash
sudo systemd-run --on-active=1min --unit=rb-test /bin/bash ~/connlimit.sh status
sudo journalctl -u rb-test.service --no-pager -n 30   # 発火の証拠はここにしか残らない
```

### 踏んだ罠（2026-09-06）

**IPv4 と IPv6 でチェーン名が違う。** `before.rules` は `ufw-before-input`、
`before6.rules` は **`ufw6-before-input`** である。同じ名前を両方へ書くと
`ip6tables-restore: No chain/target/match by that name` で `ufw reload` が失敗し、
**壊れたルールファイルが残って以後の起動でも失敗し続ける**（実際に本番で踏んだ）。

スクリプトは 2 つの手当てを持つ。

- 書く前に `:<チェーン名>` がそのファイルで定義されているかを確かめ、無ければ**書き換えずに落ちる**
- `ufw reload` に失敗したら、**その場で退避から戻して** reload し直す

**検証は `/usr/share/ufw/iptables/before{,6}.rules`（パッケージ同梱・誰でも読める）で行うこと。**
`/etc/ufw/` は root でないと読めないが、未編集なら同梱テンプレートと同一である。
自分で作った「stock 相当」のファイルで試すと、この罠は見つからない。

**`ufw reload` は無効時に黙って飛ばされる。** `ENABLED=no` のとき reload は
`Firewall not enabled (skipping reload)` と出して**何もせず成功を返す**。この状態で
適用すると、古いルールが残っているだけなのに検証が通り「入った」と誤判定する。
さらに悪いことに、**ルール投入に失敗した `ufw reload` は ufw を無効のまま残す**。
本番で実際に起きた（不正な v6 ルール → reload 失敗 → `ENABLED=no`）。復旧は
`sudo ufw --force enable`。スクリプトは適用前に `ufw status` が active であることを
確かめ、無効なら何もせず落ちる。

### 守らないもの（限界）

- **QUIC / HTTP/3（UDP 443）は数えない。** 本ルールは TCP の connlimit である。
  WebSocket は TCP を通るので接続枠の独占は防げるが、UDP 側は射程外
- **複数 IP へ分散する攻撃者は防げない**（#103 と同じ限界。ADR 0011 決定4）
- **IPv6 側は現在不活性。** 本番にグローバル IPv6 が無いため（ULA のみ）。
  後で有効にしたときに静かに穴が開かないよう、`before6.rules` にも
  **/64 で丸めた**同じルールを先に入れてある（#103 決定 D1 と同じ丸め方）

## 秘密の取り扱い

**秘密はリポジトリに置かない。** 実体は VPS 上の env ファイルだけに存在する。

| 秘密 | 置き場 | 用途 |
|---|---|---|
| `ANTHROPIC_API_KEY` | `/opt/tasuki/tasuki-sync.env`（600） | AI お題生成の子プロセスへ渡す（Console の API キー。#459） |
| `AI_UNLOCK_KEY` | 同上 | AI 生成の解錠合言葉。**一様乱数で生成する**（`openssl rand -hex 20`）。長さ・文字種の規範は `docs/adr/0011-threat-model-and-data-classification.md` 決定5 |
| `ADMIN_TOKEN` | 同上 | 管理エンドポイントの認証 |

- **権限は 600 を維持する。** `setup.sh` が作成時に設定するが、手で編集した後も
  `ls -l /opt/tasuki/tasuki-sync.env` で確認する
- **配り方**: `ssh -t "$TASUKI_SSH_HOST" 'sudo -e /opt/tasuki/tasuki-sync.env'` で
  VPS 上で直接編集する。ローカルに控えを作らない。scp で送らない
- **中身をログ・Issue・PR へ貼らない。** 値が必要な話は「どの変数か」だけで書く
- **`deploy/<app>/app.env` は追跡下にある。ここに秘密を書かない**（配備設定のみ）

### 失効の手順

漏洩を疑ったら、**まず失効させてから原因を調べる。**

| 秘密 | 失効のしかた |
|---|---|
| `ANTHROPIC_API_KEY` | Anthropic Console（API keys）でキーを失効させ、新しいキーを発行して env を更新 |
| `AI_UNLOCK_KEY` | env の値を変えて `sudo systemctl restart tasuki-sync`。**利用者へ新しい合言葉を配り直す** |
| `ADMIN_TOKEN` | 同上（配り直しは運用者のみ） |

いずれも再起動を伴う。影響は前述の「[⚠ 再起動でルームは全消滅する](#-再起動でルームは全消滅する)」のとおり。緊急でなければ利用者のいない時間帯に行う。

**AI 機能を丸ごと止めたいとき**は `ANTHROPIC_API_KEY` か `AI_UNLOCK_KEY` の
どちらかを消して再起動する。どちらかが未設定なら AI は無効になり、解錠も常に失敗する
（`docs/timer/adr/0008`）。

### AI お題生成を OAuth トークンから API キーへ切り替える（#459・利用者の作業）

> **2026-11-22（`v4.7.0`）に、下の手順 1〜6 をすべて済ませた**（記録は [`RELEASES.md`](RELEASES.md) の `v4.7.0` の回と #459 のコメント）。以下は記録と、組み直すとき（キーを発行し直す・別の環境で同じ切り替えをする）の手順として残す。

リポジトリは `CLAUDE_CODE_OAUTH_TOKEN` を読まなくなった。本番で次を**利用者が**行う
（Claude はサーバーの env を触らない）。決定の記録は `docs/adr/0012` の追記（2026-11-19・#459）。

⚠ **切り替わるのは、#459（PR #646）を含む同期サーバーを配ったときである。** それより前の版（`v4.6.1` まで）は
`CLAUDE_CODE_OAUTH_TOKEN` だけを読み、`ANTHROPIC_API_KEY` を読まない。古い版のまま旧トークンの行を消して
`systemctl restart` だけを流すと、**AI は無効になる**。新しい版は旧トークンを読まず、子プロセスにも渡さないので、
2 本を並べて置いても害は無い。そこで、キーを先に足し、旧トークンは新しい版を配って確かめてから消す。

1. Anthropic Console で、Max（または Team）プランに連携した組織の API キーを発行する。
   **自動チャージは無効**にする（クレジット切れで生成が止まり、定型へ縮退する。プランへの追加課金は無い）
2. `ssh -t "$TASUKI_SSH_HOST" 'sudo -e /opt/tasuki/tasuki-sync.env'` で `ANTHROPIC_API_KEY` を**追記する**
   （600 を維持）。`CLAUDE_CODE_OAUTH_TOKEN` の行はまだ消さない。再起動もしない（動いている古い版は旧トークンで動き続ける）。
   置けたかは、値を出さずに件数だけで確かめる。4 つとも `1` と出ればよい
   （前の 2 つは行の数で、重複が無いこと。後の 2 つは値が既定の形 `sk-ant-` で始まる行の数で、空・引用符つき・空白だけの値は数えない）:
   `ssh -t "$TASUKI_SSH_HOST" 'sudo ls -l /opt/tasuki/tasuki-sync.env; sudo grep -c "^ANTHROPIC_API_KEY=" /opt/tasuki/tasuki-sync.env; sudo grep -c "^CLAUDE_CODE_OAUTH_TOKEN=" /opt/tasuki/tasuki-sync.env; sudo grep -c "^ANTHROPIC_API_KEY=sk-ant-" /opt/tasuki/tasuki-sync.env; sudo grep -c "^CLAUDE_CODE_OAUTH_TOKEN=sk-ant-" /opt/tasuki/tasuki-sync.env'`
   （sudo がパスワードを聞くので、端末の付いたシェルで流す）
3. #459 を含む同期サーバーを配る（`deploy.sh timer`。ルームが全消滅するので利用者のいない時間帯に。
   ほかのアプリと配る順は、その回の注記に従う）。すでに #459 を含む版が動いているなら `sudo systemctl restart tasuki-sync`
4. 本番で確かめる（**5・6 へ進む前に**。ここで AI が無効なら、旧トークンが残っているうちに旧版へ戻せる）:
   - 起動ログ（`journalctl -u tasuki-sync`）の `ai` の行が `enabled=true` である（キーか解錠の合言葉のどちらかが欠けると false）。
     `enabled=false` で `ai-legacy-oauth-token-ignored` の警告も出ていたら、キーの行が無いか値が空のまま配っている（2 をやり直し、新しい版はもう動いているので `sudo systemctl restart tasuki-sync` で読み直させる）
   - AI の生成が成功する（お題ツールで解錠して生成する。キーの値そのものの誤り・失効は、ここでしか分からない）
   - Console の使用量（クレジット）が減り、プラン側の Claude Code 使用量が増えない
   - Console の自動チャージが無効（または意図した上限）である
   - **API キーだけで認証されていること**: `claude` の子プロセスは本番の HOME（`/opt/tasuki/claude-home`）の
     資格情報を持ち得る。それが先に使われてプラン側へ精算されていないかを、上の使用量の増減で見る
     （手元では測れない。プラン側へ付くなら、HOME の資格情報を外す）
5. 4 を確かめてから、env の `CLAUDE_CODE_OAUTH_TOKEN` の行を消す（新しい版は読まないので、再起動は要らない）。
   消した後で同期サーバーを #459 より前の版へ戻すと（`server.js.bak-*` からの切り戻し）、AI は無効になる
6. 旧 OAuth トークン（`claude setup-token` で発行したもの）を失効させる

## SSH の準備

`deploy.sh` は `rsync` / `scp` / `ssh` を非対話で叩くため、**パスフレーズ無しの鍵**を
使うか ssh-agent に載せておく。

```
# ~/.ssh/config
Host <ホスト別名>
  HostName <VPS の IP>
  User <ログインユーザー>
  IdentityFile ~/.ssh/<鍵>
  IdentitiesOnly yes
```

`deploy.sh` は SSH 先で `sudo systemctl restart` を実行する。一般ユーザーで運用する
場合は passwordless sudo が必要（`setup.sh` が設置する）。

## ファイル

```
deploy/
├── README.md                このファイル（共通手順の正本）
├── RELEASES.md              配った回ごとの記録（新しい回が上）
├── deploy.sh                共通ドライバ:  ./deploy/deploy.sh <app>
├── setup.sh                 共通 VPS セットアップ:  sudo bash setup.sh <app>
├── lib/common.sh            app.env の読込・検証
├── caddy/                   サイトブロックと設置手順
└── <app>/
    ├── app.env              このアプリの値（唯一の定義場所）
    ├── service.tmpl         systemd ユニットのテンプレート
    ├── env.example          env のテンプレート（実体はコミットしない）
    ├── caddy/*.conf         Caddy 断片
    └── NOTES.md             このアプリ固有の経緯・注意
```

## 自動化していない作業

**デプロイの自動化は行わないと決めています**（[`docs/adr/0009`](../docs/adr/0009-ci-scope-and-checks.md) D5）。
再起動で稼働中のルームが全消滅するため、実行のタイミングは利用状況を知っている人が判断します。
CI から自動デプロイもしません。

`deploy/deploy.sh` が行うのはアプリ 1 つ分のビルド・転送・再起動だけです。
次は**すべて手作業**です。

| 作業 | 内容 |
|---|---|
| Caddy 断片の設置 | `deploy/caddy/tasuki.conf` をサーバーへ置き、旧ファイルを消す |
| 反映前の検証 | `caddy validate` を通してから reload する |
| 全アプリの一括切替 | 一括の手段は無い。`deploy.sh` をアプリごとに叩く |
| 切り戻し | スクリプト化していない。本 README の手順を手でたどる（**退避だけは `deploy.sh` が行う**・#146） |
| デプロイ後の検証 | 配信ハッシュの一致・`/ws` の応答（唯一の WS 入口。#95 S5c）・各アプリの公開パスの応答は、人が `pnpm verify:prod` を流して確かめる（#675。上の「[動作確認](#動作確認)」。`deploy.sh` はこのコマンドを案内するだけで実行しない）。**起動の確認（`is-active` 2 回と `NRestarts`）だけは `deploy.sh` が実行する**（#146） |
| 配る順・タグ・記録 | 人が決めて書く。たどる項目は上の「[配る時の確認の一覧](#配る時の確認の一覧)」。前のタグからの変更の一覧だけは `pnpm changes:since <前のタグ>` が出す（順は出さない） |

（各アプリの公開の状態は冒頭の表、配った回の記録はその下の注記を見る。2026-10-30 の `v4.5.0` で 7 本すべてが公開中）

最後に、配るアプリをすべて出し終えてから、サイト全体を外から通しで確認します（`--e2e` は、ハッシュ・公開パス・`/ws` が揃っているときだけ、続けて `pnpm e2e:prod` を流します）。

```bash
TASUKI_E2E_BASE_URL=https://<公開ドメイン> pnpm verify:prod --e2e
```

## トラブルシュート

| 症状 | 原因と対処 |
|---|---|
| `ERROR: 接続先が未設定です` | `TASUKI_SSH_HOST` を指定する。既定値は意図的に置いていない |
| `systemctl start` が即失敗する | ユニットの `ExecStart` の bun パスが実際と違う。`which bun` に合わせる（`BUN_PATH=` で指定可） |
| リモートでパスワード入力待ちになる | passwordless sudo が未設定。`setup.sh` を実行する |
| `/ws` が 426 でなく 200 を返す | Caddy の包括フォールバック（`90-*.conf`）が先に評価されている。断片の順序を確認（`deploy/caddy/README.md`） |
| 配信中のハッシュがローカルと違う（`pnpm verify:prod` が「ずれ」と出す） | rsync が失敗しているか、web root が想定と違う。`app.env` の `WEB_ROOT` を確認。配った後に手元で `pnpm build` し直していれば、手元の方が変わっている |
| `pnpm verify:prod` が「手元の … がありません」と出す | 手元にビルドが無い。配った端末で流すか、配ったコミットを `pnpm build` してから流す |
