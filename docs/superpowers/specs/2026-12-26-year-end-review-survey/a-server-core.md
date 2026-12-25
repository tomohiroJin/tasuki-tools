# A. 同期サーバーと core（`apps/tasuki-sync/src`・`packages/*`。ui・web-kit・invite-ui を除く）

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。
> #856 段 0 の領域ごとの報告。進める順と扱いの正本は [`../2026-12-26-year-end-review-survey.md`](../2026-12-26-year-end-review-survey.md)。
> 根拠の欄の `c-*.mjs`・`c-*.txt`・`dup.json`・`d-copy`・`clean.log`・`summary.json` は計測の作業ファイルで、リポジトリには入れていない（残したのは同じ置き場のスクリプト 2 本と `node-env-tests.md` だけ）。

基準: main `a476c6e79`。読み取りと計測だけで、テスト・型検査・変異検査は流していません。
「事実」は読んだか数えたもの、「推測」はそう書きます。パス列の `sync/` は `apps/tasuki-sync/src/` の略です。

## 1. 結論

1. いちばん効くのは、道具を足すたびに写している**配信の骨**（A1）と、道具ごとに手で足す**破棄・組み立ての中央 2 ファイル**（A2）です。直近の道具 4 つ（うちわけ・ダイス・あみだ・投票）は、どれも `destroy-room.ts` と `create-sync-server.ts` を開いています。
2. すぐ直せるのは、**到達しない分岐**（A3）、検査の写し（A4）、保管 8 本の同形と `remove`/`delete` の不揃い（A5）です。
3. ファイルを分ける価値があるのは `timer-snapshot-dto.ts`（A6）と `checkin-handlers.ts`（A7）です。`handlers.ts` は `removeFromRoom` だけ切れます（A10）。`poker-handlers.ts` は今回も分けません。
4. core の状態遷移は、純関数・`Result`・網羅の型・性質テストで概ね守られています。大きいだけの `evolve.ts`・`decide.ts`・`agenda.ts`・`amida.ts` は直しません。
5. 候補は 11 件です。wire を変えるものはありません。変異のパッチが多く当たるのは A1（最大 20 本）・A2（最大 16 本）・A6（11 本）です。

## 2. 直す候補（効果 ÷ 量の順）

「パッチ」は、そのファイルを書き換える `scripts/mutations/*.patch` の本数です（`git grep -hE '^\+\+\+ b/…' -- scripts/mutations | sort | uniq -c`）。
動かした行に当たらないパッチは無事なので、本数は**作り直しの上限**です。

