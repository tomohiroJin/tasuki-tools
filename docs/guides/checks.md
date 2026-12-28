# 検査系

検査スクリプトの一覧・それぞれが何を見るか・変異検査と E2E の段の表・検査を足すときと検査が赤くなったときの直し方です。
CI のジョブと手元でまとめて流す段（`pnpm check:fast`・`pnpm check:full`）は [`ci.md`](./ci.md)、ランダムな順のテストは [`testing.md`](./testing.md) にあります。入口は [`development.md`](./development.md)（「どこに何があるか」の表）です。

**すべて CI の `quality` / `docs` / `mutation` ジョブで自動実行されます**（[`docs/adr/0009`](../adr/0009-ci-scope-and-checks.md) D1。変異検査は #481 で `mutation` ジョブへ移しました。ジョブごとの内訳は [`ci.md`](./ci.md)）。
手元で先に確かめたいときは次を叩きます。

```bash
node scripts/audit-structure.mjs                 # 構造監査（走査対象のずれ・走査 0 件は合否を持つ。ADR-0009 D2 の例外・ADR-0014 決定 7・決定 8）
node scripts/audit-test-focus.mjs                # テストの .only と、理由のコメントの無い .skip 系（規約は ADR-0006。下の段落）
node scripts/audit-log-hygiene.mjs               # ログ衛生（検査の中身は ADR-0012 D1。走査対象のずれ・走査 0 件が合否を持つ根拠は ADR-0014 決定 7・決定 8）
node scripts/audit-assembly-wiring.mjs           # 組み立ての集約（同期サーバーのエントリが create-sync-server.ts を経由するか。ADR-0004 決定 4）
node scripts/audit-domain-error-shape.mjs        # ドメインエラー型の形（core のエラー型が message フィールドを持たないか。ADR-0016 決定 2 項目 3）
node scripts/audit-domain-side-effects.mjs       # ドメインの副作用（core と @tasuki/web-kit/pure が Date.now() 等を直接呼ばないか。ADR-0016 決定 2 項目 4・ADR-0015 の追記（#723））
node scripts/audit-web-sync-boundary.mjs         # web 層の同期境界（画面が同期クライアントを直接 import しないか。ADR-0015 MUST 2）
node scripts/audit-dependency-direction.mjs      # 依存の向き（パッケージ間の依存が許可表の内側か。憲法 原則 VI・ADR-0017 決定 4）
node scripts/audit-public-surface.mjs            # 公開面（エントリが export * を使っていないか。ADR-0016 決定 2 項目 2）
node scripts/audit-ui-components.mjs             # 部品層の写しと規則・見本 packages/ui/gallery.html の網羅（ADR-0022 決定 6・#558）
node scripts/audit-timer-classes.mjs             # timer のクラス名の書き方と定義（ADR-0023）
node scripts/audit-supply-chain-config.mjs       # pnpm 供給網設定の退化（除外の版指定・死んだ除外行・未知のキーと値。ADR-0008 / ADR-0010）と Renovate の待機期間（ADR-0024）
node scripts/audit-third-party-licenses.mjs      # 実行時の依存のライセンスが許可の一覧に入っているか・サイトの表記（third-party-licenses.txt）が古くないか（#740。作り直すのは --write）
node scripts/audit-plan-gate.mjs                 # 実装計画の Constitution Check ゲート（境界日以降の plan が全原則の判定表と逸脱の結論を持つか。憲法 Governance / ADR-0003）と、設計文書の冒頭の宣言（境界日以降の spec / plan が「書き換えない節」の引用行を持つか。docs/guides/design-doc-revision.md）
node scripts/audit-toolchain.mjs                 # 開発環境の版の宣言（toolchain.json ほか）と、それを読む CI・ハーネス・package.json のずれ（ADR-0031 決定 3）
node scripts/audit-agent-entries.mjs             # AI ツールの入口（CLAUDE.md ほか）が AGENTS.md へ向いて薄いか・AGENTS.md の原則の見出しが憲法と一致するか（ADR-0030 決定 3 / ADR-0002 決定 5）・スキル（.claude/skills/）が手順書へ向く薄い入口か（#489）
node scripts/audit-agent-guard.mjs               # AI ツールの設定（.claude/settings.json）が本番デプロイのコマンドを止めるフックへ配線されているか・止める一覧（scripts/lib/agent-guard.mjs）と deploy/ の実体が合うか（ADR-0032）
node scripts/audit-codex-guard.mjs               # Codex の設定（.codex/hooks.json）が本番デプロイを deny で止める入口へ配線されているか（ADR-0032 の追記・#578）
node scripts/audit-adr-index.mjs                 # ADR の索引（各置き場の README の一覧・主題別の地図・docs/adr/addenda.md）が ADR の実体と合っているか（ADR-0030 決定 2・#723。下の段落）
node scripts/mutation-check.mjs                  # 変異検査
node scripts/mutation-patch-check.mjs            # 変異のパッチが全部いまのコードへ当たるか（読むだけ。push の前に流す。#830・下の段落）
node scripts/check-links.mjs                     # リンク検査

# 自己テスト（対象は git から導出。scripts/*.test.mjs 全件）
bash -c 'set -euo pipefail; targets="$(node scripts/list-scan-targets.mjs script-tests)"; node --test $targets'

# shellcheck（対象は git から導出。グロブ直書きではない）
bash -c 'set -euo pipefail; targets="$(node scripts/list-scan-targets.mjs shell)"; shellcheck -x --source-path=deploy --severity=warning $targets'
```

**下 2 つを `bash -c` で包んでいるのは意図的です。** 対象を変数へ受けて未クォートで
渡す形は bash の単語分割に依存しており、この環境の既定シェル（zsh）では変数が
分割されずファイル名 1 つとして扱われて失敗します。CI は `shell: bash` で
同じ形を走らせています（`set -euo pipefail` により、対象の列挙が非ゼロで
終わればそこで止まります）。

**自己テスト・shellcheck の対象はハードコードではなく `scripts/list-scan-targets.mjs`
（`git ls-files` からの導出）です。** CI（`.github/workflows/ci.yml`）もこの形で
呼び出しています。個別のテストファイル名やグロブを直書きすると、新設したテストや
サブディレクトリに置いたスクリプトが対象から漏れます（#135 経路④・⑬。
決定は [`docs/adr/0014`](../adr/0014-scan-target-integrity.md)）。

**リンク検査の走査対象は「追跡下 ∪（未追跡かつ gitignore 対象外）」です。**
新しく作った文書は `git add` する前でも走査対象に入り、その文書自身が持つ
リンク切れは検出されます。**ただし存在判定（あるパスがリンク先として実在するか
の確認）は追跡下のみのままです。** そのため、新しく作った文書「へ向けた」リンクは、
`git add` するまでは他のファイルからも自分自身からも解決できず、「参照先が
ありません」と出ます（`git add` すれば解消します）。決定は
[`docs/adr/0014`](../adr/0014-scan-target-integrity.md) D4。

