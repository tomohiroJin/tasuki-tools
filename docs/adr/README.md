# アーキテクチャ決定記録（横断）

このディレクトリには、**複数のアプリ・パッケージにまたがる**設計判断を記録します。
Michael Nygard 形式（背景 / 決定 / 影響 / ステータス）に従い、「なぜその選択をしたか」を残します。

**このファイルは索引です。決定の中身の正本は各 ADR で、ここには写しません。**
主題から探すなら「主題別の地図」、番号から探すなら「一覧」、
「`docs/adr/0037` 決定 3 の追記」のように名指しされた追記を引くなら [`addenda.md`](./addenda.md) を見てください。

> ADR は不変の記録です。判断が覆ったら ADR を削除せず、新しい ADR で `Superseded`（置換）します。
>
> 採択しなかった ADR も削除せず、ステータスを `Rejected` にして残します（`docs/adr/0002` の追記（2026-11-07・#561））。
> 採択は、別の PR で Proposed → Accepted へ書き換えるほか、**追記**に限り、採択する PR のマージで採択する形（ステータスを「Accepted（<起草の日付>起草。この追記を入れた PR のマージで採択）」と書いてからマージする）も取れます（`docs/adr/0030` 決定 1 の 2026-12-20 と 2026-12-30（#907）の追記）。
>
> 決定は変えず、本文が語る現況が事実でなくなったときの直し方は、`docs/adr/0002` の追記（2026-09-09・#258）が定めます。

雛形は [`template.md`](./template.md)、採番と直し方の規約の正本は
[`docs/adr/0002`](./0002-document-system-three-layers.md) です。

## 置き場の使い分け

| 置き場 | 範囲 |
|---|---|
| `docs/adr/`（ここ） | `packages/` と複数の `apps/` にまたがる判断（0001〜） |
| `docs/timer/adr/` | timer（`apps/timer-web`・`packages/timer-core`・同期サーバーの timer の部分）に閉じた判断（0001〜） |
| `docs/poker/adr/` | poker（`apps/poker-web`・`packages/poker-core`・同期サーバーの poker の部分）に閉じた判断（0001〜） |

- 同期サーバーは `apps/tasuki-sync` の 1 本です（経緯は `docs/adr/0004` の追記（2026-09-08・#95 S2））。
- `docs/timer/adr/README.md` は「TDD Mob Pro Timer の重要な設計判断」を対象と宣言しているため、
  横断的な判断はそちらに入れません。
- お題・ルーレット・進行タイマー・チェックイン・うちわけ・ダイス・投票・あみだくじ・玄関（landing）には、アプリごとの ADR の置き場が今はありません。
  これらの道具ごとの決定は、このディレクトリにあります（下の「文脈（道具）ごとの決定」「入口と URL」）。ドメインの表現の記録もその ADR に書きます（`docs/adr/0016` の追記（2026-11-30・#723））。

**採番は各ディレクトリで独立**です。参照するときは `docs/adr/0001` のように
置き場ごと書いてください。

## 主題別の地図

知りたいことから ADR を引くための束ねです。1 つの ADR が複数の主題に出ることがあります。
ガイド（今日どう書くか）は、主題ごとに関係するものを添えています。

### 文書体系と運用

- [0002](./0002-document-system-three-layers.md) — 憲法・ADR・ガイドの三層、採番、ADR と設計文書の直し方（規則の多くは追記にある）
- [0003](./0003-agile-operations.md) — アジャイル運用（DoD・EARS・バックログ・振り返り。計画のゲートは追記）
- [0013](./0013-pr-granularity.md) — PR の粒度
- ガイド: [`design-doc-revision.md`](../guides/design-doc-revision.md)・[`counting-and-writing.md`](../guides/counting-and-writing.md)・
  [`definition-of-done.md`](../guides/definition-of-done.md)・[`ears-writing.md`](../guides/ears-writing.md)・
  [`plan-writing.md`](../guides/plan-writing.md)・[`retrospective.md`](../guides/retrospective.md)・
  [`pr-granularity.md`](../guides/pr-granularity.md)

### 全体の構成と層

- [0004](./0004-sync-server-ports-and-adapters.md) — 同期サーバーの構成（ポート/アダプタ・組み立て）
- [0005](./0005-result-and-boundary-validation.md) — エラーの表し方と境界の検証
- [0007](./0007-abstraction-criteria.md) — 抽象を入れる基準
- [0015](./0015-web-layer-structure.md)・[0019](./0019-web-layer-scope-includes-landing.md) — web 層の責務の分け方と、その適用範囲
- [0016](./0016-core-domain-representation.md) — ドメイン（core）の表現と、揃える点
- [0017](./0017-bounded-contexts-and-packages.md) — 文脈の分割とパッケージの依存の向き
- [0020](./0020-invite-browser-operations.md) — 招待のブラウザ操作の共有
- ガイド: [`architecture.md`](../guides/architecture.md)