| ID | 場所 | 困ること（具体例） | 直し方 | 効果 | 量 | 危険・パッチへの影響 | 根拠 |
|---|---|---|---|---|---|---|---|
| A1 | `sync/application/{vote,checkin,dice,amida}-broadcast.ts`（受け手ごと）と `{agenda,roulette,track,topic}-broadcast.ts`（全員同報） | 「ルームが消えていたら状態を置かない」「宛先はその道具の接続だけ」「無ければ初期状態を置いてから本人へ送る」という決めが、道具の数だけ写されている。1 本だけ直り残ると、破棄したルームに状態が残るか、ほかの道具の接続へ届く。道具を足すたびに 1 本増える | 受け手ごと用の骨を 1 つ作る。道具は、道具の ID・保管・初期状態・`frameFor(room, state, viewerId)` だけを渡す。同報用は 2 つめの骨にするか、1 つめが済んでから判断する。席・在席・時刻など 1 回の配信で 1 度だけ計算する値は、道具の側が先に作れる形にする。`tool-message-handler.ts`（#723）と同じ考え | 大 | M | パッチ: 受け手ごと 12 本（amida 5・dice 3・vote 2・checkin 2）、同報 8 本（topic 5・ほか各 1）。topic は全ツールの接続へ配るので宛先が違い、無理に同じ骨へ入れない。伏せた情報を守る場所なので、道具ごとの投影の試験はそのまま残す | 事実: `vote-broadcast.ts:36-64`・`checkin-broadcast.ts:33-61`・`dice-broadcast.ts:35-63` を読み比べ、違いは道具名・初期状態・`toView` の第 3 引数だけ。「消えていたら置かない」の注記は 8 本すべてにある（`git grep 消えていたら`） |
| A2 | `sync/application/destroy-room.ts:43-206`・`sync/create-sync-server.ts:73-74,123-124,275-287,335`・`sync/adapters/ws/raw-tools.ts:14-28` | 道具を 1 つ足すと、`destroy-room.ts` で import・型の欄・分割代入・呼び出しの 4 か所、`create-sync-server.ts` で import・`ToolParts`・組み立て・`parts`・`mergeDisjoint`・`raw` の 6 か所を手で足す。「optional にしてはならない（理由は rounds と同じ）」の注記も欄ごとに写る。足す手順の正本（`raw-tools.ts` の 5）は「破棄の束への 1 行」とだけ書き、`destroy-room.ts` を開くことが分からない | 道具の部品（`assembly/*.ts`）が返す `destroy` を、`{ stop(code), remove(code) }` の 2 段の必須の形にする。**`stop` も省略可にしない**（止めるものが無い道具は、空の処理を明示する）。省略可にすると、猶予や予約を持つ道具の止め忘れが型検査を通る（`destroy-room.ts` の「optional にしてはならない」と同じ理由）。破棄は `parts` を回し、**全部の stop → 全部の remove** の順を守る。`mergeDisjoint` と `raw` も `parts` から作る。鍵の漏れは `ToolParts` の型で落とす。手順の正本も合わせて直す | 大 | M | パッチ: `destroy-room.ts` 11 本・`create-sync-server.ts` 5 本。`destroy-*-keeps-*` の変異は 1 行を消す形なので、置き場を `assembly/` へ移して作り直す。順序（発火しうるものを先に止める）を崩さない。名簿・timer・token・presence は道具でないので個別に残す。`audit-assembly-wiring.mjs` が読む形を先に確かめる | 事実: `git show --stat 819956308 8a487b8c4 245a8d7cc e4da79143 -- …` で、道具 4 つとも両方のファイルを変更（`destroy-room.ts` は +9・+9・+9・+17）。2026-11-17 以後の変更回数は `create-sync-server.ts` 8・`raw-tools.ts` 7・`destroy-room.ts` 6 で、担当範囲の上位 3 つ |
| A3 | `sync/application/poker-room-entry.ts:210-229,242,257`・`poker-handlers.ts:438-457` | `stillRegistered` は常に真、`current ?? state` の右辺は評価されないと、コード自身が書いている。残した理由は「S5 で遅延生成が入ると再び到達しうる」だが、S5b は済んだ。読む人は、起きない経路のための長い注記と `persist` 引数を毎回追う | `persist` 引数と `stillRegistered` を消す。`detachFromCurrentRoom` の後の**読み直しは残す**（切断による自動公開を消さないため）。無いときは `room-not-found` を返す 1 本にする | 中 | S | パッチ: `poker-handlers.ts` 5 本・`poker-room-entry.ts` 0 本。`completeJoin` に当たる m1763・m1764 は文脈の行がずれうる。防いでいた欠陥（#165）は、注記の代わりに試験の題で残す | 事実: 上の行と、`loadState`（`poker-handlers.ts:288`）が `store.get` を同期に読み、遅延生成するのはラウンドだけであること。`persist`・`stillRegistered` に触れる試験は無い（`git grep`）。推測: 前提が切れたという判断は、この 2 点からのもの |
| A4 | `sync/application/poker-commit-room-action.ts:97-125` と `:258-276`、docstring は `:162-176` | 「参加済み → ルームがある → 名簿に居る」の 3 段の検査が、`commitRoomAction` と `remove-participant` の枝に写されている。片方だけ直すと、人を片付ける操作だけ別の応答になる。また `dispatch` の docstring が `ALLOWED_DURING_GAME` の docstring の真上に孤立している | 3 段の検査を `memberStateOf(ws)`（失敗なら応答して `undefined`）に出し、2 か所で使う。孤立した docstring を `createDispatch` の上へ戻す | 中 | S | パッチ 5 本（m394「名簿の検査を飛ばす」・m395 が近い）。`removeFromRoom` の二段目の守り（G-5）は意図したものなので消さない | 事実: 両方の範囲を読み比べ、コードと文言の定数が同じ |
| A5 | `sync/adapters/in-memory-{agenda,amida,checkin,dice,roulette,topic,track,vote}-store.ts`（各 22 行）と `sync/ports/<同名>-store.ts`（各 12 行） | 8 組が型名以外同じ。消すメソッドは `delete` が 4 つ（amida・checkin・dice・vote）、`remove` が残りで、`destroy-room.ts:193-203` に 2 つの名前が混ざる。道具を足すたびに、写すファイルが 2 つと試験が 1 つ増える | 総称の `RoomStateStore<T>`（ポート）と `InMemoryRoomStateStore<T>`（アダプタ）を 1 つずつ作り、名前を `remove` に揃える。道具ごとのポートは型の別名にするか消す。A2 と同じ PR か直前に入れると、破棄の形が 1 つになる | 中 | S〜M | パッチ: 保管のファイルには 0 本。`delete` を消す `destroy-room.ts` の変異（checkin・dice・vote・amida）は作り直す。試験の import が 20 ファイル前後変わる。寿命や初期化に固有の規則がある rooms・timers・rounds は入れない | 事実: `diff in-memory-vote-store.ts in-memory-agenda-store.ts` は型名・注記・`delete`/`remove` だけ。`git grep` で消すメソッド名を数えた。使い手 8・各 20 行以上なので ADR 0007 の基準を満たす |
| A6 | `sync/application/timer-snapshot-dto.ts:158-309` | wire の写しのファイルに、「誰が在室か」（`occupants`）・「どの席を飛ばすか」（`computeIneligibleIndices`・`seatSkipReason`）・`rotationDisplayNames` という**判定**が同居する。自動交代や退出の規則を直す人が DTO を開き、wire を直す人が交代の規則を開く。冒頭には wire の変更の台帳も長く続く | 判定を `seat-eligibility.ts`（飛ばす席・在席）と `occupants.ts`（在室者・表示名）へ移し、DTO は `buildTimerSnapshotRoom` だけにする。中身は変えない | 中 | S〜M | パッチ 11 本。移す行に当たるものは作り直す。予告（`nextIndex`）と実際の交代が同じ判定を使う性質を保つ | 事実: 判定だけを取り込むファイルは `break-after-switch.ts`・`scheduler-sync.ts`・`room-removal.ts`・`participant-remove.ts`・`after-effects.ts`・`preconditions.ts`・`apply-room-level-event.ts` の 7 つ。写しを使うのは `room-join.ts` と `timer-seat-broadcast.ts`（`handlers.ts` も取り込む）。2026-11-17 以後の変更は 4 回 |
| A7 | `sync/application/checkin-handlers.ts:112-191` | コマンドの処理と、切断による自動公開の猶予（予約の表・回ごとの在席の記録・期限切れの測り直し）が 1 つのクロージャにある。猶予の規則（ADR 0028）だけを読みたいときも、コマンドの処理と混ざる。うちわけの同種の猶予は `track-auto-stop.ts` に分かれている | 猶予を `checkin-reveal-grace.ts` へ出す（`finish`・`rosterChanged`・`clearRoom`・`clearAll`）。うちわけと同じ並べ方にし、**猶予の共通化はしない**（張り直しの規則が逆: うちわけは最初の時刻を保ち、チェックインは張り直す） | 中 | M | パッチ 4 本（m507・m523・m1777・m2314 のうち猶予の 3 本が移動先へ）。コマンドの処理と猶予が同じ `finish` を通ることを保つ | 事実: 上の行と `track-auto-stop.ts` の読み比べ。2026-11-17 以後の変更は 4 回 |
| A8 | `packages/amida-core/src/amida.ts` の `start` と `packages/amida-core/src/draft.ts:246` の `startBlockOf` | 「始められない理由」の判定と順が、サーバー用と画面用に 2 つある。コメントは「同じ順」と書くが、2 つを突き合わせる試験が無い。片方だけ直すと、画面では押せるのにサーバーが拒む | 同じ入力を両方へ渡し、理由とエラーコードが対応することを見る**性質テストを 1 本**足す。関数の統合はしない（`start` は行の検査と人数の検査の間に `AMIDA_DRAFT_CHANGED` の照合を挟むので、まとめると応答の優先順が変わる） | 中 | S | 製品コードを変えないのでパッチへの影響は無い | 事実: 2 つの関数の読み比べ。`startBlockOf` の試験は `draft.test.ts:260-269` と `guests.test.ts:335-339` で、どちらも単独の例 |
| A9 | ① `track-handlers.ts:60`・`agenda-handlers.ts:63` の `logger` ② `participant-remove.ts:88-91` ③ `hub-handlers.ts:266-270` ④ `packages/timer-core/src/decide.ts:48` の `config?` | 使われないものが「何かに使うはず」と読ませる。① は受け取るが書かない。② は境界で文字列に検証済みの値をもう一度 `typeof` で見る。③ はコメント自身が「何も変えない」と書く保管。④ は `session.reset` の処理が読まない欄 | 4 つとも消す。② は `INVALID` の発行元が無くなるので、`errors.ts:189` と `error-code-coverage.test.ts:66` からも落とす | 小 | S | パッチ: hub 9・agenda 6・track 3 本のうち、文脈の行がずれるものだけ。③ は `put` の回数を数える試験が無いかを先に見る。④ は `config` を渡す試験が無いかを型検査で見る | 事実: ① `git grep logger`、② スキーマ（`schemas.ts:210-213`）と `git grep '"INVALID"'`（残りの試験の一致はルームコードの値）、④ `decide.ts:107-121` と、組み立て側（`build-domain-command.ts:43`）が `config` を渡さないこと |
| A10 | `sync/application/handlers.ts:383-436` の `removeFromRoom` | poker の画面から人を外す処理が、timer のコマンドの入口のファイルにある。退出の規則（`planRemoval`・`applyTimerRemoval`）は `room-removal.ts` にあり、poker の退出を追うと 3 ファイルをまたぐ | `room-removal.ts` の隣（例: `remove-from-room.ts`）へ、依存を引数で受ける関数として移す。`handlers.ts` は配線だけにする | 小 | S | パッチ: `handlers.ts` 3 本のうち m396・m398 が移動先へ。timer の無いルームで `timers.put` を呼ばない決めを保つ | 事実: 本文の読み取り。この関数は `handleRoomCommand` の流れを使わず、`commit`・`reconcileSchedule` を渡せば外へ出せる |
| A11 | `sync/application/schedule.ts:13-60` と `sync/application/agenda-deadlines.ts:17-60` | 「最大 1 秒刻みで待ち、毎回残りを計算し直す」という同じ計算が 2 つある。`TimerPort` の型は進行タイマーのファイルにあり、うちわけとチェックインがそこから取り込む | まず `TimerPort` を `sync/ports/timer-port.ts` へ移す（S）。待ちの統合は、`Scheduler` に触る用事ができたときに `makeAgendaDeadlines` を時計を引数で受ける形へ広げて使う | 小 | S（型だけ）／M（統合） | パッチ: `agenda-deadlines.ts` 2 本・`schedule.ts` 0 本。統合すると timer の `setTimeout` を直に差し替える試験に響くと推測。壁時計と単調時計を取り違えない | 事実: 両ファイルの読み比べ（`MAX_TICK_MS` が `schedule.ts:13` と `agenda-deadlines.ts:31`） |