**テストの `.only` と理由の無い `.skip` は、`scripts/audit-test-focus.mjs` が止めます**（#523。規約は
[`docs/adr/0006`](../adr/0006-test-conventions.md)、機械で守れる規則は検査にする
[`docs/adr/0030`](../adr/0030-ai-driven-development-operations.md) 決定 2）。`.only` は 1 つ残ると同じファイルの
他のテストが黙って流れなくなります（Playwright の `forbidOnly` は CI のときだけ効きます）。この検査は測定値ではなく
規約の門で、違反が 1 件でもあれば非ゼロで終わり、走査量を毎回出し、走査対象が 0 件なら落ちます。
**構造監査（`audit-structure.mjs`）の外に置いてあるのは、構造監査が値を出すだけ（測定値は落ちない。
[`docs/adr/0009`](../adr/0009-ci-scope-and-checks.md) D2）だからです。** 合否を持つ規約の門を足しても D2 を変えずに済みます。

- 見るのは**テストを定義する関数**（`it` / `test` / `describe` / `suite`）から始まる呼び出しの連なりの名前だけです。
  vitest・bun・`node:test`・Playwright（`test.describe.only` など）を同じ形で覆います。
  対象は各パッケージの test ディレクトリの全ファイルと、ランナー（vitest・bun test）の既定が拾う名前
  （`*.test.*` / `*.spec.*` / `*_test.*` / `*_spec.*`、拡張子は `js jsx ts tsx mjs cjs mts cts`。`e2e/specs`・`scripts/`・
  `packages/ui/tests`・`src` の中も含む）です。構文木で読むので、文字列・コメントの中の `.only` や、
  `agenda.skip(...)` / `driver.skip` のようにコマンド名・メソッド名として現れるものは見ません
- `.only` は理由があっても止めます。外してください
- `.skip` / `.skipIf` / `.runIf` / `.todo` / `.fixme`（bun:test の `.if` / `.todoIf` も）と、`node:test` のテストの
  オプション `{ skip: … }` / `{ todo: … }`（`{ only: … }` は上のとおり止める）は、
  **直上に空行を挟まないコメント**（`//`・`/* */`・`/** */`）の**行の頭**が `理由:`（全角コロン `理由：` も可）で、
  後ろに**文字か数字**があれば通します（`理由: -` のように記号だけの中身は不可）。式の本体を持つアロー関数
  （`() => it.skip(…)`・括弧で包んだ `() => (it.skip(…))` も）の中の skip は、その式の直上のコメントだけを見ます（外の文の上の理由は届きません）。
  `node:test` のオプションは、テストの定義の引数のオブジェクトを読みます（名前を省いた `test({ only: true }, fn)` も）。
  fixture や設定を渡す `extend` / `use` / `configure` の呼び出し（`test.extend({ only: … })` など）は読みません。値が `false`・`null`・`undefined`・`0`・空文字列なら飛ばさないものとして通し、
  それ以外（変数や式を含む）は飛ばすものとして扱います。`// この理由: …` のように行の途中にあるものは理由と認めません。
  飛ばす条件が何で、飛ばした間は何が守られないかを書いてください（例: `apps/tasuki-sync/test/poker/guards.test.ts` の
  `it.skipIf(EXTERNAL_IP === undefined)`）
- 見ないもの: 実行中に飛ばす `ctx.skip()`・`node:test` の `t.test.only` と子テストのオプション
  `t.test('c', { only: true })`・別名で取り込んだ関数（`const t = test; t.only(…)`）・分割代入（`const { only } = it`）・
  `globalThis.it.only`・組み立てた名前（`it['on'+'ly']`）・変数やスプレッドで渡す `node:test` のオプション。
  テストの定義の構文では区別できません
- 誤って止めうるもの: 名前で見る型の限界として、同じ名前の別の束縛（`const test = /a/; test.skip`）も
  テストの定義と区別せず止めます。テストのファイルの中では稀なので、そのときは別の名前にしてください
- 見つかったら、`.only` は外し、`.skip` 系は理由を書くか外します。**検査側を緩める（走査対象から外す・例外を足す）のは、
  PR 本文に何を弱めるか・なぜかを書き、main へのマージの確かめで見ていただく操作です**（`AGENTS.md`「AI 運用規則」の (b)）

**ADR の索引と実体のずれは、`scripts/audit-adr-index.mjs` が止めます**（#723。機械で守れる規則は検査にする
[`docs/adr/0030`](../adr/0030-ai-driven-development-operations.md) 決定 2）。索引は手で書くので、ADR を足す・題を直す・追記を足すたびに
黙ってずれます（#723 の前は、一覧の題・ステータス・範囲の数がずれたまま気づかれませんでした）。違反が 1 件でもあれば非ゼロで終わり、
走査量（置き場・ADR・一覧の行・地図のリンク・追記の見出し・索引の行）を毎回出し、内訳のどれかが 0 件なら落ちます。

- **一覧**（3 つの置き場 `docs/adr/`・`docs/timer/adr/`・`docs/poker/adr/` の `README.md`）: 表の行と `NNNN-….md` が 1 対 1・題が H1（`# ADR-NNNN: 題`）と同じ・
  ステータスの語が ADR の冒頭の行と同じ。比べるのは先頭の語（`Accepted`・`Proposed`・`Rejected`・`Superseded`）と、`Superseded by` なら置換先までです。
  後ろの括弧書き（日付・誰が採択したか）は比べません。語の後ろに続けてよいのは括弧書きだけで、括弧なしの字（`Accepted → Rejected`）は読めない字として赤になります
- **主題別の地図**（`docs/adr/README.md`）: `docs/adr/` の全 ADR が 1 回以上出ること。数えるのは `[NNNN](./NNNN-….md)` の形のリンク（字は番号・宛先にアンカーなし）。地図の範囲は `## 主題別の地図` の見出しから次の `## ` まで
- **追記の索引**（`docs/adr/addenda.md`）: ADR の追記の見出し（`##`〜`####` で、追記・改定・実施状況・更新・却下の理由で始まるか、「訂正（」を含むもの）が、
  その ADR の節（`## NNNN 題`）に、その見出しを指す行（`- [見出しの字](./NNNN-….md#アンカー)`）として 1 つあること。行の字は指す先の見出しの字と同じ、
  アンカーはリンク検査と同じ規則（`scripts/check-links.mjs` の `listHeadings`）で比べます。見出しにコード（バッククォート）を含むものは、
  `- [バッククォートを除いた見出しの字](./NNNN-….md)（見出しにコードを含む）` の形で載せます
