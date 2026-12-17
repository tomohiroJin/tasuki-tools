# 配布の記録

本番へ配った回ごとの記録（日付・タグ・配った順とその理由・確かめた結果）。新しい回が上。

- **いつ読むか**: 前の回にどの順で配り、何を確かめ、どこで手順から外れたかを知りたいとき。配る手順そのものは [`README.md`](README.md) の「[配る時の確認の一覧](README.md#配る時の確認の一覧)」
- **足し方**: 配った回の文書 PR で、先頭（この案内の直後）に引用ブロックを 1 つ足す（[`README.md`](README.md) の「配る時の確認の一覧」の「記録」）。過去の回は書き換えない
- **読み方**: #723 で `README.md` の「アプリ一覧」の直後から字面のまま移した。文中の「上の」「下の」「冒頭の」は `README.md` の節を指す（節へのリンクは `README.md` へ向けてある）。道具ごとの記録は各 `<app>/NOTES.md`

> **#725（ダイス）・#573（Quick Vote）・#735（あみだくじ）の初公開と、#741（持ち帰りの箱）・#738（説明のページ）・#742（timer の延長）ほか、v4.8.0 以降の 48 PR は 2026-12-17 の夜にまとめて配った**（`v4.9.0`）。
> 用意の転送の前と `deploy.sh timer` の直前に 8787 の接続 0 本を確かめ、次の順に流した（Caddy の reload は timer の起動〈20:04:11〉の約 1 分後〈退避は 20:04:59〉で、その間に接続は確かめていない）。
> ① `deploy.sh timer`（20:04 JST・同期サーバーの再起動・PID 51008）→
> ② dice・vote・amida の初回の用意（root。`/var/www/tasuki-{dice,vote,amida}`・`85-dice.conf`・`87-vote.conf`・`88-amida.conf`・包括の `handle {` が 1 本か・validate・reload。
> 置いた直後に 3 つのパスが 404〈web root が空で断片が効いている〉を確かめた。退避は `/var/backups/caddy-v490-20261217-200459`）→
> ③ dice → vote → amida → poker → topic → roulette → agenda → checkin → track → landing。
> 同期サーバーを先にしたのは、新しい 3 つの道具（`?tool=dice`・`vote`・`amida`）に加えて #751・#752・#729・#772・#789 で wire が変わるため（[`dice/NOTES.md`](dice/NOTES.md)・[`vote/NOTES.md`](vote/NOTES.md)・[`amida/NOTES.md`](amida/NOTES.md) の順。#774 の問いなしの投票は同期サーバーが先が必須）。
> 新しい道具の断片を置いてから、その道具の配布までを続けて流した（空の web root を指す窓を短くする）。
> 行き先の表（`TOOL_DESTINATIONS`）が全道具の画面に入るので静的アプリは 11 本すべて配り、玄関の札と区画が変わる landing を最後にした。env・Bun・本番の `site.conf` は変えていない（`deploy/caddy/tasuki.conf` の差分はコメント 3 行だけ）。
> 配布のコマンドは Node 26.13.1 を `PATH` の前に付けて人が端末で流した（root の 1 本は `~/tasuki-release/v490/` に置いたスクリプト。置いた 4 ファイルの sha256 を手元と照合した）。
> 配った後は NRestarts=0（時間をおいて 2 回）・起動ログ `ai enabled=true`。`pnpm verify:prod --e2e` で 11 本のハッシュ一致（dice の 3D の遅延読み込みの塊を含む）・`/ws` 426。
> 説明のページ 4 つ（`/about/`・`/guide/`・`/privacy/`・`/contact/`）は 200 で玄関の HTML を返した。
> ⚠ **e2e:prod は 107 件中 106 passed・1 failed**（`e2e/specs/site-pages.spec.ts` の `@core`「説明のページは WebSocket を 1 本も開かない」）。
> 本番で `/privacy/` を直に開くと WebSocket は 0 本（3 回）。玄関からフッターで辿ると 5 回とも 1 本開き、そのうち 4 回は「ルームを作る」が見えた後・URL が `/` のとき（玄関の画面）に開いていた。
> 試験はボタンが見えてから数え始めるので、それを数えていた。説明のページの欠陥ではなく、試験が数え始めるのが早い（推測: 手元より遅い本番で、玄関の接続がボタンの後にずれた）。試験の直しは別の PR。

> **#476（うちわけ・track の初公開）・#677（全員を同じ道具へ呼ぶ）・#679（同期サーバーの Bun 1.4.4 → 1.4.5・PR #719）ほか、v4.7.1 以降の 36 PR は 2026-12-01 の未明にまとめて配った**（`v4.8.0`）。
> 同期サーバーと Caddy に触る直前ごと（①②③の前）に 8787 の接続 0 本を確かめ、次の順に流した。
> ① Bun の実体の入れ替え（root。ユニットの `ExecStart` が `/usr/local/bin/bun` を使うことを確かめ、1.4.4 を `/usr/local/bin/bun-1.4.4` へ退避）→
> ② `deploy.sh timer`（02:18 JST・同期サーバーを 1.4.5 のバンドルで再起動・PID 13396・退避は `/opt/tasuki/server.js.bak-20261201-021844`）→
> ③ track の初回の用意（root。`/var/www/tasuki-track`・`80-track.conf`・validate・reload。退避は `/var/backups/caddy-track-20261201-022005`）→
> ④ track → poker → topic → roulette → agenda → checkin → landing。
> 同期サーバーを先にしたのは、#683・#685・#700・#704 で wire が増えるため（[`track/NOTES.md`](track/NOTES.md) の順・上の「[全員を同じ道具へ呼ぶ](README.md#全員を同じ道具へ呼ぶ677)」）。
> 静的アプリは書体の base 層を作り直しているので全部配り、玄関に 7 枚目の札が出る landing を最後にした。
> ⚠ **下の「[Bun を上げる](README.md#bun-を上げる)」から 2 点外れた**（利用者の判断）。
> 1 つ目は、配る元を「本番の中身＋Bun の変更だけ」にせず、未配布の変更と 1 回にまとめたこと（同期サーバーの再起動を 1 回にするため）。
> 代わりに、同じソースを 1.4.4 でバンドルした控え（PR #719 の枝から作った控えと、マージ後の main を 1.4.4 でバンドルし直したものを `cmp` で比べて一致を確かめた）を VPS の `~/tasuki-release/v480/server.v480-bun144.js` に置き、
> Bun だけを戻すときは `bun-1.4.4` の実体とこの控えで戻す、とした（`server.js.bak-20261201-021844` は v4.7.1 の同期サーバーなので、Bun だけの切り戻しに使うと新しい画面と食い違う）。
> 2 つ目は、PR #719 を本番の後でなく前にマージしたこと（配る元を main の HEAD にするため。「配る時の確認の一覧」）。
> 配る前に、手元の 1.4.5 で同期サーバーの試験（1496 pass）と、1.4.5 でバンドルしたものを本番の形の env で起動した接続の確かめ（Origin・`X-Forwarded-For`・知らない道具の 1008・上限超えの 1009 ほか 8 項目）を済ませた。
> 配った後は `/proc/<PID>/exe --version` で 1.4.5・NRestarts=0・起動ログ `ai enabled=true`。`pnpm verify:prod --e2e` で 8 本のハッシュ一致・`/ws` 426・e2e:prod 71 passed（track の `@core` 4 本と、`/track/` を並べた `@smoke` 5 本が増えたので、前回の 62 より 9 本多い）。
> 配布のコマンドは人が端末で流した（root の 2 本は `~/tasuki-release/v480/` に置いたスクリプト）。

> **#668（Caddy 2.11.7 → 2.11.9・同期サーバーの Bun 1.4.3 → 1.4.4・PR #678）は 2026-11-22 の昼に配った**（`v4.7.1`）。
> 画面とメッセージの形は変わらない（上限を超えたフレームの close のコードだけが 1006 から 1009 になった。Bun の変更で、画面は close のコードを見ない）。
> root の作業は 2 本（Caddy の deb の入れ替え・Bun の実体の入れ替え）を人が端末で流し、そのあと `deploy.sh timer` で同期サーバーを 1.4.4 のバンドルで再起動した。
> timer の画面は `deploy.sh timer` で同じ中身を配り直した。ほかの 6 本の静的アプリは配り直していない。
> 流す直前ごとに 8787 の接続が 0 本なのを確かめた（Caddy の前・Bun の実体の入れ替えの前・`deploy.sh timer` の前）。
> Caddy は `build-info` で go1.27.3・x/net v0.60.0、状態コードは上げる前と同じ。Bun は `/proc/<PID>/exe --version` で 1.4.4・NRestarts=0。
> timer の画面のハッシュは、配ったビルド・本番の配信・Node 26 で作り直したビルドの 3 つで一致。⚠ 人の端末の配布は Node 22 で画面をビルドしていた（`toolchain.json` の宣言は Node 26.13.1。`deploy.sh` は版を確かめない）。
> 今回は中身が同じだったが、次からは `PATH=<Node 26 の bin>:$PATH` を前に付けて配る。e2e:prod は Caddy の後・Bun の後とも 62 passed。Bun 1.4.5 は #679。

> **#459（AI お題生成の認証を API キーへ）・#638（合言葉の設定を玄関へ）・#640（ルーレットの変わった動き）・#634・#635 ほか、v4.6.1 以降の 21 PR は 2026-11-22 にまとめて配った**（`v4.7.0`）。
> 新しいアプリは無く、`deploy/` の差分も文書だけなので root 作業は無し。wire が変わった PR の配る順の決まりを満たすよう、
> **roulette → timer → landing → topic → checkin → agenda → poker** の順に流した
> （#640 は roulette-web が先・同期サーバーが後〔[`roulette/NOTES.md`](roulette/NOTES.md) の「#640」〕、#638 は timer → landing を続けて〔下の「[合言葉の設定の移設](README.md#合言葉の設定の移設638)」〕、
> #634 は `topic.generate` に `category` を足し、#635 はやり方を 14 から 26 に増やして小見出しのくじのコマンド（`checkin.method.draw-side`・`draw-group`）を足したので、どちらも同期サーバーが先）。
> `roulette/NOTES.md` の冒頭の「未配布の変更がある静的アプリは landing の前に足す」（#94 の初回公開で、玄関に新しい札を出したときの決め）には従っていない。
> 今回は玄関に新しい札が無く、#638 が timer → landing を続けて流すことを求め、#634・#635 が静的アプリより同期サーバーを先に求めたので、静的アプリを landing の後に回した。
> 新しいアプリ（玄関の新しい札）を出す回は、#94 の決めをもう一度当てる。
> #459 は、配る前に本番の env へ `ANTHROPIC_API_KEY` を追記し、旧 `CLAUDE_CODE_OAUTH_TOKEN` を残したまま配った（下の「[AI お題生成を OAuth トークンから API キーへ切り替える](README.md#ai-お題生成を-oauth-トークンから-api-キーへ切り替える459利用者の作業)」の手順 2〜4）。
> 起動ログの `ai enabled=true`・本番での AI の生成・Console の使用量（反映は数分遅れた）を確かめてから、旧トークンの行を消して失効させた（手順 5・6）。
> 8787 の接続 0 本の時間帯に流し、7 本のハッシュ一致・NRestarts=0・`/ws` 426・e2e:prod 62 passed。配布のコマンドは人が端末で流した（手元の設定の deny のため）。

> **#482（アーキテクチャと設計原則の見直し）・#595（名簿の欄の IME の Enter・PR #627）ほか、v4.6.0 以降の 29 PR は 2026-11-18 にまとめて配った**（`v4.6.1`）。
> 新しいアプリは無く、`deploy/` の差分も文書だけなので root 作業は無し。wire は `packages/*-core/src` のスキーマに差分が無く、
> 同期サーバーに触れた PR（道具の列挙を寄せた #602・同期サーバーを分けた #611 ほか）もスキーマに触れておらず（#602 で変わるのは
> お題フレームの接続間の送信順だけ。#611 は「振る舞いと wire は変えない」としていた）、順を選ぶ必要は無かったが、
> 標準どおり同期サーバーを先にした（timer → poker → topic → roulette → agenda → checkin → landing）。
> 443・8787 とも接続 0 本の時間帯に流し、7 本のハッシュ一致・NRestarts=0・`/ws` 426・e2e:prod 62 passed。
> 配布のコマンドは v4.6.0 と同じく人が端末で流した（手元の設定の deny のため）。
> ⚠ タグ `v4.6.1` の本文の「timer の画面の大きいフックと部品（…）」は誤り。責務で分けた 6 つのフックと部品は、
> timer（use-timer-sync・RosterPanel）・玄関（use-hub-sync）・poker（useRoomEntry）・agenda（ScenarioBuilder）・
> roulette（RegularsSection）の 4 つの道具と玄関にまたがる（敵対的レビューで見つかった）。

> **#479（画面の崩れ）・#480・#465・#468・#469・#574 ほか、v4.5.0 以降の 66 PR は 2026-11-12 にまとめて配った**（`v4.6.0`）。
> 新しいアプリは無く、`deploy/` の差分も文書だけなので root 作業は無し。poker → topic → roulette → agenda → checkin → landing → timer
> の順に続けて流し、同期サーバーの再起動（ルームが消える）を最後の 1 回にした。7 本のハッシュ一致・NRestarts=0・e2e:prod 62 passed。
> ⚠ **この順は標準（同期サーバーが先・画面が後。[`../docs/guides/architecture.md`](../docs/guides/architecture.md)・`docs/adr/0026`・
> PR #466 の「配布の注意」）から外れていた。** `apps/tasuki-sync/src` に差分が無いことを「wire が変わっていない」と取り違えたためで、
> 実際には checkin のやり方の ID（`packages/checkin-core` の `METHOD_IDS`。コマンドとフレームの picklist）が 4 つ増えており、
> 新しい checkin 画面 × 旧い同期サーバーの窓では新しいやり方を選ぶと `INVALID_COMMAND` になる。接続 0 本の時間帯に数十秒で
> 続けて流したので害は無かった。次からは timer を先にし、wire の変化は `packages/*-core/src` のスキーマと各 PR 本文の
> 「配布の注意」で見る（敵対的レビューで見つかった）。配布のコマンドは人が端末で流した（Claude Code の手元の設定（追跡外の
> `settings.local.json`）が `ssh` と配布のスクリプトを deny していたため。`docs/adr/0032` の Claude Code のフックは人に聞く作りで、
> deny ではない。Codex の入口は deny）。

> **#406（Check-in Cards）・#447・#455・#403・#458 は 2026-10-30 にまとめて配った**（`v4.5.0`）。初回の用意（web root と
> `/checkin/` の断片）を root で済ませてから、timer → checkin → roulette → agenda → poker → topic → landing の順に流した。
> #455・#458 の「同期サーバーが先」に合わせて timer を先頭にした。記録は [`checkin/NOTES.md`](checkin/NOTES.md)。

> **#429 第 2 段（くりかえし #433）・フィードバック（#435）・#434（サイトの外側）は 2026-10-24 にまとめて配った**（`v4.4.0`）。
> web は timer → agenda → landing → poker → topic → roulette、続けて root で Caddy の 7 本を入れた。本番の Caddy 2.6.2 で
> 404 に immutable が付いたので、#437 の後に `site.conf` だけを入れ直した。手順と記録は [`agenda/NOTES.md`](agenda/NOTES.md)・
> [`caddy/README.md`](caddy/README.md) の「#434 の配布」。

> **#429（進行タイマー）は 2026-10-21 に配った**（`v4.3.0`）。初回の用意（web root と `/agenda/` の断片）を済ませてから、
> agenda → landing → timer の 3 本を続けて流した。手順は [`agenda/NOTES.md`](agenda/NOTES.md)。

> **#94（ルーレット）は、#91 の配布（2026-09-27）より後にマージした未配布分（PR #318〜#383）とまとめて、
> 5 アプリを 1 回で配った**（2026-10-14・`v4.1.0`）。順序は roulette → poker → topic → landing → timer で、`/roulette/` の断片を先に置いた。手順は [`roulette/NOTES.md`](roulette/NOTES.md)。

> **#91（お題）は 4 本をまとめて 1 回で配った**（2026-09-27）。順序は topic → poker → landing → timer で、
> `/topic/` の断片を先に置き、間を空けずに続けて流す。配布中の窓と手順は
> [`topic/NOTES.md`](topic/NOTES.md) の「配布の手順」にある。**`topic` だけ・`landing` だけを配らないこと** ——
> 玄関に 3 枚目の札が出るのに、同期サーバーがまだお題を知らない状態になる。

> **3 系統は 2026-08-28 に本番へ出た（#66）。** Planning Poker と玄関 LP はこのときが初回公開。
> 再起動でルームが全消滅するため、デプロイは指示を得てまとめて 1 回行う方針は変わらない。

> **#95 S2 で同期サーバーを 1 本に統合した。** `tasuki-sync`（8787）が timer と poker の
> 両方の WebSocket を受ける。`poker` は web を配るだけの静的アプリになり、`app.env` が
> `STATIC_ONLY=1` になった。旧ユニット `tasuki-poker-sync` の停止手順は
> [`poker/NOTES.md`](poker/NOTES.md) にある。**timer の再起動で poker のルームも消える**
> ようになったので、デプロイの重さは 2 アプリぶんに増えている。
>
> **切り替え時は実 env の `MAX_CONNECTIONS` を手で直すこと**（同 NOTES の手順 1）。
> `setup.sh` は既存の env を上書きしないので、`env.example` を直しただけでは届かない。