**進める順の提案**: A3・A4・A9（小さい片付け）→ A5 → A2 → A1 → A6・A7。A8・A10・A11 は独立です。
A2・A5 は同じ行を触るので、並行させず続けて入れます。

**文書のついで**: `tool-channel.ts` の冒頭は受け口を「6 つ」と書き、track・dice・vote・amida が抜けています。`poker-handlers.ts` の冒頭は、無くなった置き場 `../ports/round-store.ts` を指します（いまは `ports/poker-round-store.ts`）。そのファイルを触る PR で直せば足ります。

## 3. 見たが直さないものと理由

| 対象 | 理由 |
|---|---|
| `poker-handlers.ts`（558 行）の分割 | #482 の判断を維持。入室と操作は #723 で既に別ファイル。残りは `loadState`・`commit`・切断・予約が同じ保管と接続表を共有し、分けると引数の受け渡しが増える。A3 で薄くなる |
| `handlers.ts` の `handleRoomCommand` | 読む → 判定 → 適用 → 保管 → 予約 → 通知の 1 本の流れで、変える理由は 1 つ。切れるのは A10 だけ |
| `ws-adapter.ts` の `buildChannels`（209 行目から） | `Bun.serve` の寿命とは別の話だが、道具の列挙は既に表（`raw-tools.ts`）から導いていて、道具を足しても開かない。移す得が小さく、パッチは 13 本ある |
| `evolve.ts`・`decide.ts` | イベント・コマンドごとに縦に並ぶだけで、筋は 1 つ。パッチは 28 本・25 本 |
| `aggregate.ts` のランダム交代、`schemas.ts` の入出力の分割 | 分けられるが、読みにくさの具体例を見つけていない。サブパスの入口として公開済みで、影響が画面まで広がる |
| `evolve` の使わない引数 `_now` | 不要だが、試験の呼び出しが 17 ファイルに約 170 行あり、得に見合わない |
| `roulette.ts` に投影が同居（375・418 行目） | ほかの core は `projection.ts` に分けている。揃えるだけでは困りごとが減らず、パッチは 33 本 |
| `agenda.ts`・`amida.ts`・`track.ts`・`edit.ts`・`round.ts`・`card-game.ts` | 遷移が操作ごとに並び、純関数で `Result` を返す。変える理由は道具の規則だけ |
| 道具のハンドラの末尾（在席 → 適用 → 失敗か、同じ参照なら本人だけ、違えば保管と配信） | 1 つ 10〜15 行で、ack・期限・猶予・「何も返さない」の差がある。まとめると分岐の引数が増える |
| 連打の歯止め（ダイス・あみだ・持ち帰り箱） | 鍵の作り方と「成功時だけ数える」が似るが 20 行未満で、容量と理由は道具ごとに違う |
| 名簿の引き方の小さな写し（`ownerOf`・`idsOf`・`seatsOf`・`hubConnectionsOf`） | 1〜3 行。A1 で配信に触るときに、room-core の `findParticipantByConnId`・`connectionsIn`・`isPresentIn` へ置き換えれば足りる |
| `*_INVALID_RANDOM` → `INTERNAL_ERROR` の読み替え（ダイス・チェックイン・あみだ） | 各 1 行。poker の `shuffle` は乱数の範囲を確かめないが、本番の乱数源は 1 つで、破れた例は無い |
| `ports/*-server-msg.ts` の型の書き方が 2 通り | 型だけで、実行時の困りごとが無い |
| ルーム共通の処理がエラーの型と文言を `@tasuki/timer-core` から取る（`create-room.ts:21`・`join-room.ts:27`・`hub-handlers.ts:32`・`takeaway-handlers.ts:29`） | 言葉の置き場としてはずれているが、移すと全画面の文言表に響く（推測で L）。リーンコーヒーを足す妨げにはならない |
| `display-name.ts` | 長さの大半は、なりすまし対策の理由。規則は 1 か所にあり、試験が文字を走査している |