- **走査対象**: 置き場は `ADR_DIRS` に宣言し、追跡下の実体（`docs/` の下の、`adr` という名前のディレクトリ）と照合します。新しい置き場 `docs/<app>/adr/` を足したら、宣言に 1 行足すまで赤になります。
  置き場の中のファイルは、ADR（`NNNN-….md`）か、宣言した索引のファイル（`README.md`・`addenda.md`・`template.md`）のどちらかでなければ赤です
- **見ないもの**: 追記の索引の「本文の中:」の箇条（見出しになっていない追記。手で拾ったもので、機械では拾えない）・一覧の備考の中身・
  ステータスの括弧書きと追記のステータス・地図の分け方の妥当性・索引の行の要旨・timer と poker の追記（追記の索引が無く、一覧の備考に手で書いている）・
  `#####` 以下の見出しと型に入らない見出しの追記（索引に手で載せるのは認め、載せ忘れは拾えない）・ADR の本文の作法（[`docs/adr/0002`](../adr/0002-document-system-three-layers.md)）
- **赤くなったら、直すのは索引の側です。** ADR の本文は書き換えません（追記のみ。`docs/adr/0002`）。追記の見出しの型に入らない形の追記を足したいときは、
  型（`isAddendumHeading`）を広げるのでなく、索引に手で 1 行足します

**`scripts/audit-supply-chain-config.mjs` の権威は pnpm 自身です。** 設定のキーと値は
`pnpm config list --json`、除外が指す版の実在は `pnpm why` から取ります
（`pnpm-workspace.yaml` を手で解析しない。[`docs/adr/0014`](../adr/0014-scan-target-integrity.md) D2）。
**`node_modules` は要らず、`pnpm-lock.yaml` があれば動きます**（新規 worktree で実測）。
`pnpm -r list` が install 済みを要求するのとは事情が違います。CI では `quality` ジョブの
install の後ろに置いていますが、これは順序を保証する側を 1 つで済ませるためです。
**`renovate.json` だけは自前で読みます**（JSON なので字句解析の自作にならない）。全体・
`vulnerabilityAlerts`・`packageRules` の待機期間が pnpm 側を下回らないことを見ます（#334）。

