# CI

手元でまとめて流す段（`pnpm check:fast`・`pnpm check:full`）・CI のジョブ・必須チェックの形・CI の結果の読み方です。
検査の一つひとつが何を見るかは [`checks.md`](./checks.md) にあります。入口は [`development.md`](./development.md)（「どこに何があるか」の表）です。

## 手元でまとめて流す（#488）

`pnpm check:fast` が実装中の速い段、`pnpm check:full` が CI の全検査を手元で流す全件の段です。
E2E と変異の全件は CI に任せ、PR の前に手元で流すのは触った範囲だけです（[`checks.md`](./checks.md) の「変異検査と E2E は、段ごとに流す範囲を変えます」）。
Node から直接 `node scripts/local-check.mjs fast` / `node scripts/local-check.mjs full` でも起動できます。
`pnpm check:full --list` のように `--list` を付けると、検査を実行せず予定と省略理由だけを出します
（速い段は変異の見込みも出すので、`mutation-check --changed --plan` の差分の計算と `git ls-remote` だけは走ります）。

検査の一覧は `.github/workflows/ci.yml` の `run` から毎回導きます。全件の段は型・lint・単体・build・
E2E（WebKit の `pnpm e2e:webkit` を含む）・ランダムな順のテスト・監査・リンク・scripts の自己テスト・shellcheck・変異を CI と同じ引数で実行します。
変異と E2E（`e2e-shard`）は matrix の全シャードを手元では順に実行します（変異の各シャードの `--jobs` は CI のまま。E2E は `--shard k/n` を CI と同じ引数で渡す）。
集約ジョブ（`e2e`・`mutation-all`）は手元では流さず、最後の一覧と終了コードで集約します。
CI のジョブの分け方は変えません。途中で失敗しても残りを流し、最後に成功・失敗・省略理由を一覧にして、
一つでも失敗したら非ゼロで終わります。

赤のうち、出力が**テストのワーカーの起動の失敗だけ**（vitest の `Failed to start … worker` と `Timeout waiting for worker to respond`）と読めるものは、
「失敗」ではなく「未実行」と出します（#508）。高負荷の手元では、vitest がファイルを 1 件も走らせずに exit 1 になることがあるためです。
本物の失敗の印（`FAIL`・`×`・`Tests N failed`・bun の `(fail)`・`not ok`・型エラー）や、起動の失敗より多い未処理のエラーが 1 つでもあれば失敗のままです。
**未実行も緑ではありません**（非ゼロで終わる）。負荷が下がってから、そのパッケージだけを流し直して確かめます（`pnpm --filter <名前> test`）。
ただし `pnpm test`（`--continue` の無い turbo）は最初の失敗で残りのタスクを打ち切ります。打ち切られたタスクがあると
（要約の `Tasks:` の成功と失敗の和が全体に足りない）、そこに本物の失敗があっても見えないので、理由にその数を書き、同じコマンドの流し直しを求めます。
分けるために出力を控えるので、検査の出力は端末ではなくパイプへ流れます（色が付かないことがあります）。

速い段では build・E2E を省略し、変異は `--changed` を一度だけ実行します。
**検査を始める前に**、その変異の見込み（`--changed --plan`。件数・見込みの時間・全件への切り替え・基準の新しさ）を出し、
知らせ（⚠）は最後の一覧のあとにもう一度出します（#508）。全件に切り替わると出たら、止めて `--id` で絞るかを先に決められます。
型・lint・単体は workspace 全体を流します（依存先への影響を取りこぼさないため）。
`origin/main` の merge-base から作業ツリーまでの差分と未追跡ファイルが文書だけなら、この三つを省略します。
基準や差分を取れなければ三つとも流します。監査とリンクは常に対象です。

両方とも #487 の版チェックを**全検査より前**に実行します（速い段は `test`、全件は `e2e`）。
全件の段は Chromium も必要です。先に依存の install・ブラウザの導入を済ませ、変異を流す前には変更を
コミットしてください。CI の checkout・corepack enable・通常の install・ブラウザ導入・キャッシュ・
artifact 保存は手元では行いません。CI の結果集約は最後の一覧と終了コードで行います。
供給網 install の検証実行を確かめる処理も、両方の段で理由つきで省略します。
これは新規チェックアウトした CI の install を監視するもので、導入済みの手元では pnpm の短絡により
失敗するためです。CI の検証処理と、手元でも流す供給網の設定監査はそのまま残します。
全件の段の build は CI の各ジョブと同じ呼び出しを保つため二度あります（通常は turbo のキャッシュを使います）。
環境変数は手元の値を引き継ぎ、`CI=true` は追加しません。Playwright の retries・forbidOnly など、
`CI` を読む設定の条件までは揃えません。

追加依存を持たないため、workflow は現在のブロック形式（2 字下げのジョブ、6 字下げのステップ、
引用しない一行の `run` または `run: |`）だけを読みます。未対応の構文・環境変数・matrix などを見つけたら
実行前に止めます。CI に検査を足すと全件の一覧にも入り、読めない形に変えると scripts の自己テストが落ちます。
GitHub Actions 自体を解釈するものではなく、CI 固有の条件の意味までは再現しません。
導入・キャッシュ・artifact 保存以外の action が足された場合も、黙って対象外にせず停止します。

