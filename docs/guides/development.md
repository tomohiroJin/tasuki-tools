# 開発ガイド

## このガイドの位置づけ

**起動とテストの流し方の正本はこのガイドです。テストの書き方と E2E・検査・CI・依存の更新・環境ごとの注意の正本は、下の表の各ファイルです。** 書き分けの規則は
[`docs/adr/0002`](../adr/0002-document-system-three-layers.md)（文書体系の三層構造）を
参照してください。

## どこに何があるか

このガイドは入口です。起動とテストの流し方だけをここに置き、ほかは主題ごとのファイルに分けてあります（#723）。
**必要になった時に、その 1 つだけを読みます。**

| ファイル | 中身 |
|---|---|
| [`development-environments.md`](./development-environments.md) | 手元の Node が古いとき・クラウドのセッション・Codex・9p マウント |
| [`dependency-updates.md`](./dependency-updates.md) | 依存の更新・脆弱性の勧告・待機期間と信頼証跡・Renovate の PR |
| [`dependency-overrides.md`](./dependency-overrides.md) | 推移依存の脆弱性を `overrides` で塞ぐ（測り方・書き方・削除の条件） |
| [`testing.md`](./testing.md) | テストを書くときの注意・ランダムな順のテスト・E2E |
| [`checks.md`](./checks.md) | 検査スクリプトの一覧・変異検査と E2E の段の表・検査を足すとき・検査が赤くなったとき |
| [`ci.md`](./ci.md) | `pnpm check:fast`・`pnpm check:full`・CI のジョブ・CI の結果の読み方 |

ADR・設計文書・振り返りなどの記録は、分ける前の節名（「`development.md` の「検査系」」の形）で指しています。
**旧い節名からは、次の表で行き先を引きます。** この表に無い節（前提・まとめて起動・玄関から通しで使う・個別起動・テスト・関連）は、このファイルにあります。