**供給網ポリシーの検証が実際に走ったことは、CI の install 自体が確かめます。**
`quality` ジョブの install は `node scripts/install-with-supply-chain-check.mjs` 経由で走り、
`✓ Lockfile passes supply-chain policies (N entries in …)` が出なければ落ちます（#154）。
このラッパを手元で直接叩くと、`node_modules` が温まっている限り**落ちるのが正常**です
（[ローカル確認時の注意](./dependency-updates.md#ローカル確認時の注意)を参照）。

**依存の脆弱性検査（`pnpm audit`）は上記に含まれず、CI でも走りません。** 検知は
GitHub の Dependabot alerts、修正の提案は Renovate が担います（決定は
[`docs/adr/0024`](../adr/0024-vulnerability-detection-outside-ci.md)。手順は
[脆弱性の勧告に気づいたとき](./dependency-updates.md#脆弱性の勧告に気づいたとき)）。手動での実行は
勧告が消えたことを確かめたいときに使います（`pnpm audit`）。

**変異検査と E2E は、段ごとに流す範囲を変えます**（#387・設計正本 [`2026-10-14-test-weight-design.md`](../superpowers/specs/2026-10-14-test-weight-design.md)）。
CI は変異も E2E も全件を流し続けます。手元で絞った分の漏れは CI が拾います。

**決めの出典: 2026-10-27 の利用者の判断「E2E と変異の全件は CI、手元は変えた所だけ」**（#801 の背景）。
この決めは文書に残らないまま、手元で E2E の全件（約 30 分）を流す手当てに上書きされ、小さく回すことを妨げました。
2026-12 の大反省会で戻し、#801 で書き直しました。**PR の前に手元で E2E の全件を流さない**（全件を求める規則を見つけたら、この決めに合わせて直す）。

| 段 | 変異検査 | E2E |
|---|---|---|
| 実装中（タスクごと） | `--changed`、または `--pkg <触ったパッケージ>`・`--id <名前か番号>`（`--changed` が全件に倒れた枝は、こちらで絞る） | 触った画面の spec だけ（`pnpm -C <作業ツリー>/e2e e2e specs/<名前>.spec.ts`。先に `node <作業ツリー>/scripts/check-toolchain.mjs e2e`） |
| PR を出す前 | `--changed --jobs auto`（`pnpm check:fast` が流す形）。全件に倒れたら手元は `--id` で絞り、全件は CI に任せる | 触った範囲だけ: 関係するアプリの spec＋`@core`（`pnpm e2e -- --grep @core`）。全件は CI に任せる。単体は `pnpm check:fast` が全パッケージを流す（DoD 1） |
| CI | 全件を `--shard k/n` でジョブに分け、各ジョブが `--jobs` で並列に流す | 全件を `e2e-shard`（matrix 6 本。`--shard k/n`）に分けて流し、集約ジョブ `e2e` が全シャードの結果をまとめる（#801） |

**CSS を触った変更は、単体を流してから push し、push の後、CI の E2E の緑を見てから完了を報告します**（#834。まとめ役が自分で直すときも同じ）。上の利用者の決め（全件は CI、手元は変えた所だけ）は CSS でも変わりません。違うのは報告の時期だけです。
CSS には単体の約束（`spacing-css.test.ts`。置かれたアプリだけで、置き場はアプリで違う。`git -C <作業ツリー> ls-files '*spacing-css*'` で引く。余白の持ち主・トークン）と、
横断の E2E（余白の持ち主を見る `e2e/specs/spacing.spec.ts`・主な画面の重なりと間を見る `e2e/specs/block-gaps.spec.ts`〈track は入っていない〉・各画面の段組みの spec）がかかっています。
段組みの spec は、名前（`*layout*`・`<画面>-layout`）でも中身（アプリ名の grep・`describe`）でも選び切れません。横断で画面を測るものが多く、選び方から 3 回続けて穴が出ました（#828 で縦スクロールを捕まえた `agenda-projection-dock.spec.ts` は名前に layout が無く、`rows-alignment.spec.ts`・`buttons.spec.ts` は describe にアプリ名が出ません）。
**そのため spec を選びません。CSS（`*.css`・style の値）を触った変更は、CI の E2E の緑を見てから完了と報告します**（マージも頼みません）。手元で早く見たくて、変えた所の spec を先に流すのは構いませんが、それで完了とはしません（存在しない名前を渡しても、Playwright は全部で 0 件のときしか止まらず、黙って緑になります）。
#825 では、まとめ役が子の margin だけの直しを単体を流さずに push し、余白の持ち主の約束（`spacing-css.test.ts`）に反して CI が落ちました。

- 単体（実装役も流す）: `pnpm -C <作業ツリー>/apps/<アプリ> test`（触ったアプリの全件。`spacing-css.test.ts` があれば含む）。共有の CSS（`packages/ui`）なら、使う全アプリ分（`pnpm check:fast` が全パッケージを流す）。流したコミットを報告に書く
- E2E（サブエージェントは E2E を起動しない。[`orchestration.md`](./procedures/orchestration.md) §3 の「dev サーバー・E2E を起動しない」）: push した後、CI の `e2e` と `e2e-webkit` の**両方**が緑になるのを `gh pr checks <番号>` で見るまで、完了を報告せず、マージも頼みません。
  `e2e` は Chromium だけで、WebKit は別ジョブの `e2e-webkit` です（`@webkit` の spec が段組みやボタンの配置を測っています）。どちらも main の必須チェックです
- どのコミットの緑かを確かめる: `gh pr checks <番号>` は SHA を出しません。緑の run について `gh run view <run の番号> --json headSha` が `git rev-parse HEAD` と一致することを確かめます
- PR 本文に「E2E: CI の e2e・e2e-webkit が緑（run の番号・headSha）」を書く
- 置き場そのものを変えるときは、先に実画面で測る（[`live-check.md`](./procedures/live-check.md)「要素の置き場を決める前に測る」）

`pnpm check:fast` は E2E を省略します。`pnpm check:full` は E2E の全シャードを順に流すので、E2E の部分だけで手元で約 30 分かかります（変異の全シャードも流すので、全体はもっと長くなります）。PR の前の既定にはしません（CI の結果を待つか、上の絞り込みを使う）。

- `--changed` は `origin/main` との差分から、**同じパッケージの中で**関係する変異を選びます（パッケージ間の依存はたどりません）。
  変異検査の機構（`scripts/mutation-check.mjs` とその import。宣言のファイルを除く。下）か、リポジトリのルート直下の `.md` 以外のファイル（lockfile・`package.json` など）が差分にあると全件に倒れます。差分には未コミットの変更と未追跡のファイルも含みます。その枝で絞りたいときは `--base <ref>` で基準を変えます
  変異の宣言を書き足した・書き換えた枝は全件に倒れません（#829）。置き場ごとに割った先 `scripts/lib/mutation-declarations/` のファイル（予約の帯の文言を含む）が差分にあると、
  基準（`git merge-base <基準> HEAD`）の宣言と今の宣言を ID で突き合わせ、**足した・変えた宣言だけ**を選びます（`tests`・`pkg` だけの書き換えも拾います。消した宣言は選びません）。
  それに加えて、上の規則（差分のパッケージ・パッチが触るファイル・パッチ自体）でも選びます。宣言のファイルは pkg 配下の変更に数えません（数えると `scripts` の変異が全部選ばれる）。
  宣言の読み込みと書式を決めるファイル（束ねる入口 `scripts/lib/mutation-declarations.mjs`・ID の決め方 `scripts/lib/mutation-id.mjs` ほか、割った先の外にある機構）は今までどおり機構に数え、全件に倒れます。
  新しい pkg の最初の変異を足す枝は入口に 1 行足すので、全件に倒れます。基準の宣言を読めない（取り出しや読み込みが失敗した）ときも、理由を出して全件に倒れます
- 流し始める前に**件数と見込みの時間**が出ます（#508）。見込みは `RUNNER_COST_SECONDS` の目安（重い組だけは実測の表 `scripts/lib/mutation-weights.mjs`。足し方・測り方は [`mutations.md`](procedures/mutations.md) の「重い組の実測の表」。#546）からの計算で、9p の上や混んだ環境では何倍にもなります。
  `--changed` が全件に倒れたときは、その知らせ（⚠）と、手元で絞る `--id` の候補（全件に倒す条件を外して同じ規則で選び直したもの。足した・変えた宣言も拾う。基準の宣言を読めなかったときだけ、宣言の書き換えだけの変異を拾わない）も出ます。
  `--plan` を足すと、見込みだけを出して変異を流さずに終わります（ロックも取りません）
- `--changed` の基準がリモートの追跡ブランチ（`origin/main` など）のときは、`git ls-remote` でリモートの今の枝と比べ、違えば `git fetch` を促します（#508。止めはしません）。
  比べられなかったときもそう出ます。基準を `HEAD` やコミットにしたときは比べません
- 実行の最後に**所要時間**が出ます。計画の検証の見積もりは、直前の実行のこの行を根拠にします（手引きには秒数を書きません）
- 知らない指定（`--help` を含む）はエラーで止まります

**CI の変異検査は全件のまま、2 段に分けて並行に流します**（#481・決定は [`docs/adr/0029`](../adr/0029-mutation-shards-in-ci.md)・
設計正本 [`2026-10-31-ci-wait-design.md`](../superpowers/specs/2026-10-31-ci-wait-design.md)）。

- `--shard k/n` は全件を n 個に分けた k 番目を流します（1 から数える）。n 個を合わせると全件です。分け方は対照の組（`pkg` と `tests` が同じ変異）を割りません。
  CI は matrix の行の数だけジョブを起こし、番号と数を `strategy.job-index` / `job-total` から渡します（matrix の値は渡さない）
- `--jobs <数>` は HEAD の写しの作業ツリー（`git worktree`）をその数だけ作り、並列に流します。どの選び方とも組めます。
  **本体に未コミットの変更があると止まります**（写しに入らないため。宣言の表とパッチも先にコミットする）。依存は `pnpm install --offline --store-dir <本体の pnpm store path>` でストアから引くので、本体で `pnpm install` を済ませておきます。
  ストアの場所は本体の作業ツリーを cwd にして引く（`storeDirFor`。作業ツリーの中で引くと、そこのファイルシステムのストアを指す）。手で流すときも `--store-dir "$(pnpm -C <元の作業ツリー> store path)"` と、元の作業ツリーで引いた値を渡す。
  ストアを名指しで渡すので、一時ディレクトリがストアと別のファイルシステム（CI の `/tmp`・`TMPDIR=/dev/shm`）でも、pnpm が写しに倒れて入れられます（#535。渡さないと空のストアに切り替わり、`--offline` で落ちます）。
  作業ツリーは一時ディレクトリにロックつきで作り、終わると消します。殺されて残ったものは次の実行が消します（同じホストのものだけ）。
  子の出力は行の頭に `[w番号]` を付けてその場で流れます。子のテストランナーの並列は、コア ÷ ワーカーの数に抑えます（`--test-workers`。時間切れを「検出」と数えないため）
- `--jobs auto` は、直列の見込みが 2 分以上で、未コミットの変更が無いときだけ、コアの数（上限 8）で並列に流します（#856）。`pnpm check:fast` が使います。
  短い実行は、作業ツリーの準備（8 個で約 20 秒）などの分だけ直列の方が速いので並列にしません。未コミットの変更があるときは ⚠ の知らせを出して並列にしません。変更が宣言の表・パッチ・入口だけなら直列で流れ、ほかのファイルもあれば、いままでどおり流す前に止まります。
  **`check:fast` は、変更をコミットしてから流します。**
- **変異が増えて CI が遅くなったら、`.github/workflows/ci.yml` の `mutation` ジョブの matrix の行を足します**（スクリプトは変えない）。
  目安は設計正本 §6。各シャード・各ワーカーの所要時間はログの最後に出ます

**変異のパッチが当たるかは、`scripts/mutation-patch-check.mjs` が流す前に確かめます**（#830）。`scripts/mutations/*.patch` の全件に
`git apply --check` をかけ、当たらないパッチの名前を並べて非 0 で終わります（0 件も非 0）。作業ツリーを書き換えません。根はスクリプトの置き場から決め、引数を渡すと使い方を出して 2 で終わります。
CI と `pnpm check:fast` では、同じ確かめ（`scripts/lib/mutation-patch-apply.mjs`）を `scripts/mutation-check.test.mjs` の「宣言した変異が当たること」が流すので、
別の段にはしていません。push の前に単独で流す手順は [`mutations.md`](procedures/mutations.md) の「作り直す」にあります。

**変異を足すときは、宣言を表 `MUTATIONS` に足し（その `pkg` のファイル `scripts/lib/mutation-declarations/<pkg の / を - に替えた名前>.mjs` の末尾）、パッチを `scripts/mutations/` に置きます**
（宣言とパッチは 1 対 1。ID は詰めない・使い回さない）。表は #380 で機構（`scripts/mutation-check.mjs`）から分け、#723 で置き場ごとのファイルに割りました（`scripts/lib/mutation-declarations.mjs` は束ねる入口）。
足し方・作り直し方・消し方の手順は [変異の足し方・作り直し方](./procedures/mutations.md) にあります。

**変異検査は作業ツリーが汚れていると実行できません。** `mutation-check.mjs` は
対象箇所を意図的に壊して既存テストが赤くなるかを確認する仕組みのため、
コミットされていない変更が残っていると自分の変更なのか検出漏れなのか
区別できず、実行前に working tree のクリーンさを要求します。先にコミットしてから
走らせてください。
入口・宣言の表・パッチの置き場（`scripts/mutation-check.mjs`・`scripts/lib/mutation-declarations.mjs`・`scripts/lib/mutation-declarations/`・`scripts/mutations/`）の
未コミットの変更は除外して見るので、宣言とパッチを書き足した直後でも流せます（除外の一覧は `scripts/lib/mutation-git.mjs` の `DIRTY_CHECK_EXCLUDES`）。
入口から出した機構の lib（`scripts/lib/mutation-git.mjs`・`mutation-restore.mjs` など。宣言の表は含まない。#723。何をどこへ出したかは入口の冒頭のコメント）は除外に入れていないので、未コミットの編集があれば起動を拒みます。
入口は変異のパッチで書き換えない決まりで（除外した場所は、起動時と対照の使い回しの直前の汚れの検査から外れ、変異が残っていても次の起動が止まらないため）、変異で守りたい判定は lib の側に置きます。

**変異検査の対象はパッケージに限りません。`scripts/` 配下の検査本体も対象です**
（#174）。変異ごとのランナーは対象ディレクトリの `package.json` の `scripts.test` から
判定しますが、**`package.json` を持たないディレクトリは `node --test` を既定にします**。
`scripts/` がそれにあたり、以前はここで例外になって検査本体の自己テストだけが
変異検査の外にありました。対象を足すときにディレクトリ名で分岐を増やす必要は
ありません（判定は `scripts/lib/mutation-runner.mjs` の `detectRunner`、その自己テストは
`scripts/lib/mutation-runner.test.mjs`。宣言の全件でランナーが決まることは `scripts/mutation-check.test.mjs`）。

## 検査スクリプトを新しく足すとき

**末尾の起動判定は共有ヘルパを使ってください**（#197）。

```js
import { isDirectRun } from "./lib/direct-run.mjs";

// …

if (isDirectRun(import.meta.url, process.argv[1])) main();
```

`process.argv[1] === fileURLToPath(import.meta.url)` のような**文字列比較で書いては
いけません**。ESM ローダーは `import.meta.url` を実体パス（symlink 解決後）へ
正規化する一方、`process.argv[1]` は起動時に指定されたパスのまま残ります。
そのため symlink 経由（`node <symlink>`）で起動すると両者が一致せず、`main()` が
一度も呼ばれないまま**標準出力・標準エラーとも空で exit 0** になります。
「検査が何も実行せずに緑で終わる」という、憲法 原則 VII が最も嫌う形です。

このリポジトリは親プロジェクト側から `scripts/` を symlink で参照しうるため、
踏んだ瞬間に**全検査が無警告で空振り**します（#197 の時点では 10 本が該当）。

判定は `scripts/lib/direct-run.mjs` の 1 か所だけに置きます。各スクリプトへ
同じ式を写すと、直すときに片側だけが直ります（実際、#174 で
`scripts/mutation-check.mjs` だけを直したときに残り 10 本が取り残されました）。
`scripts/entry-point-wiring.test.mjs` が、`scripts/` 直下の検査スクリプトを
**git から導出して**、実際に symlink 経由で起動し直接起動と同じ結果になることを
確かめます。新しく足したスクリプトが古い書き方を持ち込めば、そこで落ちます。

**失敗で終わるときは `process.exit(1)` ではなく `process.exitCode = 1; return;` を使ってください**（#540）。
stdout / stderr がパイプ（CI・子プロセスとして呼ぶテスト）だと、Node の書き出しはパイプが満杯のとき
非同期のキューに回ります。`process.exit()` はそのキューを捨てるので、失敗の一覧のような長い出力が
負荷の下で途中で切れます（変異 853 の対照実行が CI でときどき落ちた原因）。`exitCode` を立てて戻れば、
書き出しを終えてから終わります。終了コードと出力は変わりません。`scripts/exit-flush.test.mjs` が、
大量出力を遅い読み手に読ませる実行と、`scripts/` 直下と `scripts/lib/` の `*.mjs`（テストを除く）を
構文木（`scripts/lib/process-exit-scan.mjs`）で見る導出で守ります。構文木では `process.exit`・`process["exit"]`・
`const { exit } = process` の使用と、`process.exitCode = N;` の後の `return` の書き忘れも拾います。
例外は同テストの `EXIT_ALLOWED` に理由つきで載せます。`mutation-check.mjs` は #542 で `exitCode` ＋ `return` に替えました
（ロックの解放・作業ツリーの後始末は `exit` フックが、変異の復元は終わる前に行います）。戻る先の無いシグナル・
`uncaughtException` のハンドラだけは、`scripts/lib/exit-after-flush.mjs` の `exitAfterFlush`（書き出しが終わるのを待ってから
`exit`）で終わります。この関数だけが `EXIT_ALLOWED` に載っています。

**`scripts/audit-*.mjs` と名付けると、名前だけで `scripts/scan-target-wiring.test.mjs` の対象になり、「走査対象: 」の出力と、`ci.yml` から呼ばれていることが求められます。**
重い処理や、検査でないものは `audit-` で始めません。起動が重くて外すものは、`scripts/entry-point-wiring.test.mjs` の `LAUNCH_EXCLUSIONS` に理由つきで載せます。

**子プロセスを使って依存の解決を確かめる検査は、環境変数を絞ります。** vitest のワーカーは `NODE_PATH` を積んでいて、
そのまま継承すると、`package.json` に宣言が無くても解決できてしまいます。素の Node の解決規則だけで見る形
（`env -i PATH=$PATH node …`）にします。`pnpm test` が緑でも、依存の宣言が足りている証拠にはなりません（ランナーを経由しない経路で初めて落ちる）。

**`*.md` を見る検査は、`ci.yml` の `docs` ジョブへ置きます。** `quality` は `*.md` 以外の変更が無いと走りません（`docs/adr/0009`）。

## 新しいパッケージを足すと検査が赤くなる

構造監査（`scripts/audit-structure.mjs`）とログ衛生（`scripts/audit-log-hygiene.mjs`）は、
走査対象を `SCANNED_PACKAGES` / `EXCLUDED_PACKAGES` として**宣言**し、実行時に
workspace の実体（`pnpm -r list --depth -1 --json`）と全単射で照合します
（決定は [`docs/adr/0014`](../adr/0014-scan-target-integrity.md)）。したがって、
`packages/` や `apps/` 配下に新しいパッケージを足すと、宣言に足すまで両方の検査が
非ゼロで終了します。

**道具のパッケージ（`apps/<id>-web`・`packages/<id>-core`）は、宣言に書き足しません。** 道具の一覧
（`apps/tasuki-sync/src/application/tool-id.ts` の `TOOL_IDS`）から導くので、一覧へ足します（下の「新しい道具を足すとき」）。
道具でないパッケージ（共有のパッケージなど）の正しい直し方は次のどちらかです。

- **走査対象に入れる**: `SCANNED_PACKAGES` に `{ pkg, src, test, entry }`（構造監査）
  または `pkg`（ログ衛生）を追記する。**`src` / `test` / `entry` に書けるのは
  ディレクトリ名・ファイル名か `null`（そのディレクトリを持たない）だけです。**
  空文字列を書くと「パッケージ直下」を指す形になり、走査対象を静かに 1 つ失うため、
  構造監査が「走査対象の宣言が不正です」で落とします（ADR-0014 決定 9）
- **理由つきで除外する**: `EXCLUDED_PACKAGES` に、なぜ検査しないかの理由とともに追記する
  （例: `packages/ui` は src・tests とも TS を 1 つも持たないため除外）

**「宣言から消す」で赤を消してはいけません。** 落ちているのは検査対象が見つからない
ことそのものであり、対象を宣言から外せば検査は通りますが、そのパッケージは
以後どちらの検査にも一切引っかからなくなります。これは #135 が塞いだ「新設パッケージが
黙って対象外になる」経路を、宣言を削ることで自ら再現する行為です。除外する場合も
必ず理由を書き、`EXCLUDED_PACKAGES` から漏らさないでください。

### 新しい道具を足すとき

構造監査・ログ衛生・ドメインの副作用・部品層・同期の境界の監査は、道具のパッケージ名を道具の一覧から導きます
（`scripts/lib/tools.mjs`・#856）。実体との照合は残っているので、**一覧とパッケージの片方だけを足すと赤になります。**
一覧を字で読むので、`tool-id.ts` の宣言の形が変わったとき・定数と配列に過不足があるときは、監査がエラーで止まります。

手で足すのは、人が決めて書く表です。

| 場所 | 足すもの | 足し忘れると |
|---|---|---|
| `scripts/audit-dependency-direction.mjs` の `ALLOWED` | 画面と core の行・`apps/tasuki-sync` の行の core（E2E から画面を読むなら `e2e` の行も） | 監査が赤 |
| `scripts/audit-domain-error-shape.mjs` の `DOMAIN_ERROR_TARGETS` | core のドメインエラー型 | 名前が `Error` で終わる型なら監査が赤（下の「ドメインエラー型を改名・削除しても…」） |
| `scripts/lib/layer-direction.mjs` の `WEB_IO_FILES` | 画面の端末 I/O のファイル（`router.ts`・`storage/` など） | **赤にならないことがある**（純粋判断のファイルとして数えられ、その向きの規則だけで見られる） |
| `scripts/audit-assembly-wiring.mjs` の `parts` | 組み立てのファイル | 自己テストが赤 |
| `scripts/lib/tools.test.mjs` | 綴りと並び（一覧が壊れても監査どうしは食い違わないので、字で固定している） | 自己テストが赤 |
| `e2e/screenshots/targets.json` | 画面を撮る対象（`apps/` の全部が載る） | 自己テストが赤 |
| `scripts/mutations/` | `TOOL_IDS` の行を変えるパッチの作り直し（行が変わって当たらなくなる） | 自己テストが赤 |

ほかの道具と違うところ（テストの置き場の名前・WebSocket を持つファイルなど）は、各監査の「道具だけの例外」の表に
「道具名 → 違うところ」で理由を添えて書きます。一覧に無い道具名が残っていると、監査がエラーで止まります。

テストの期待値のうち、道具の数や並びを写しただけのものは一覧から導きます（E2E は `e2e/support/tool-lists.ts`）。
手で足すのは、字で固定する表と、人が決めて書く表（区画の割り当て・旗の表・見出しの表・道具ごとの目印と手順など）です。

| 一覧 | 綴りを字で固定する所 | 並びを字で固定する所 |
|---|---|---|
| `tool-id.ts` の `TOOL_IDS` | `apps/tasuki-sync/test/tool-id.test.ts`・`scripts/lib/tools.test.mjs` | `scripts/lib/tools.test.mjs` |
| 玄関の `TOOLS`・`OFF_HAND_TOOLS` | `apps/landing/tests/tools.test.ts` | 同じ |
| web-kit の `TOOL_DESTINATIONS` | `packages/web-kit/tests/room-call.test.tsx` | `apps/landing/tests/tools.test.ts` |

**ここを一覧から導く形に変えないでください。** ほかのテストは一覧から期待値を作るので、一覧が壊れたときに赤になるのはここだけのことがあります。

道具の抜けの多くは、単体テストか、E2E の spec の読み込み時の突き合わせが落とします。次の 3 つは、足し忘れても落ちません（2026-12-28 に確かめた分）。

- `apps/tasuki-sync/test/live-ws.hub-passphrase.test.ts` の、道具ごとの拒否の確かめ
- `apps/tasuki-sync/test/live-ws.join-entries.test.ts` の `ENTRIES`（いまも一部の道具だけ）
- `e2e/specs/takeaway-put-row-align.spec.ts` の `ROW_TOOL_IDS`（載っていない道具は、隣と比べた数を確かめない）

札に載せない道具を増やすときは、`e2e/support/tool-lists.ts` の `OFF_HAND_IDS` にも足します。

## ディレクトリを移設・改名すると検査が赤くなる

パッケージ名だけでなく、**宣言から導出される走査ディレクトリの実在**も検査します
（`packages/<pkg>/src` や、構造監査が見る `test` ディレクトリ・エントリポイント）。
`packages/<pkg>/src` を `packages/<pkg>/source` へ改名すると、パッケージ名は workspace に
残っているため全単射照合は通りますが、実在確認が次の形で落とします。

```
[audit-log-hygiene] 走査対象の宣言が実体とずれています
  宣言にあるが実在しない: packages/protocol/src    ← 移設したなら宣言を直す
  現在の走査対象: 8 パッケージ / 118 ファイル
```

直し方は移設に合わせて宣言を直すことです。**走査量の行も一緒に読んでください。**
実在確認を通った対象だけを数えているので、この例の「8 パッケージ」は 1 つ失った
ことを示しています。

この検査が無かったころは、1 パッケージ分の `src` を失っても走査量が減らないまま
（他パッケージ分でファイル数が非ゼロなので 0 件ガードにも掛からず）緑になりました
（Issue #158。決定の根拠は [`docs/adr/0014`](../adr/0014-scan-target-integrity.md) 決定 1・
決定 9）。

**ディレクトリ（cwd）を変えたら、`.env` を置いて全テストを流します。** 作業ディレクトリが変わると、テストのプロセスに `.env` が流れ込みます
（Bun はテストランナーも `.env` を読みます）。塞ぎ方は 2 経路あります（`--env-file` による明示と、継承する環境変数）。
`apps/tasuki-sync/test/poker/helpers.ts` が両方を塞いでいます。移設後は、濃い値の `.env` を置いた状態で流して確かめます。

**ドメインエラー型を改名・削除しても検査が赤くなります。**
`scripts/audit-domain-error-shape.mjs` は core のドメインエラー型を
`DOMAIN_ERROR_TARGETS` として**ファイル名と型名で宣言**し、宣言した型宣言が実在するか
までを見ます（[`docs/adr/0016`](../adr/0016-core-domain-representation.md) 決定 2 項目 3）。
型を改名したら宣言も直してください。**赤を消すために宣言から消さないこと** — 消した型は
以後どれだけ文言を持たせても検出されません。新しいドメインエラー型を足したときも宣言へ
追記します。`packages/*-core/src` で名前が `Error` で終わる型は、宣言にも除外（`NOT_DOMAIN_ERRORS`）にも
無ければ赤くなります。宣言した合併に並ぶ型（timer-core の `EmptyName` など）も同じです。
名前が `Error` で終わらず、宣言した合併にも並ばない型は見つけられないので、手で足します。
WS プロトコルの `ProtocolError` や `ServerMessage` は**対象外**です。これらは `message` を持つのが正しく、
宣言へ入れると誤検出になります。除外へ足すときは理由を書きます。

**`packages/` 配下へパッケージを足すと、SC-039②③④ の照合先にも入ります。**
構造監査の SC-039②③（生きたモジュールの中の死んだ公開データ・公開記号）は、
照合先を `SCANNED_PACKAGES` のうち `packages/` 層で `src` を持つ宣言から導きます
（[`docs/adr/0014`](../adr/0014-scan-target-integrity.md) 追記・#180）。参照元は層を問わず、
`src` と `entry` を持つ宣言すべての到達可能なファイルです（テストは含めません。FR-090）。
**SC-039④（公開契約に載っているだけの値）の照合先は、同じ宣言の `entry` そのもの**
（＝ `packages/<pkg>/<src>/<entry>`）です。走査量は次の 1 行で名乗ります。

```
[audit-structure] SC-039②③ の走査対象: 照合先 4 パッケージ / 29 ファイル、参照元 9 パッケージ / 191 ファイル、公開契約 4 ファイル
```

宣言から導いた一覧と、実際に組み立てた一覧が食い違うと落ちます。**照合はパッケージ単位と
ファイル単位の両方で行います。** パッケージ単位だけだと、「そのパッケージは残るが特定の
ファイルだけが集合から抜ける」狭め方が素通りするためです（実測で exit 0 でした）。
**`src` を宣言したのに `entry` を書かないと落ちます** — その形は SC-027 の測定対象からも
SC-039 の参照元からも静かに外れるためです（外れても走査量は他パッケージ分で非ゼロのまま
なので、0 件ガードでは捕まりません）。

**`index.ts` に載せる記号には条件があります（SC-039④）。**
値（関数・定数）は、そのパッケージの**外の製品コード**が取り込むものだけを列挙します。
型は、列挙した値の**署名から到達できる**なら、取り込まれていなくても列挙してよい
（[`docs/adr/0016`](../adr/0016-core-domain-representation.md) 追記 2026-09-01・#182）。
**SC-039④ が数えるのは値だけです** — 型が署名から到達できるかの判定には型解決が要り、
検査の素朴さと引き換えになるためです。型の妥当性はレビューが見ます。
判定は `index.ts` の書き方だけで行うので、`export type { … }` かインラインの `type` を
書き忘れた型は値として数えられます（過剰報告＝赤へ倒れます）。
**値を `index.ts` から落とす前に、その値が残す型の位置（`typeof X`）に現れないかを見ます。**
値を落としても、型が `typeof X` でその値を指していると、型が壊れます（値として数える検査は、型の位置の参照を見ません）。

**サブパスから取り込まれている値は、`index.ts` に載せません。**
`@tasuki/timer-core/aggregate` のようなモジュール単位の入口は `index.ts` を通らないため、
**外から使われていても index の列挙が使われた根拠にはなりません**。SC-039④ がサブパスの取り込みを数えないのはこのためで、「代わりの入口が
あるなら列挙しない」に当たります（#220 で `packages/timer-core` の上限値の定数が
これに該当しました。利用側は 1 ファイルも変えずに列挙だけを落としています）。

⚠ **サブパスを新しく使うときは、`packages/timer-core/package.json` の `exports` に入口があるかを先に見てください。**
解決の正本は `exports` です（#592。`apps/timer-web` の vite・vitest の alias と、`tsconfig.json` の `paths` は消しました）。
`exports` に無いサブパスを import すると、tsc（TS2307）・vite・vitest・bun のどれも落ちます。使うときは `exports` に 1 行足してください。

**SC-039③ と SC-039④ は別のことを測ります。** ③は宣言ファイルの `export` が要るか、
④は公開面に載せる理由があるかです。**どちらも型は数えません**（#223。判定に型解決が要り、
検査の素朴さと引き換えになるため。③は 2026-09-02 まで型を数えており、挙がっていた件数の
大半が「公開契約に載せると決めた型」でした）。`index.ts` から記号を落としても**③の件数は動きません**
（再エクスポートは参照の根拠から外しているため）。逆に、③の例外表
（`SC039C_EXCEPTIONS`）に載っている記号でも、④の判断は別に必要です。

**SC-039③ が新しく記号を検出しても、構造監査は緑（exit 0）のままです。**
測定値は合否を持ちません（[`docs/adr/0009`](../adr/0009-ci-scope-and-checks.md) D2）。
落ちるのは計測器のほう（走査範囲のずれ・0 件・例外表の腐り）だけです。検出された記号を
`SC039C_EXCEPTIONS` へ逃がすのは、**その公開を失うと検査そのものが弱くなるときだけ**に
してください。「まだ決めていない」は理由になりません（例外へ入れた瞬間に指標が 0 へ戻り、
判断すべき対象が見えなくなります）。

**大きいファイルと写しが増えたら、知らせが出ます（SC-040・SC-041。#856）。** どちらも合否を持たず、落ちません。

- SC-040 は、製品コードの 300 行を超えた分の行数の合計です。お題の定型文のデータは `SC040_EXCEPTIONS` に理由つきで外してあります。
  外してよいのは、行数が設計の複雑さを表さないデータだけです
- SC-041 は、別のファイルと 20 行以上（空行・コメント・取り込み・閉じ括弧だけの行を除く）同じ塊に入る行数の合計です。名前を変えた写しは見つけられません。
  同じファイルの中の繰り返しも数えないので、繰り返しを持つファイルを分けると増えることがあります（隠れていた写しが見えるようになっただけなら、そう PR に書きます）
- merge-base より増えると、増えたファイルと写しの相手を名指しします。手元では `check:fast` の最後、PR では CI の `quality` の Summary に出ます
- 知らせが出たら、分ける・寄せるか、そのままにする理由を PR に書くかを決めます（共有へ出す基準は [`docs/adr/0007`](../adr/0007-abstraction-criteria.md)）。
  今の内訳は `node scripts/audit-structure.mjs --details` で見られます

**ドメインが環境から値を直読みしたら検査が赤くなります。**
`scripts/audit-domain-side-effects.mjs` は `DOMAIN_PACKAGES` として宣言した core の
`src/` に、`Date.now(` / `Math.random(` / `new Date(` / `performance.now(` / `crypto.` /
`process.env` が字面として現れないことを見ます
（[`docs/adr/0016`](../adr/0016-core-domain-representation.md) 決定 2 項目 4）。
**コメント行も読みます** — 「無いこと」を求める検査は読み飛ばすと緑に倒れるためで、
core の docstring にこれらの語を書くこともできません（「現在時刻」等と書いてください）。
時刻・乱数・環境変数は引数で注入し、読み取りはアダプタ（境界）へ置きます。
**赤を消すために `EXCLUDED_PACKAGES` へ逃がさないこと** — 逃がした対象は以後どれだけ
副作用を持ち込んでも検出されません。宣言を 1 行移すだけで全単射照合も 0 件ガードも
自己テストも素通りし、ドメインの半分が黙って無検査になります（気づく手掛かりは走査量の
出力が「2 パッケージ」から減ることだけです）。
**禁止語彙の正本は同スクリプトの `FORBIDDEN` 配列です。** 上に並べた 6 語も
[`docs/adr/0016`](../adr/0016-core-domain-representation.md) の記載も手書きの写しなので、
7 語目が入ると黙って古くなります。実際に何を見ているかは正本で確かめてください。

**この検査は「足りる」とは言いません。** `globalThis["Date"].now()` のような
計算プロパティや `const D = Date; D.now()` のような別名束縛はすり抜けます。
純粋性を見ているのではなく、字面を見ているだけです。

**同じ検査が、web アプリをまたぐ共有の純粋な置き場（`packages/web-kit/src/pure`）も見ます**（#723。宣言は `SHARED_PURE_DIRS`）。
当てるのは上の 6 語（`FORBIDDEN`）だけで、ドメインに当てている「投げない・モジュールの状態を持たない」は当てません。
走査量の出力の後ろの「共有の純粋な置き場 N か所 / M ファイル」がその分です。**DOM の語（`window`・`document`・`localStorage` など）は
語彙に無く、ドメインでも共有の置き場でも見ていません**（[`docs/adr/0015`](../adr/0015-web-layer-structure.md) の追記（2026-11-30・#723）の「影響」）。

shellcheck・自己テスト（`node --test`）の対象は宣言ではなく `git ls-files` からの
導出（`scripts/list-scan-targets.mjs`）です。`scripts/` 配下に `*.sh` や `*.test.mjs` を
置けば自動で対象に入るため、こちらは追記の必要がありません。

リンク検査（`scripts/check-links.mjs`）は追跡下の `*.md` を `LIVE_DOCS` と
`DORMANT_DOCS` の宣言へ全分割します。新しいディレクトリに文書を置いたときの扱いは
同スクリプト内のコメントを参照してください。

**現役の規範文書（`LIVE_DOCS`）では、インラインコードに書いたリポジトリ内のパスも
検査します。拡張子の有無は問いません**（#156）。ディレクトリ参照
（`apps/tasuki-sync/src/adapters`）も、`path:line` 表記の**行番号が対象ファイルの
行数を超えていないか**も見ます。次の 3 つは対象外です。

- グロブ・変数展開・メタ変数を含むもの（`packages/*/src`・`apps/${APP}/dist`・
  `packages/<pkg>/src`）。**任意の名前を表したいときは `<…>` で書いてください**
- `docs/adr/0002` のような **ADR 番号の接頭辞**。ディレクトリではなく
  「その番号で始まる ADR が実在するか」で解決します（番号が飛べば赤になります）
- 例外表（`MISSING_PATH_EXCEPTIONS` / `STALE_LINE_REF_EXCEPTIONS`）に理由つきで
  登録したもの。**一度も赤を抑えなかったエントリは検査が落とします**

相対リンクの側では、ネストした角括弧（`[![alt](img.png)](link.md)`）の外側と、
題名つきリンク（`[a](./a.md "title")`）も検査対象です。