**DbC の見立て**: 生成した入力や種つき乱数の試験は、agenda・amida・checkin・dice・poker・roulette・timer・track・vote の各 core にあります（`git grep -lE "fast-check|lcg\("`）。
poker はトランプの部分（`card-game-bounds.test.ts`）だけで、見積もりの `round.ts` には、この検索で見つかる性質テストがありません。壊れた例は見つけていないので、候補には入れていません。

## 4. 見られなかった範囲

- **本文を読んでいない**: `claude-cli-topic-provider.ts`、`packages/sync-client` の `connection.ts` 以外、`topic-core` の `prompt.ts`・`fallback.ts`・`topic-render.ts` と定型文データ、`packages/markdown`・`dev-hub-redirect`・`test-css`
- **一部だけ見た**: `rate-limit`、各 core の `schemas.ts`・`errors.ts`・`error-messages.ts`（出力が途中で切れた）、`timer-core` の延長と記録、`dice-core/spec.ts`、`poker-core/protocol.ts`、`room-core/wire.ts`
- **流していない**: 型検査・テスト・変異検査。A3 と A9 の「到達しない」「使わない」は、読み取りと `git grep` による判断です。直すときに、消して型検査と試験が通ることで確かめてください
- **パッチの本数**はファイル単位です。候補の行に実際に当たる本数は、直した後に `node scripts/mutation-patch-check.mjs` で分かります
