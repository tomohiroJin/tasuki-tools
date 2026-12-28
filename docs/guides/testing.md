# テストと E2E

テストを書くときの注意・ランダムな順のテスト・E2E（不安定さの測り方を含む）です。
テストの流し方（`pnpm test` ほか）は [`development.md`](./development.md) の「テスト」、検査の一覧と段の表は [`checks.md`](./checks.md) にあります。入口は [`development.md`](./development.md)（「どこに何があるか」の表）です。

## テストを書くときの注意

- **グローバルの差し替えは、戻る経路を確かめる。** `vi.stubGlobal` は `vi.unstubAllGlobals()` で戻るが、
  `Object.defineProperty(document, …)` で入れた値は戻らず、後続のテストへ漏れる（偽の緑になる）。
  記述子を `Object.getOwnPropertyDescriptor` で控えて `afterEach` で戻す（例: `apps/poker-web/tests/room-page-back.test.tsx` の `restoreExecCommand`）
- **時間の上限を持つテストは、線形の実装と、遅くなった実装（O(N²) など）の両方を実測してから上限を置く。** 入力を倍にして差を開ける。
  CI は手元より 10 倍以上遅いことがあり、手元で緑でも CI の既定の時間切れに掛かる。**timeout は延ばさない。**
  網羅（全角度×全席のような組）は、描き方を純粋関数へ切り出してその上で回し、DOM は代表の局面だけにする。減らした後も、関係する変異が赤のままか確かめる
- **試験の期限・経過・待つ長さは、壁時計（`Date.now()`）でなく `performance.now()`（単調時計）で測る。** 手元の WSL の壁時計は跳ぶ（2026-12-17 に 90 秒測って 3 回。約 30 秒ごとに約 1 秒戻り、約 3.7 秒進む）。
  猶予の誤差が 3367ms（許容 200ms）で落ちた `live-ws.track.test.ts` は、この跳び（約 3.7 秒）が原因と見られる（負荷でなく時計。PR #796 で単調時計へ直した。再現の試験は `apps/tasuki-sync/test/live-ws.wall-clock-jump.test.ts`）。
  製品の時刻（サーバーの時計・`epochWallMs`）と比べる所は、長さどうしで比べる形にする。壁時計の E2E の上限は、誤った実装の値と混んだ環境の正しい値が重なると偽の赤になるので、単体（偽の時計）へ移す
- **偽の `AudioContext` の試験は、「何個作ったか」だけ数えると、違う音が鳴っても緑になる**（時打ちもトーンも 2 打だった。#669）。周波数の並び・`fetch` の URL・鳴らしたバッファの中身まで見る。
  読んでいる途中の古い試聴を鳴らさない非同期の通し番号は、試験が無いと誰も気づかない（条件を恒真にしても 539 件が緑だった）ので、守る試験を足す
- **Node 25 以降はグローバルの `localStorage` が jsdom を覆う。** jsdom を使う vitest は `execArgv: ['--no-experimental-webstorage']` を付ける（`apps/*-web/vitest.config.ts` が例）。
  決して解決しない Promise を待つ試験は、Node 26 の `node --test` では終わらない（CI のシャードが上限に当たった）ので、`{ timeout }` を付ける
- **ブラウザで作りにくい状態**（時間に依存する・サーバー側の状態）は、最小の WebSocket クライアントで確定的に作り、サーバーを実際に起動する試験（`apps/tasuki-sync/test/support/` のヘルパ）で受ける
- **ヘルパを作る前に、既存を探す。** `grep -rn "export function" apps/tasuki-sync/test/support/` のように、置き場を引いてから作る（同名のものを作り直して多数のテストを壊した例がある）
- **アプリに関わる検証は、Playwright の `e2e` タスク（`cache: false`）へ置く。** `@tasuki/e2e#test`（`e2e/` の単体テスト）は `turbo.json` で `inputs` を宣言しておらず、既定でパッケージ（`e2e/`）の中だけを見るので、`apps/` の変更ではキャッシュが外れず、偽の緑になる。
  ユニットテストから、引数なしの `turbo run build` を呼ばない