### 文脈（道具）ごとの決定

- [0017](./0017-bounded-contexts-and-packages.md) — 文脈の一覧の起点（文脈が増えるたびに追記がある）
- [0021](./0021-topic-as-shared-context.md) — お題
- [0026](./0026-facilitator-roulette.md) — ルーレット
- [0027](./0027-agenda-timer.md) — 進行タイマー
- [0028](./0028-checkin-cards.md) — チェックイン（会の始まりと終わりの札）
- [0038](./0038-track-uchiwake.md) — うちわけ（作業の内訳の記録）
- [0039](./0039-dice.md) — ダイス（全員が同じ出目を見る）
- [0040](./0040-takeaway-box.md) — 持ち帰り（道具の結果をルームの揮発の箱に預け、玄関で 1 本の Markdown にまとめる）
- [0041](./0041-vote.md) — 投票（その場で問いを立てて票を集める。締め切るまで票の中身を伏せる）
- [0042](./0042-amida.md) — あみだくじ（進行役や係を一度に割り振る）
- [0045](./0045-memo.md) — メモ（全員で同時に取るメモ）
- [0044](./0044-dice-stage-offscreen-worker.md) — ダイスの 3D の舞台を Worker の OffscreenCanvas で描く（0039 決定 4 の Worker の禁止を改める）
- 道具が足すデータの分類と脅威表の射程は [0011](./0011-threat-model-and-data-classification.md) の追記にあります
- timer・poker に閉じた決定は [`docs/timer/adr/`](../timer/adr/README.md)・[`docs/poker/adr/`](../poker/adr/README.md)
- ガイド: [`architecture.md`](../guides/architecture.md)・[`product-positioning.md`](../guides/product-positioning.md)

### UI・デザインシステム

- [0001](./0001-design-system-scope.md) — デザインシステムの適用範囲と層
- [0022](./0022-ui-components-layer.md) — 部品層
- [0023](./0023-timer-without-tailwind.md) — timer の CSS の組み方
- [0025](./0025-responsive-layout.md) — 幅・器・段組み・ボタン
- [0035](./0035-spacing-owner-and-stack-components.md) — ブロックの間と並びの部品
- [0036](./0036-dock-grid-layout.md) — 下端に留める帯の並べ方
- ガイド: [`definition-of-done.md`](../guides/definition-of-done.md)・手順書 [`live-check.md`](../guides/procedures/live-check.md)。部品の使い方は [`packages/ui/README.md`](../../packages/ui/README.md)

### 入口と URL

- [0018](./0018-single-entry-and-url-scheme.md) — 入口（玄関）と URL の体系
- [0019](./0019-web-layer-scope-includes-landing.md) — 玄関（landing）を web 層の規範に含める

### テストと検査

- [0006](./0006-test-conventions.md) — テスト規約
- [0009](./0009-ci-scope-and-checks.md) — CI が守る範囲と検査の配置
- [0014](./0014-scan-target-integrity.md) — 検査の走査対象の決め方
- [0029](./0029-mutation-shards-in-ci.md) — 変異検査の流し方（E2E を変異の対象にしないことは #832 の追記）
- [0043](./0043-mutation-id-from-patch-name.md) — 変異の ID をパッチのファイル名から導く（通しの連番を外す）
- [0034](./0034-scheduled-mutation-survey.md) — 自動の変異の定期調査（**Rejected**。採らなかった案の記録）
- ガイド: [`checks.md`](../guides/checks.md)・[`testing.md`](../guides/testing.md)・[`ci.md`](../guides/ci.md)・手順書 [`mutations.md`](../guides/procedures/mutations.md)

### 依存の供給網

- [0008](./0008-dependency-supply-chain.md) — 供給網対策
- [0010](./0010-trust-policy.md) — trustPolicy
- [0024](./0024-vulnerability-detection-outside-ci.md) — 脆弱性の検知と修正の提案の置き場
- ガイド: [`dependency-updates.md`](../guides/dependency-updates.md)・[`dependency-overrides.md`](../guides/dependency-overrides.md)

### セキュリティ

- [0011](./0011-threat-model-and-data-classification.md) — 脅威モデルとデータ分類
- [0012](./0012-logging-secrets-and-disclosure.md) — ログ・秘密・開示
- ガイド: [`security.md`](../guides/security.md)