`.github/workflows/ci.yml` は次のジョブを持ちます。

| ジョブ | 中身 | 走らせる条件 |
|---|---|---|
| `ci` | typecheck / lint / test / build | コードに関わる変更（`*.md` 以外が 1 つでもある） |
| `quality` | 供給網の検証つきの install と、[検査系](./checks.md#検査系)の一覧のうち下の `docs`・`mutation` に無い監査・scripts の自己テスト・shellcheck | 同上 |
| `docs` | リンク検査と、`*.md` や設定だけの変更でも流す監査（`audit-plan-gate`・`audit-agent-entries`・`audit-toolchain`・`audit-agent-guard`・`audit-codex-guard`・`audit-adr-index`） | **常時** |
| `e2e-shard`（matrix の行ごとに 1 つ） | E2E（Chromium）の全件を `--shard k/n` で分けた 1 つ（#801。`docs/adr/0029` の変異検査と同じ方式。4 本で始め、E2E の一番長いジョブを 10 分に収めるため 5 本にした（#856）。境目は実測の秒で決める。下の「E2E のシャードの重み」） | コードに関わる変更 |
| `e2e` | `e2e-shard` の全シャードが通ったかを 1 つにまとめる。**main の必須チェックの名前**（シャードの数を変えても名前を変えない） | **常時**（シャードの結果を見るだけ） |
| `e2e-webkit` | E2E の `@core`・`@webkit` を WebKit で（`pnpm e2e:webkit`。`docs/adr/0031` の追記（#674）） | コードに関わる変更 |
| `screens` | PR で画面に触れた変更の、触ったアプリの主な状態を 5 つの幅で撮って成果物にする（#806。見せるだけ。必須チェックに入れず、落ちても赤くならない。[`procedures/live-check.md`](./procedures/live-check.md#pr-ごとに見せる806)） | **PR のとき**・画面に触れる変更（`scripts/ci-scope.mjs` の `screens`） |
| `shuffle` | ランダムな順のテスト（`node scripts/test-shuffled.mjs --all`。[`testing.md`](./testing.md#ランダムな順のテスト524)） | コードに関わる変更 |
| `mutation`（matrix の行ごとに 1 つ） | 変異検査の全件を `--shard k/n` で分けた 1 つ（[検査系](./checks.md#検査系)。`docs/adr/0029`） | コードに関わる変更 |
| `mutation-all` | `mutation` の全シャードが通ったかを 1 つにまとめる（必須チェックにするときはこれを指す） | **常時**（シャードの結果を見るだけ） |
| `ci-times` | ほかのジョブの後に、この run のジョブの時間と遅い単体テストを Summary に出す（#856。`scripts/summarize-ci-times.mjs`・`summarize-unit-test-times.mjs`。見せるだけで、必須チェックに入れず赤くならない。権限は `contents`・`actions` の読み取りだけ） | **常時** |

**依存の脆弱性検査（`audit`）のジョブはありません**（#334 で外した。
[`docs/adr/0024`](../adr/0024-vulnerability-detection-outside-ci.md)）。

**`docs` 行は列挙のままにしています。** `docs` ジョブが走らせるのはリンク検査と上に並べた監査だけで、
[検査系](./checks.md#検査系)の一覧には `quality`・`mutation` が走らせるものも並んでいます。
`docs` 行を「検査系の全項目」の形へ倒すと実態より広い範囲を指してしまい、かえって誤りに
なるためです（#175）。

判定は `scripts/ci-scope.mjs` が行い、`$GITHUB_OUTPUT` へ `code` を書きます。
**判定できないときは全部走らせます（fail-open）。**

E2E を流すジョブ（`e2e-shard`・`e2e-webkit`・`screens`・手動の `E2E repeat`）は、`playwright install-deps` が apt で取る `.deb` を
`actions/cache` に残します（#856。`scripts/ci-apt-cache.mjs`。`screens` は読むだけ）。ミラーが遅い回に、取り寄せだけで数分待たないためです
（chromium は約 22 MB で大半が字形、webkit は約 140 MB で大半がライブラリ）。
入れる物は変えません。効いたかは、install-deps の段の `Need to get 0 B/…` で分かります（`apt-get update` は毎回取りに行きます）。
apt が置き場の `.deb` で確かめるのは大きさだけです。中身を疑うときは `gh cache delete <鍵>` で消せば、次の回に取り直します。

## 必須チェックが永久待ちにならない理由

絞り込みは **(a) 常にジョブを起動し、ステップ単位の `if:` で早期成功させる形**を採っています。
`on.push.paths` でジョブ自体を起動させない (b) の形は採りません。

(b) を採ると、そのチェックを必須（required status check）に指定した瞬間、対象外のパスしか
触らない PR が「チェック待ち」で永久にマージできなくなります。GitHub がスキップされた
ワークフローを「成功」ではなく「未報告」として扱うためです。

(a) ではジョブが常に `success` を報告するので、この事故が原理的に起きません。
決定の記録は [`docs/adr/0009`](../adr/0009-ci-scope-and-checks.md) の D4 にあります。

## CI の結果を読むとき

- 結果は枝の名前でなく、**コミットの headSha** から引く。古いコミットの赤を、新しい赤と読まない
- ジョブの内訳は `gh run view --job <id> --log` の行頭の時刻から出せる
- `gh run view` が成功を示していても、ジョブが待機のままのことがある。マージの前に、そのコミットの check-runs が全部 completed かを API で見る
- 手元の `pnpm test` の緑は CI の緑ではない。E2E と変異の全件は CI に任せ、手元は触った範囲だけを流す
  （2026-10-27 の利用者の判断。[`checks.md`](./checks.md) の「変異検査と E2E は、段ごとに流す範囲を変えます」）。`pnpm check:full` は手元で全件を流したいときの道具で、PR の前の既定ではない
- E2E の flaky・流し直し・所要時間は、各 `e2e-shard (k)`・`e2e-webkit`・集約の `e2e` の実行画面の Summary に出る（`scripts/summarize-e2e-ci.mjs`・#803）。見せるだけで PR は赤くならない。読み方と扱いは [`procedures/flaky-e2e.md`](./procedures/flaky-e2e.md)
- 構造監査の合否の無い指標（大きいファイル・写しなど）が merge-base より悪くなったら、PR の `quality` の Summary に出る（`scripts/structure-metrics-notices.mjs`・#856）。見せるだけで赤くならない
- どのジョブが一番長かったか・なぜかは、`ci-times` の Summary に出る。10 分を超えたか、長い順の 8 本を「全体・準備の合計・準備を除いて一番長い手順・ほかの手順・ランナーを待った秒」に分けた表、60 秒を超えた準備の手順。
  準備の合計が大きければ道具の取り寄せ（どれかは名指しを見る）、本体の手順が大きければ中身（E2E・変異など）、ほかの手順が大きければ 2 番目以降の手順、待ちが大きければ GitHub の実行機の空きを疑う。
  準備かどうかは手順の名前で見分ける（`summarize-ci-times.mjs` の `isPreparation`）。取り消された run では出ない。
  流し直した回では今の回で流したジョブだけを数える。`screens` は待たないので、終わっていなければ名前だけが出る。
  ジョブを足したら `ci-times` の `needs` にも足す（足し忘れは `scripts/ci-times-workflow.test.mjs` が赤になる）
- 遅い単体テストファイルの上位 10 件も、`ci-times` の Summary に出る（`scripts/summarize-unit-test-times.mjs`・#856）。`ci` ジョブのログの時間を読むので、手元の `pnpm test` は変わらない。
  vitest はファイルの行の時間、bun test（同期サーバー）はテストの和で、どちらも準備は含まない。`node --test`（`packages/ui`）は含まない。
  「最後まで流れていません」が出た回は、始まる前に止まったパッケージが名前も出ずに欠けている。「途中で止まったパッケージ」はほかの失敗で turbo が止めた分、「時間を読み切れていません」は総数の行より読めた数が少ない分で、どちらも表から欠けている
- `e2e` は集約ジョブの名前。赤のときは、どの `e2e-shard (k)` が落ちたかを見る（落ちたシャードの成果物は `e2e-artifacts-<k>`。k は `e2e-shard (k)` と同じ番号）

## E2E のシャードの重み（#856）

Playwright の `--shard` は件数だけで等分するので、重い spec が寄ったシャードだけが長くなります。そこで `e2e-shard` の段は、
境目の重みを環境変数 `PWTEST_SHARD_WEIGHTS`（例: `121:89:106:331:99:136`。シャードごとの件数の目安）で渡します。

- **古くなっても、テストの漏れ・重なりは出ません**（Playwright がファイル名順の並びを連続した範囲に切るだけ）。偏って遅くなるだけです
- 直すのは、`e2e` の Summary の「シャードごとの所要時間」が目立って開いてきたとき。spec を足すたびには直しません
- 測り直し方: run の成果物 `e2e-summary-*` のテストをファイル名順に並べ、延べ秒を等分する位置で切った件数を、`:` でつないで書く。
  計算するスクリプトは [`shard-weights.mjs`](../superpowers/specs/2026-12-26-year-end-review-survey/shard-weights.mjs)
- 実行機の速さは run ごとに約 3 割揺れるので、1 回の run だけで決めません。上のスクリプトは 1 回分を読むので、最近の数回でそれぞれ流し、どの回でも偏らない値を選びます
- 1 つの run で同時に走るジョブは最大 19 本で、GitHub の上限（20 本）に近いです（#856）。シャードをこれ以上足しても待ちが増えるだけなので、次は試験の中身を軽くします
- シャードの数を変えたら、重みの数も揃えます（違うと Playwright が落ち、`scripts/e2e-shard-workflow.test.mjs` も赤くなる）
- `PWTEST_` で始まる変数で、Playwright の公開の設定ではありません。版を上げて効かなくなると、落ちずに件数の等分へ戻ります。
  Playwright を上げたら、シャードごとの件数が重みに沿っているかを Summary で見ます