- **`// Given / When` を 1 行に書くと、When と数えられない。** ADR 0006 が許す 1 行の形は `// When / Then（理由）` だけ。区切りは行を分ける
- **bun test の癖**（Bun 1.3.14 での実測。いまの版は `toolchain.json`。版が変わったら測り直す）:
  fake timer は一部だけを選べず全部が偽になる。偽の間は `setImmediate` と `Bun.sleep` が止まるので、実 I/O の完了を待つ試験と両立しない。
  非 TTY では `(pass)` の行が出ないので、grep で件数を数えると 0 件になる。
  `Bun.serve` の `server.stop()` の Promise は、サーバー側から閉じた接続が 1 つでもあると解決しないので待たない（`server.stop(true)` は同期的に効く）。
  bind の失敗（EADDRINUSE）は `Bun.serve` が同期的に throw する。`maxPayloadLength` の既定は 16MB（`ws` は 100MB）。`ws` の `pause()` と `autoPong: false` は効かない。
  WS の防御（Origin・半開き接続）を試すなら、通常のクライアントでは作れないので、ハンドシェイクを手で行う生の TCP クライアントを使う

### 単体を node と jsdom のどちらで流すか

**web のアプリ（`apps/` の `*-web` と `landing`）と `packages/web-kit`・`packages/invite-ui` は、拡張子で決まります。**
`.test.ts` は node、`.test.tsx` は jsdom です（`vitest.config.ts` の `projects` の 2 つの組）。jsdom を作る時間を省くために分けています（#856）。

- 画面を描かない試験は `.ts` に書く
- DOM が要る `.ts`（`window`・`document`・`localStorage`・`renderHook` など）は、**1 行目**に `// @vitest-environment jsdom` を書く
- 置き場は `tests/`（`apps/timer-web` だけ `test/`）。`.spec.ts` のような別の名前や別の置き場は、どちらの組も拾わない

間違えたときの見え方:

- 印が無いのに DOM を使うと、`document is not defined` のように落ちる
- **落ちずに緑になる場合がある。** 製品コードの `typeof window` の分岐を通る試験は、node では別の道を通りうる。この試験にも印を付ける
- node の組は jest-dom の照合子（`toBeInTheDocument` ほか）を読み込まない。**印を付けて環境を jsdom にしても、`setupFiles` は組に付くので読み込まれない。** 照合子を使う試験は `.tsx` に置く
- 組が拾わないテストがある・組の形を変えた・`exclude` や `maxWorkers` を設定に書いた場合は、`scripts/vitest-dom-timeout.test.mjs` が赤になる。`testTimeout`（DOM を使うパッケージは 20 秒にそろえる）もここが見る

ほかのパッケージとの違い:

- `packages/sync-client` は組を持たず、既定が node。DOM が要る試験に同じ印を付ける
- core などの DOM を持たない `packages/` の vitest は node だけ（`apps/tasuki-sync` は bun test、`packages/ui` は `node --test`）
- jest-dom を `setup.ts` で読み込むのはアプリの jsdom の組。`apps/poker-web`・`packages/web-kit`・`packages/invite-ui` は読み込まない
- `packages/web-kit`・`packages/invite-ui` は `globals` を指定していないので、Testing Library の自動の `cleanup` が登録されない。画面を描画する試験（`render`）は自分で `cleanup` を呼ぶ

## ランダムな順のテスト（#524）

テストを毎回同じ順で流すだけでは、前のテストの状態に頼るテスト（順番依存）が入っても気づけません（#496 の調査・#499）。
**全件の段に置きます**（CI の `shuffle` ジョブ。`pnpm check:full` に入り、`pnpm check:fast` には入りません。
実装中の速さを守るため。#488 の決まり: 速い段は差分の周りだけ、全件の段は CI の検査をすべて）。
CI では `ci`・`e2e` と並列の別ジョブなので、`ci` の臨界経路は伸びません（`ci` の後ろに足さない）。

- 中身は `node scripts/test-shuffled.mjs --all`（指定が無いと何も流さず使い方を出して終わる。`entry-point-wiring.test.mjs` が引数なしで起動するため、重い検査を無指定で走らせない。先に `check-toolchain test` を通し、版が合わなければ始めない。飛ばす指定は無い）（部品は `scripts/lib/shuffled-tests.mjs`）。各パッケージの `test` スクリプトに指定を足して 1 つずつ流します:
  vitest は `--sequence.shuffle --sequence.seed=<種>`、`apps/tasuki-sync`（bun）は `--randomize --seed=<種>`。
  **`node --test` のパッケージ（`packages/ui`。`scripts/` の自己テストもワークスペースの外で同じ）は対象外**です（Node 26 には `--test-randomize` があるが、まだ入れていない）。
  知らないランナーが足されたら黙って飛ばさず落ちます（指定を決めて `shuffled-tests.mjs` に足す）