### 開発環境

- [0031](./0031-toolchain-declaration-and-preflight.md) — 道具の版の宣言と、検査の前の確認
- [0033](./0033-cloud-session-toolchain.md) — クラウドのセッションでの道具の揃え方
- ガイド: [`development.md`](../guides/development.md)（前提）・[`development-environments.md`](../guides/development-environments.md)

### AI 駆動開発

- [0030](./0030-ai-driven-development-operations.md) — AI に任せる範囲と運用
- [0032](./0032-agent-guard-for-production-commands.md) — 本番デプロイのコマンドを止めるフック
- [0037](./0037-agent-guard-beyond-production.md) — 歯止めを本番デプロイの外へ広げる
- 要約は [`ai-manifesto.md`](../ai-manifesto.md)、今日の動き方は [`AGENTS.md`](../../AGENTS.md)
- 手順書: [`procedures/README.md`](../guides/procedures/README.md)（敵対的レビュー・並行実装のまとめ役ほか）

## 一覧

ステータスは各 ADR の冒頭の行のものです。備考は、**読むときに注意が要るもの**
（追記が自分のステータスを持つ・決定の一部が別の ADR に置き換わった・撤回した）だけを書いています。
追記の一覧は [`addenda.md`](./addenda.md) にあります（見出しのある追記は全部。本文の中の追記は拾えた範囲）。