| 旧い節名 | 行き先 |
|---|---|
| 手元のシステムの Node が古いとき | [`development-environments.md`](./development-environments.md#手元のシステムの-node-が古いとき) |
| クラウドのセッションで道具を揃える | [`development-environments.md`](./development-environments.md#クラウドのセッションで道具を揃える) |
| Codex で作業するとき | [`development-environments.md`](./development-environments.md#codex-で作業するとき) |
| 9p 越しで実行するときは依存の実体を逃がす（任意） | [`development-environments.md`](./development-environments.md#9p-越しで実行するときは依存の実体を逃がす任意) |
| 落とし穴 5 つ | [`development-environments.md`](./development-environments.md#落とし穴-5-つ) |
| 効果 | [`development-environments.md`](./development-environments.md#効果) |
| 9p 上では大文字小文字が区別されない | [`development-environments.md`](./development-environments.md#9p-上では大文字小文字が区別されない) |
| 9p 上でディレクトリを移さない・消さない | [`development-environments.md`](./development-environments.md#9p-上でディレクトリを移さない消さない) |
| 依存の更新 | [`dependency-updates.md`](./dependency-updates.md#依存の更新) |
| 通常の更新 | [`dependency-updates.md`](./dependency-updates.md#通常の更新) |
| 脆弱性の勧告に気づいたとき | [`dependency-updates.md`](./dependency-updates.md#脆弱性の勧告に気づいたとき) |
| 緊急の脆弱性修正を待機期間中に取り込む例外手順 | [`dependency-updates.md`](./dependency-updates.md#緊急の脆弱性修正を待機期間中に取り込む例外手順) |
| 信頼証跡の降格拒否 | [`dependency-updates.md`](./dependency-updates.md#信頼証跡の降格拒否) |
| 違反が出たときの判断手順 | [`dependency-updates.md`](./dependency-updates.md#違反が出たときの判断手順) |
| 偽陽性と判断したときの除外 | [`dependency-updates.md`](./dependency-updates.md#偽陽性と判断したときの除外) |
| Renovate の PR が赤くなったとき | [`dependency-updates.md`](./dependency-updates.md#renovate-の-pr-が赤くなったとき) |
| ローカル確認時の注意 | [`dependency-updates.md`](./dependency-updates.md#ローカル確認時の注意) |
| 短絡は 2 段ある（2026-09-03・#154 で実測して書き足し） | [`dependency-updates.md`](./dependency-updates.md#短絡は-2-段ある2026-09-03154-で実測して書き足し) |
| CI での扱い | [`dependency-updates.md`](./dependency-updates.md#ci-での扱い) |
| Renovate が立てた PR の扱い | [`dependency-updates.md`](./dependency-updates.md#renovate-が立てた-pr-の扱い) |
| 推移依存の脆弱性を overrides で塞ぐ | [`dependency-overrides.md`](./dependency-overrides.md#推移依存の脆弱性を-overrides-で塞ぐ) |
| 使う前に確かめること | [`dependency-overrides.md`](./dependency-overrides.md#使う前に確かめること) |
| 安い確認（1 段目） | [`dependency-overrides.md`](./dependency-overrides.md#安い確認1-段目) |
| 測定（2 段目・`overrides` が要るかの判定） | [`dependency-overrides.md`](./dependency-overrides.md#使う前に確かめること)（「使う前に確かめること」の中） |
| 既存の lockfile を動かす（`overrides` が要らないと分かった場合も要る手順） | [`dependency-overrides.md`](./dependency-overrides.md#使う前に確かめること)（「使う前に確かめること」の中） |
| 書き方 | [`dependency-overrides.md`](./dependency-overrides.md#書き方) |
| 削除の条件 | [`dependency-overrides.md`](./dependency-overrides.md#削除の条件) |
| テストを書くときの注意 | [`testing.md`](./testing.md#テストを書くときの注意) |
| ランダムな順のテスト（#524） | [`testing.md`](./testing.md#ランダムな順のテスト524) |
| E2E | [`testing.md`](./testing.md#e2e) |
| E2E の不安定さを測る（手動起動） | [`testing.md`](./testing.md#e2e-の不安定さを測る手動起動) |
| 検査系 | [`checks.md`](./checks.md#検査系) |
| 検査スクリプトを新しく足すとき | [`checks.md`](./checks.md#検査スクリプトを新しく足すとき) |
| 新しいパッケージを足すと検査が赤くなる | [`checks.md`](./checks.md#新しいパッケージを足すと検査が赤くなる) |
| ディレクトリを移設・改名すると検査が赤くなる | [`checks.md`](./checks.md#ディレクトリを移設改名すると検査が赤くなる) |
| CI | [`ci.md`](./ci.md#ci) |
| 手元でまとめて流す（#488） | [`ci.md`](./ci.md#手元でまとめて流す488) |
| 必須チェックが永久待ちにならない理由 | [`ci.md`](./ci.md#必須チェックが永久待ちにならない理由) |
| CI の結果を読むとき | [`ci.md`](./ci.md#ci-の結果を読むとき) |
| （節名なし）変異検査と E2E の段の表・段ごとの使い分け | [`checks.md`](./checks.md#検査系) |
| （節名なし）高負荷でテストが「未実行」になる項 | [`ci.md`](./ci.md#手元でまとめて流す488) |

## 前提

道具の版はリポジトリの中の 1 か所にだけ書いてあります（決定は
[`docs/adr/0031`](../adr/0031-toolchain-declaration-and-preflight.md)）。**ここには版を書きません**（上げるたびに腐るため）。

| 道具 | 版の正本 | 比べ方 |
|---|---|---|
| Node.js | `toolchain.json` の `node` | その版以上・同じ major（pnpm 11 系が `node:sqlite` を使うため、20 では起動しません） |
| pnpm | `package.json` の `packageManager` | 完全一致（`corepack enable` すればその版が使われる） |
| Bun（同期サーバーの起動とテスト） | `toolchain.json` の `bun` | 完全一致（本番と同じ版） |
| Chromium（E2E） | `e2e/package.json` の `@playwright/test` | その版が要求する revision が入っていること |
| WebKit（`pnpm e2e:webkit`） | `e2e/package.json` の `@playwright/test` | その版が要求する revision が入っていること（OS の依存は見ない。`docs/adr/0031` の追記（#674）） |
| ffmpeg（E2E の動画の記録） | `e2e/package.json` の `@playwright/test` | その版が要求する revision が入っていること（`playwright install chromium`・`webkit` が一緒に入れる。`docs/adr/0033` 決定 3） |
| Caddy（E2E） | `toolchain.json` の `caddy` | 完全一致（ハーネスが取得してキャッシュする） |

**`pnpm test`・`pnpm e2e`・`pnpm e2e:webkit`・変異検査は、始める前に版を比べ、合わなければ始めません。**
どの道具がどの版で、どう揃えるかを出して止まります。先に確かめるだけなら次を叩きます。

```bash
node scripts/check-toolchain.mjs test   # test・mutation は Node・pnpm・Bun、e2e は Chromium・ffmpeg・Caddy、e2e-webkit は WebKit・ffmpeg・Caddy も見る
```

```bash
corepack enable
pnpm install
```

## まとめて起動

```bash
pnpm dev     # turbo が全アプリの dev を並列起動する
```

起動したら **<http://localhost:5175/>（玄関 LP）を開いてください。**
ここが本番と同じ入口で、札をクリックすれば各ツールへ移動できます。

### 玄関から通しで使う

**<http://localhost:5175/> を入口にすると、本番と同じ形で各系統を行き来できます。**
LP の dev サーバーが本番の Caddy と同じ役割を担い、`/timer/` と `/poker/`、`/topic/`、`/roulette/`、`/agenda/`、`/checkin/`、`/track/`、`/vote/`、`/dice/`、`/amida/`、`/memo/` を
それぞれの dev サーバーへ転送します（WebSocket も通します）。

| 入口 | 到達先 |
|---|---|
| <http://localhost:5175/> | 玄関 LP |
| <http://localhost:5175/timer/> | timer（札をクリックしても移動する） |
| <http://localhost:5175/poker/> | poker（同上） |
| <http://localhost:5175/topic/> | お題ツール（札をクリックしても移動する） |
| <http://localhost:5175/roulette/> | 進行役ルーレット（同上） |
| <http://localhost:5175/agenda/> | 進行タイマー（同上） |
| <http://localhost:5175/checkin/> | チェックイン・チェックアウト（同上） |
| <http://localhost:5175/track/> | うちわけ（同上） |
| <http://localhost:5175/vote/> | 投票（同上） |
| <http://localhost:5175/dice/> | ダイス（玄関の札には載せない。直接開く入口） |
| <http://localhost:5175/amida/> | あみだくじ（札をクリックしても移動する） |
| <http://localhost:5175/memo/> | メモ（札をクリックしても移動する） |
| `/ws` | 同期サーバー（唯一の WS 入口。ツールはクエリ `?tool=` が宣言する。#95 S5c） |

> ⚠ **各ツールの dev サーバー（:5173 / :5174 / :5176 / :5177 / :5178 / :5179 / :5180 / :5181 / :5182 / :5183 / :5184）を直接開かないでください。**
> **#95 S5c より前は「直接開いても動く」と書いていましたが、いまは動きません。**
> 旧入口（timer の `Setup` / `Join`、poker の `TopPage`）を撤去したので、ルームコードを
> 伴わずに開いたツールは玄関（`/`）へ送り返します。ところが :5173 / :5174 / :5176 / :5177 / :5178 / :5179 / :5180 / :5181 / :5182 / :5183 / :5184 では `/` が
> **そのツール自身**で、Vite が base（`/timer/` · `/poker/` · `/topic/` · `/roulette/` · `/agenda/` · `/checkin/` · `/track/` · `/dice/` · `/vote/` · `/amida/` · `/memo/`）へ 302 で戻すため、
> 送り返しと base リダイレクトが噛み合って**ページの再読み込みが止まりません**
> （実測: 8 秒で 65 回／157 回）。:5175 では `/` が玄関なので 1 回で止まります。
>
> 片方のツールだけを触るときも **<http://localhost:5175/> から入ってください。**
> 玄関でルームを作れば、そこから各ツールへ移動できます。

本番の Caddy 設定そのものを検証したいときは、リバースプロキシを立てて
`deploy/*/caddy/*.conf` の断片をそのまま使えます。手順は
[`deploy/caddy/README.md`](../../deploy/caddy/README.md)、実例は
[`docs/superpowers/specs/2026-08-05-s4-url-relocation-design.md`](../superpowers/specs/2026-08-05-s4-url-relocation-design.md)
にあります。

## 個別起動

Tasuki は **画面ごとの web プロセス**（玄関とツールごとに 1 本）と**同期サーバー 1 本**で構成されます。
同期サーバーが 1 本なのは #95 S2 で timer と poker を統合したためで、後から足したツールも同じ 1 本を使います。
用途に応じて必要なものだけ起動してください。

| プロセス | コマンド | 開く URL |
|---|---|---|
| 玄関 LP | `pnpm --filter @tasuki/landing dev` | <http://localhost:5175/> |
| timer の画面 | `pnpm --filter @tasuki/timer-web dev` | <http://localhost:5173/timer/> |
| poker の画面 | `pnpm --filter @tasuki/poker-web dev` | <http://localhost:5174/poker/> |
| お題ツールの画面 | `pnpm --filter @tasuki/topic-web dev` | <http://localhost:5176/topic/> |
| 進行役ルーレットの画面 | `pnpm --filter @tasuki/roulette-web dev` | <http://localhost:5177/roulette/> |
| 進行タイマーの画面 | `pnpm --filter @tasuki/agenda-web dev` | <http://localhost:5178/agenda/> |
| チェックイン・チェックアウトの画面 | `pnpm --filter @tasuki/checkin-web dev` | <http://localhost:5179/checkin/> |
| うちわけの画面 | `pnpm --filter @tasuki/track-web dev` | <http://localhost:5180/track/> |
| ダイスの画面 | `pnpm --filter @tasuki/dice-web dev` | <http://localhost:5181/dice/> |
| 投票の画面 | `pnpm --filter @tasuki/vote-web dev` | <http://localhost:5182/vote/> |
| あみだくじの画面 | `pnpm --filter @tasuki/amida-web dev` | <http://localhost:5183/amida/> |
| メモの画面 | `pnpm --filter @tasuki/memo-web dev` | <http://localhost:5184/memo/> |
| 同期サーバー（すべての画面で共用） | `pnpm --filter @tasuki/sync dev` | （:8787・画面から使う） |

各アプリは本番と同じ `base` で配信されます。ブラウザで `http://localhost:5173/` のように
base を省いて開いた場合は、Vite が **302 で `/timer/` へリダイレクト**するので表示できます。
ただし `curl` など**リダイレクトを追わないクライアントでは 302 のまま**なので、
動作確認では末尾のパスまで指定してください。

同期サーバーを起動していないと、画面は開けても**ルームの作成・参加ができません**。
**同期サーバーは 1 本ですべてを受けます**（#95 S2 で timer と poker を統合、#91 でお題を追加）。
入口は `/ws` の 1 本だけで、接続 URL のクエリ（`?tool=timer` / `?tool=poker` / `?tool=topic` / `?tool=roulette` / `?tool=agenda` / `?tool=checkin` / `?tool=track` / `?tool=dice` / `?tool=vote` / `?tool=amida` / `?tool=memo`）
で振り分けます（#95 S5c）。1 つのツールだけ使うときも起動するのはこの 1 本です。

> ポートが埋まっていると Vite は次の空きポートへ逃げます。起動時のログに出る URL が正です。
>
> `pnpm dev` は `--continue` 付きで動くので、**1 つ失敗しても残りは起動します**。
> ただし同期サーバーが `EADDRINUSE` で落ちていても画面は開けてしまい、
> **ルームを作ろうとして初めて気づく**ことになります。起動ログにエラーが出ていないか
> 確認してください。古い開発サーバーが残っている場合は先に片付けます。
>
> ```bash
> ss -tlnp | grep -E ':(8787|517[3-9]|518[0-4])\b'   # 誰が掴んでいるか（手元の E2E は空きのポートを選ぶので見ない）
> ```

## テスト

単一の pnpm workspace + turbo。ルートで全ツールをまとめて検証できます。

```bash
pnpm test        # 全パッケージのテスト
pnpm typecheck
pnpm lint
pnpm build

# 4 つまとめて回す
pnpm turbo test typecheck lint build

# 単一アプリだけを対象にする
pnpm turbo run build --filter=@tasuki/timer-web
```

**対象パッケージはここに並べません。** `pnpm test` の実体は `turbo run test` で、
turbo は `pnpm-workspace.yaml` の `packages` からパッケージを導出し、
`test` スクリプトを持つものをすべて走らせます。
**パッケージを足せば宣言なしで対象に入るため、この節に追記は要りません。**

**テストの件数も書きません。数えるなら実行してください。**

```bash
pnpm turbo test --dry=text   # 実行せずに対象と走るタスクを一覧する
pnpm turbo test             # test はキャッシュを使わないので毎回すべて走る
```

**`test`・`test:unit` は turbo のキャッシュを使いません**（`turbo.json` の `cache: false`。理由は `docs/adr/0017` の追記（2026-12-13・PR #778））。
単体は外のファイル（ほかのアプリの CSS・`deploy/` など）を読むことがあり、キャッシュの鍵に入れ損ねると
手元でだけ古い緑が再生されたためです。`pnpm test` は毎回すべてを流します。
キャッシュから出力を再生する（`>>> FULL TURBO`）のは build などほかの段で、それらの件数を数えるときは `--force` を付けてください。

**turbo が最後に出す `Tasks: N successful` の N はパッケージ数ではありません。**
`test` は `dependsOn: ["^build"]` を持つため（`turbo.json`）、依存パッケージの
`build` タスクが同じ数に混ざります。パッケージ数を見たいときは `--dry=text` の
`Running test in N packages` の行を読んでください。

所要時間は実行環境で桁が変わります。実測値は[効果](./development-environments.md#効果)を参照してください。

## 関連

- 書き分けの規則: [`docs/adr/0002`](../adr/0002-document-system-three-layers.md)（文書体系の三層構造）
- E2E の詳細（シナリオ・タグ・復旧手順）: [`e2e/README.md`](../../e2e/README.md)
- 本番 Caddy 設定の検証手順: [`deploy/caddy/README.md`](../../deploy/caddy/README.md)