- **種は毎回変えて、ログの先頭に出します**（`--seed <整数>` で固定もできる）。固定すると 1 通りの順しか見ず、新しく入った順番依存を取りこぼすためです。
  代わりに「落ちたら同じ種で手元で再現できる」ことを守ります: 落ちたパッケージごとに `cd <dir> && pnpm exec vitest run --sequence.shuffle --sequence.seed=<種>` の形の再現コマンドが最後に出ます。
  パッケージ 1 つだけを流すなら `node scripts/test-shuffled.mjs --pkg <dir> --seed <種>`。ワークスペースの列挙は pnpm 自身に任せます（yaml は手で読まない）。合計の行に流した件数と対象外の件数を出し、流したのが 0 件なら緑にしません
- 落ちたら、まず再現コマンドを流します。再現すれば順番依存、再現しなければ順番ではなく別の不安定さです。
  **見つけた順番依存はその PR で直さず、ISSUE を切ります**（#499 が例）
- 時間: 手元（他の検査と同居する 4 CPU）で 23 パッケージを順に流して約 5 分（最大は `apps/timer-web` の約 100 秒）。
  負荷の少ない環境では #496 の調査の約 3.5 分が目安です。CI ではこれに install・build の時間が加わりますが、並列の別ジョブなので全体の待ちは変異検査（約 5 分のシャード）と同程度に収まる見込みです
- 検査自体は `scripts/test-shuffled.test.mjs` が、わざと順番依存にした小さなワークスペースで「赤くなり、ログの種とコマンドで同じ失敗が出る」ことを確かめます。配線の手書きの変異は 950〜959

## E2E

本番と同一の Caddy 断片・実ビルド成果物・実 sync サーバーをローカルに立ち上げ、
玄関（`/`）と、札から開くすべてのツールの公開パス（`/timer/`・`/agenda/` など）が外から見て正しく振る舞うことを確認します。

```bash
pnpm build            # web アプリのビルドが必要（^build として依存）
pnpm e2e              # ローカル環境に立てて全シナリオを実行（全件は CI の仕事。PR の前は下の絞り込みを使う）
pnpm e2e -- --grep @smoke   # @smoke タグのシナリオだけ実行
pnpm e2e -- specs/<名前>.spec.ts   # 触った画面の spec だけ実行
pnpm e2e -- --shard 1/5     # 全件を件数で 5 つに分けた 1 つ。CI の `e2e-shard` と同じ組にするには、ci.yml の PWTEST_SHARD_WEIGHTS を環境変数で付ける（#856）
```

**PR の前に手元で流すのは、触った範囲だけです**（触ったパッケージの単体＋関係するアプリの spec＋`@core`。`pnpm e2e -- --grep @core`）。
E2E の全件は CI が `e2e-shard` に分けて流します（段ごとの使い分けは [`checks.md`](./checks.md)の「変異検査と E2E は、段ごとに流す範囲を変えます」）。

E2E は実行ごとに空きポート・設定・ログの置き場を分けるため、`pnpm dev` や
別の E2E と同時実行できます。同じ checkout で並行する場合は、実行中にソースや
`apps/*/dist` を変更・再ビルドしないでください。先に `pnpm build` を単独で済ませ、
キャッシュが有効な状態で開始します。編集を伴う並行開発は別 checkout を使います。

SIGKILL ではプロセスが残る場合があります。次回の実行は別 UUID を使うため残骸を
自動検出・削除しません。共有の `/etc/caddy` や `/var/www` は使いません。

シナリオ・タグの一覧、本番向け実行（`pnpm e2e:prod`）、終了後の確認コマンド、
異常終了時の詳しい復旧手順は [`e2e/README.md`](../../e2e/README.md) を参照してください
（詳細の正本はそちらです。ここでは二重管理しません）。

### E2E を書く・直すときの注意

- **時間切れで落ちたら、落ちた段でなくトレースの段ごとの所要を見る。** `--trace retain-on-failure` で取り、`trace.zip` の `*.trace` の before/after の `startTime`・`endTime` を並べる。
  PR #797 では click で止まって見えたが、本当は止めた時計の `runFor(2_500)` が並列で 37〜44 秒かかっていた（直列では全部通る）。「負荷で揺れる」とまとめていた落ちの中に、別の真因（壁時計の跳び・制限時間の不足）が混じっていた
- **E2E の構成には AI が無い。** お題の「AI で作る」は出ないので、`routeWebSocket` で `aiUnlocked: true` の `topic` フレームを差し込む（`e2e/specs/topic-generating.spec.ts`）
- **日本語のルーム名を使っても、`encodeURIComponent` の抜けは捕まらない。** ルームコードは記号を `-` にし、日本語はブラウザが符号化して値が同じになる。符号化は単体テストで守り、「日本語なら符号化の経路を通る」と書かない（#715）
- **本番にも当てる `@core` の E2E に、新機能の確かめを足さない**（配る前の本番で `e2e:prod` が落ちる）。期待値を画面から数えた件数にしない（#676）