| # | タイトル | ステータス | 備考 |
|---|---|---|---|
| [0001](./0001-design-system-scope.md) | デザインシステムの適用範囲と層構造 | Accepted | 決定 1 の一部を 0022（#320 の追記）と 0023（#321 の追記）が置換 |
| [0002](./0002-document-system-three-layers.md) | 文書体系の三層構造 | Accepted | 直し方の規則が追記にある（#71・#258・#506・#561） |
| [0003](./0003-agile-operations.md) | アジャイル運用の形式化 | Accepted | |
| [0004](./0004-sync-server-ports-and-adapters.md) | 同期サーバーはポート/アダプタ構成を標準とする | Accepted | 同期サーバーの統合は追記（#95 S2） |
| [0005](./0005-result-and-boundary-validation.md) | 境界の型安全と関数型中心（Result 型のエラー処理と Valibot 境界検証） | Accepted | |
| [0006](./0006-test-conventions.md) | テスト規約（検査は壊して確かめる） | Accepted | 追記は見出しでなく本文の中にある |
| [0007](./0007-abstraction-criteria.md) | 抽象の導入基準 | Accepted | |
| [0008](./0008-dependency-supply-chain.md) | 依存の供給網対策 | Accepted | 決定の一部（CI の `audit`）を 0024 が置換（#334 の追記） |
| [0009](./0009-ci-scope-and-checks.md) | CI が守る範囲と検査の配置 | Accepted | ジョブの構成は追記で変わっている（#334 は 0024、#481 は 0029） |
| [0010](./0010-trust-policy.md) | trustPolicy による信頼証跡の降格拒否 | Accepted | |
| [0011](./0011-threat-model-and-data-classification.md) | 脅威モデルとデータ分類 | Accepted | 本文は改訂を重ねている（冒頭のステータスの行に履歴）。追記（#638・#476・#476 第 2 段・#671・#672・#725）は見出しに Accepted。追記（#741）も Accepted（2026-12-08・0040 と一緒に採択）。追記（#573）も Accepted（2026-12-08・0041 と一緒に採択）。追記（#735）も Accepted（2026-12-14・0042 と一緒に採択）。追記（#764・#769）も Accepted（2026-12-14）。追記（#423。持ち票の候補 30 個）は、この追記を入れた PR のマージで採択。追記（#448。お題の一覧）は Accepted（2026-12-31 起草・追記を入れた PR のマージで採択） |
| [0012](./0012-logging-secrets-and-disclosure.md) | ログ・秘密・開示の取り扱い | Accepted | 追記（#459・#638）は見出しに Accepted |
| [0013](./0013-pr-granularity.md) | PR の粒度 — 既定は 1 Issue = 1 PR | Accepted | |
| [0014](./0014-scan-target-integrity.md) | 検査の走査対象は宣言と実体の照合で決める | Accepted | |
| [0015](./0015-web-layer-structure.md) | web 層は「純粋関数・同期フック・画面」に責務を分ける | Accepted | 追記（#598・#592・#723）も Accepted。#723 はアプリをまたぐ純粋判断と端末 I/O の共有先（`@tasuki/web-kit/pure`・`@tasuki/web-kit/device`）。適用範囲の正本は 0019 |
| [0016](./0016-core-domain-representation.md) | ドメインの表現は選択制とし、揃える点を定める | Accepted | 追記（#600）は Rejected。追記（#723。決定 1 の記録先の読み方）は Accepted |
| [0017](./0017-bounded-contexts-and-packages.md) | 文脈を 3 つに割り、メンバーシップを上流に置く | Accepted | 文脈は追記で増えている（題の数は採択時のもの）。追記（#599・#476・#725）も Accepted。追記（#573。文脈を 10 にする）も Accepted（2026-12-08・0041 と一緒に採択）。追記（#735。文脈を 11 にする）も Accepted（2026-12-14・0042 と一緒に採択） |
| [0018](./0018-single-entry-and-url-scheme.md) | 入口を LP に一本化し、URL 体系を揃える | Accepted | 追記（#638・#476・#725・#725 の 2。戻す先の許可の一覧を札に載せない道具へ広げる・#725 の 3。在席の表示に札に載せない道具の名前を出す）も Accepted。追記（#738。玄関の説明のページの経路を足す）も Accepted（2026-12-08）。追記（#573。投票の公開パスと 8 枚目の札）も Accepted（2026-12-08）。追記（#735。あみだくじの公開パス）も Accepted（2026-12-14・0042 と一緒に採択）。追記（2026-12-08。題を「データの扱い」へ戻す・#763・#766）も Accepted（2026-12-14） |
| [0019](./0019-web-layer-scope-includes-landing.md) | web 層の規範の適用範囲に `apps/landing` を含める | Accepted | |
| [0020](./0020-invite-browser-operations.md) | 招待のブラウザ操作を共有フックに集める | Accepted | 決定の一部（スタイル）を 0022 が置換（#320 の追記）。#447 の追記がルームの見出しの扱いを変えた |
| [0021](./0021-topic-as-shared-context.md) | お題を 4 つ目の文脈にし、ルームの全接続へ同じフレームで配る | Accepted | 決定 7 の一部を追記（#371）が改めた。追記（#448。お題の一覧）は Accepted（2026-12-31 起草・追記を入れた PR のマージで採択）。追記（#423。投票の順を一覧へ戻す例外）は、この追記を入れた PR のマージで採択 |
| [0022](./0022-ui-components-layer.md) | 部品層を置き、共有は既定・外すなら申告する | Accepted | 一部を 0023（#321 の追記）と 0035（#553 の追記）が置換 |
| [0023](./0023-timer-without-tailwind.md) | timer は Tailwind を使わず、素の CSS とトークン層・部品層で組む | Accepted | |
| [0024](./0024-vulnerability-detection-outside-ci.md) | 依存の脆弱性の検知を CI から GitHub と Renovate へ移す | Accepted | 0008 の決定の一部を置換。推移依存の扱いは追記（#444） |
| [0025](./0025-responsive-layout.md) | 幅の段・器・段組み・ボタンを部品層で揃える | Accepted | 決定 5 の帯の並びを 0036 が置換（#554 の追記） |
| [0026](./0026-facilitator-roulette.md) | ルーレットを 5 つ目の文脈にし、乱数と一周の規則をサーバーが持つ（決定 4 は #427 で撤回） | Accepted | 決定 4 は撤回（決定 4 の中の「撤回」の段） |
| [0027](./0027-agenda-timer.md) | 進行タイマーを 6 つ目の文脈にし、自動で次へ移す判断と期限をサーバーが持つ | Accepted | |
| [0028](./0028-checkin-cards.md) | 会の始まりと終わりの札を 7 つ目の文脈にし、匿名はサーバーが送らないことで守る | Accepted | |
| [0029](./0029-mutation-shards-in-ci.md) | 変異検査は全件のまま、ジョブと作業ツリーの 2 段に分けて並行に流す | Accepted | 追記は末尾（#832: E2E を変異の対象にしない）。この追記も Accepted（この追記を入れた PR のマージで採択） |
| [0030](./0030-ai-driven-development-operations.md) | AI 駆動開発の運用 —— 任せる範囲を決め、品質は機械的な検査で保証する | Accepted | 追記は決定 1・決定 3・決定 5 の中（`####`）にある。#578 の追記は Accepted。#798・#907・#915 の追記（決定 1）も Accepted（それぞれ、追記を入れた PR のマージで採択） |
| [0031](./0031-toolchain-declaration-and-preflight.md) | 開発環境の版は 1 か所で宣言し、合わないときは検査の前に止める | Accepted | 追記（#441・#674）も Accepted |
| [0032](./0032-agent-guard-for-production-commands.md) | 本番デプロイのコマンドは、AI ツールのフックで人に聞いてから走らせる | Accepted | 追記は決定 5 の節の下（`####`）にある。決定 5 は #491 の追記で決め直した。#622 と #578（Codex）の追記は Accepted。範囲の拡張は 0037 |
| [0033](./0033-cloud-session-toolchain.md) | クラウドのセッションでは公式の取得先だけで道具を揃え、揃わない検査は CI に任せる | Accepted | |
| [0034](./0034-scheduled-mutation-survey.md) | 自動の変異は CI の合否にせず、定期の調査として流し、生き残りをテストと手書きの変異に起こす | Rejected | 採らなかった案の記録。「却下の理由」の節を先に読む |
| [0035](./0035-spacing-owner-and-stack-components.md) | 縦に並ぶブロックの間は親が持ち、並びの部品を部品層に足す | Accepted | 0022 決定 4 の一部を置換 |
| [0036](./0036-dock-grid-layout.md) | 下端に留める帯は 40rem 未満で 2 列の格子に並べる | Accepted | 0025 決定 5 の帯の部分を置換 |
| [0037](./0037-agent-guard-beyond-production.md) | AI の事故を止める歯止めを、本番デプロイの外へ広げる | Accepted | 追記（#612・#603）は決定 3 の本文の中にある。2026-12-20（#804）の追記は末尾（ask は固定の一覧だけ） |
| [0038](./0038-track-uchiwake.md) | 作業の内訳の記録（うちわけ）を 8 つ目の文脈にし、時刻軸を単調時計で持ち、誰が操作したかを持たない | Accepted | 追記（#476 第 2 段）も Accepted |
| [0039](./0039-dice.md) | ダイスを 9 つ目の文脈にし、出目をサーバーが決め、伏せた出目を受け手ごとの投影で守り、3D は CSP を変えずに描く | Accepted | 2026-12-05 に利用者が採択。3D の PR は依存（three・cannon-es）を足せる。0011・0017・0018 の追記（#725）と 0018 の追記（#725 の 2）も Accepted。3D の依存の追記（2026-12-06・#725）と、転がりの決めと段組みの追記（2026-12-06・#725 の 2）も Accepted（2026-12-06）。見た目を 3 つにし、既定の色を 1 個ずつ変え、盤の合計を 10 個にする追記（2026-12-07・#725 の 3）も Accepted（2026-12-07。決定 5 の「軽量版」「画面の上限」を改める） |
| [0040](./0040-takeaway-box.md) | 持ち帰り箱をルームの持ち物にし、道具の画面が押されたときだけ Markdown の節を預け、玄関が 1 本にまとめる | Accepted | 0011 の追記（#741）と一緒に採択した（2026-12-08） |
| [0041](./0041-vote.md) | 投票を 10 個目の文脈にし、締め切るまで票の中身を受け手ごとの投影で伏せ、匿名の結果に名前を載せない | Accepted | 0011・0017・0018 の追記（#573）と一緒に採択した（2026-12-08）。追記（#423。持ち票の型）は、この追記を入れた PR のマージで採択。追記（#423。お題の一覧とのつなぎ）も同じ |
| [0042](./0042-amida.md) | あみだくじを 11 個目の文脈にし、横線は開く時にサーバーが引き、伏せた行き先は送らないことで守る | Accepted | 2026-12-14 に採択。0011・0017・0018 の追記（#735）も同時に採択 |
| [0043](./0043-mutation-id-from-patch-name.md) | 変異の ID を通しの連番から外し、パッチのファイル名から導く | Proposed |
| [0044](./0044-dice-stage-offscreen-worker.md) | ダイスの 3D の舞台の描画を、同じ配信元の Worker の OffscreenCanvas へ移す | Accepted | 0039 決定 4 の Worker の禁止の部分を改める（CSP は変えない） |
| [0045](./0045-memo.md) | メモを 12 個目の文脈にし、固定の入力欄から 1 件ずつ全員で 1 つの一覧に積み、操作は id で指す | Accepted | 0011・0017・0018 の追記（#956）はこの ADR を指す |

## 追記の索引

ADR ごとの追記・改定・実施状況の節の一覧は [`addenda.md`](./addenda.md) にあります。
**ADR に追記を足したら、`addenda.md` にも 1 行足してください**（一覧の備考に当たるものなら、ここにも）。
見出しのある追記の足し忘れと、この一覧・地図と ADR の実体のずれは、検査 `scripts/audit-adr-index.mjs` が知らせます
（何を見て何を見ないかは [`checks.md`](../guides/checks.md)。一覧の備考と、見出しでない追記は見ません）。