### E2E の不安定さを測る（手動起動）

`.github/workflows/e2e-repeat.yml`（#562）は、E2E の各テストを繰り返し流して、揺れるテストを数えるための**手動起動だけ**のワークフローです。
`push`・`pull_request` では走らず、CI の合否・PR の検査・`pnpm check:full` には入りません（手元の全件の段は `ci.yml` からだけ導く）。
Chromium が取れない環境（クラウドのセッションなど）でも、CI の runner で流せます（`docs/adr/0033`）。

**`workflow_dispatch` は、既定のブランチ（main）にワークフローのファイルがあるときだけ起こせます**（マージ後に使う）。

**起こし方**（GitHub の Actions タブ → `E2E repeat` → Run workflow。または `gh`）:

```bash
gh workflow run e2e-repeat.yml --ref <ブランチ> -f repeat=5   # repeat は 3・5・10・20 から選ぶ（既定 5）
gh run list --workflow e2e-repeat.yml --limit 1               # 起こした実行の確認
```

中身は `ci.yml` の `e2e-shard` ジョブと同じ準備（action の固定・Chromium と Caddy の取得とキャッシュ・`pnpm build`）のあと、
`pnpm e2e -- --repeat-each=<回数> --retries=0 --trace=retain-on-failure --reporter=list,json` を流します。再試行（CI の設定では 1 回）で揺れが隠れないよう 0 にし、
`--max-failures` は付けずに最後まで流します。落ちた回の trace を残すため `--trace=retain-on-failure` を付けます（設定の既定は retries 0 では trace を作りません）。`ci.yml` との写しがずれたら `scripts/e2e-repeat-workflow.test.mjs` が落ちます（準備を composite action に寄せなかったのは、`pnpm check:full` が `ci.yml` の段からコマンドを導いており、寄せるとその前提が崩れて変更が `ci.yml` 全体に広がるためです）。
所要時間の上限（`timeout-minutes`）は「15 分 + 回数 × 6 分」を、回数ごとの表で引きます（式に算術が無いため）（`ci.yml` の E2E は 1 回で約 4.5 分）。

**結果の読み方**:

- 実行画面の **Summary**（`scripts/summarize-e2e-repeat.mjs` が書く）に、テストごとの成功・失敗の回数が出ます。数え方は Playwright の判定（`test.fail()` の期待どおりの失敗は成功）です。
  「揺れた」は成功も失敗もあったテスト、「いつも落ちた」は繰り返しのすべての回で落ちたテスト（揺れではなく、その環境の失敗）、「一部だけ落ちた」は落ちた回はあるが残りが飛ばし・止められた回・未実行で判断できないテストです。
  止められた回（interrupted）と結果の無い回（読み込み後に止まった実行）は、失敗にも揺れにも数えず、警告として別に出ます。実行された回が 0 のときは測定になっておらず、集計の段が赤になります。
  「いつも落ちた」が多いときは、揺れの測定の前に、その失敗の原因を見ます。
  落ちた回が終わったのが、実行の開始から何分のところだったか（開始＋所要時間。時刻順。表の「落ちた時点」、`failures.txt` の「開始から」）も出ます。JSON に周の番号（`repeatEachIndex`）は無く、並び順は周の順と保証されないため、周の代わりに時刻で見ます。
  **後半に偏るルーム作成の失敗は、同期サーバーのルームの枠を疑います。** E2E の同期サーバーは枠（`E2E_MAX_ROOMS`=1000）と、アイドルのルームを消す時間（`ROOM_IDLE_TTL_MS` 30 分）を持ち、1 周でおよそ 100 ルームを作ります（`e2e/harness/sync.ts`）。回数を増やすと枠に当たりえます（`timer-sync-loss.spec.ts` に、repeat-each 60 でルーム作成の段が落ちた記録があります）。枠はこのワークフローでは変えません。後半に作成の失敗が偏るときは、揺れではなく枠の問題として分けて ISSUE にします。
- artifact `e2e-repeat-results`（14 日）に、作業ツリーの直下の `e2e-repeat-results/`（reporter の生の出力 `results.json`・落ちたテストの一覧 `failures.txt`）と、失敗時の成果物（e2e の test-results の下。ログ・trace・動画）が、この並びで入ります。
- 結果の JSON が無い・壊れているときは集計の段が赤になります（空の要約で緑にはしません）。
- 見つけた不安定なテストは ISSUE に起こします（このワークフローでは直しません）。記録には、流したコマンド・回数・所要時間（Summary の「所要時間」と実行画面の時間）を残します。

手元で集計だけを確かめるときは `node scripts/summarize-e2e-repeat.mjs <results.json> [--failures-out <path>]` です。
