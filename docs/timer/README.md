# TDD Mob Pro Timer

モブプログラミングを TDD で実践するチームのための、**交代タイマー兼お題出題ツール**。

2〜10 人のチームが、設定した間隔で「ドライバー（キーボードを打つ人）」を自動的に回し、
全員が同一のカウントダウンと同一のセッション状態をほぼ即時に共有します。お題（プログラミング課題）は
サーバー常駐の AI 生成（合言葉で解錠・運営者の Console の API キーで認証し、プランの API クレジットから引かれる）または定型バンクから出題され、
AI 生成に失敗しても定型お題へ自動縮退します。完成時には所要時間・交代回数などの記録が残ります。

## 特徴

- **共有タイマー**: 全参加者が同一の残り時間・現/次ドライバーを見て交代できる（サーバー権威の時計）
- **自動・手動交代**: 交代間隔（3/5/7/10/15 分）で自動交代、手動スキップも可能
- **ランダム交代**: ロビーの詳細設定で「交代先をランダムに決める」を選ぶと、交代のたびに、まだドライバーをしていない人から
  次のドライバーをランダムに決めます（1 周で全員に 1 回ずつ。同じ人は続きません）。次の人は画面の「次: 〈名前〉」に出て、
  全員の画面で同じです。選ばなければ輪の順に回ります（#660）
- **全員が同格**: ルームに居る人は誰でもすべての操作を実行できます。役割も主催者もありません
  （#95 S3 で廃止）。ローテーション（交代の輪）への出入りは「ドライバーに加わる」「列から外れる」で
  各自が行い、輪に居たまま自分の順番だけ飛ばしたいときは「見送り（一時離脱／復帰）」を使います
- **耐障害性**: 回線切断後の自動復帰、ドライバー不在時の繰り上げ（既定 30 秒）
- **お題出題**: サーバー常駐の AI 生成（合言葉で解錠）または定型バンク。AI 生成失敗時は定型へ自動縮退
- **記録**: 完成記録を各端末のローカル（IndexedDB）に保存
- **ミニ表示**: 対応ブラウザ（Document Picture-in-Picture）では、残り時間・いまのドライバー・次の人・状態だけを小さな窓に出し、
  エディタの上に浮かべておけます。窓から押せるのは一時停止・再開とスキップ（セッション画面の［スキップ］と同じ。時計が止まっている間は押せません）だけです（スキップを足す ADR 0013 の追記は Proposed で、採択は人が行います）。非対応のブラウザでは出す所が出ません（#736）
- **映す画面**: `?view=display` で、会議室の画面などに映す読むだけの画面を開けます。押せる部品は無く、音も鳴らしません。
  玄関で名乗った端末から開きます（#736）
- **アクセシビリティ**: キーボード操作・ARIA 通知・ダークモード・モーション軽減対応

## 完成記録をコピーする

完了画面または「記録を見る」の各記録で「Markdown をコピー」を押すと、議事録や Slack に貼り付けられる箇条書きが端末のクリップボードに入ります。
お題、所要時間、交代回数、周回数、参加者の表示名と担当回数が含まれます。旧記録にない周回数や担当回数は「未記録」と表示します。
コピー操作は端末内で完結し、貼り付け先は利用者が選びます。
ブラウザーがコピーを許可しない場合は、表示された入力欄で Markdown を選択して手動でコピーできます。

## 端末の記録を見る・消す

玄関の「記録を見る」を押すと、記録を持つ道具（timer・roulette・agenda・checkin・うちわけ）の道が並びます（玄関は記録を読まず、件数も出しません。#671）。
timer の道は履歴の画面（`?view=history`）で、各記録に所要時間・交代回数・周回数・メンバーの名前とドライバー別の回数を出します。
周回数と回数は旧い記録に無いので、無いものは出しません（メンバーの名前は `members` の並びで出します）。
記録は 1 件ずつ消せるほか、「すべて消す」（確かめてから）でこの端末の記録をまとめて消せます。端末の外には何も送りません。

## アーキテクチャ概要

timer は Tasuki monorepo の**次のパッケージ**で構成されます（下の表が正本。リポジトリ全体の数はここに書かない —— 足すたびに腐る）。
詳細は [docs/ARCHITECTURE.md](./ARCHITECTURE.md) を参照してください。

| パッケージ | 役割 |
|---|---|
| `packages/timer-core`（`@tasuki/timer-core`） | 純粋ドメイン（`decide`/`evolve`・時刻導出・お題・記録・スキーマ・エラー文言）。front/server で共有 |
| `apps/tasuki-sync`（`@tasuki/sync`） | 軽量同期サーバー（WebSocket・full snapshot 配信・サーバー権威タイマー・揮発状態）。**#95 S2 で poker と 1 プロセスに統合**し、`apps/timer-sync` から改名した |
| `apps/timer-web`（`@tasuki/timer-web`） | フロントエンド（React + Vite・`base=/timer/`）。WS クライアント・記録・UI |
| `packages/room-core`（`@tasuki/room-core`） | メンバーシップ文脈（表示名の規約）。timer 専用ではなく poker とも共有する（#95・`docs/adr/0017`） |

設計判断の経緯は [docs/adr/](./adr/) の ADR を参照してください。

## 前提条件

- **Node.js 26.13.1 以上（26 系）**（pnpm 11.5.0 が `node:sqlite` を使うため、20 では起動しません）
- pnpm 11.5.0（`packageManager` 宣言に従う。`corepack enable` でよい）
- **Bun** — 同期サーバーの起動（`bun run --watch`）とテストに必要

> 起動手順の正本は [開発手順ガイド](../guides/development.md) です。
> **画面は <http://localhost:5175/>（玄関）から開いてください。** timer だけを触るときも同じです。
> ⚠ `http://localhost:5173/timer/` を直接開くと、**再読み込みが止まらなくなります**
> （#95 S5c で旧入口を撤去し、ルームコードの無いツールは `/` へ送り返すようになったため。
> :5173 では `/` が timer 自身で、Vite の base リダイレクトと噛み合って回り続けます）。

## インストール

```bash
corepack enable
pnpm install    # リポジトリのルートで実行する
```

## 開発

```bash
# 全ワークスペースを並列起動（Turborepo）
pnpm dev

# 個別起動
pnpm --filter @tasuki/timer-web dev     # フロント（Vite :5173。**画面は :5175 の玄関から開く**）
pnpm --filter @tasuki/sync dev          # 同期サーバー（Bun, 既定 8787。poker と共用）
```

Vite の開発サーバーは `/ws` を同期サーバー（`ws://127.0.0.1:8787`）へそのままプロキシします
（`apps/timer-web/vite.config.ts`。rewrite はしない）。ブラウザは常に同一オリジンの `/ws` に
接続し、ツール（timer）はクエリ（`?tool=timer`）で宣言します（#95 S5c。入口はハブ・poker と
共通の `/ws` 1 本）。

### AI お題生成をローカルで試す

AI お題生成は、サーバー env に **API キー**（`ANTHROPIC_API_KEY`）と**解錠の合言葉**の両方を設定したときだけ有効になります。
どちらかが欠けると AI 機能は丸ごと無効で、お題は定型バンクのみになります（解錠も常に失敗＝機能の存在を秘匿）。
設計の詳細は [../docs/superpowers/specs/2026-06-12-ai-problem-generation-design.md](../superpowers/specs/2026-06-12-ai-problem-generation-design.md)、
本番デプロイ手順は [deploy/timer/NOTES.md](../../deploy/timer/NOTES.md) と [deploy/README.md](../../deploy/README.md)を参照してください。

#### 1. API キーを用意する

AI 生成は `claude -p` 子プロセス（スタンドアロンの claude バイナリ）で行い、運営者（あなた）の
API キーで認証します。Anthropic Console（https://platform.claude.com）で、プランに連携した組織の
API キーを発行してください（#459。自動チャージは無効にしておく）。

> ⚠ このキーは呼んだ分だけ Console のクレジットを実際に消費します。クレジットを使い切ると生成は失敗し、
> お題は定型バンクへ縮退します。第三者から読める場所には置かず、ローカルでは次の手順で
> `apps/tasuki-sync/.env`（gitignore 済み）にのみ書きます。

#### 2. `.env` に設定して起動する

sync は Bun 起動で **cwd（`apps/tasuki-sync`）の `.env` を自動で読み込みます**（dotenv 等は不要）。
テンプレートをコピーして値を埋めてください。`.env` は `.gitignore` 済みなので誤コミットの心配はありません。

```bash
cp apps/tasuki-sync/.env.example apps/tasuki-sync/.env
# apps/tasuki-sync/.env を編集（最低限 ANTHROPIC_API_KEY と AI_UNLOCK_KEY。
# 速くて安く試すなら AI_PROBLEM_MODEL=haiku も設定。未設定なら既定 sonnet）
```

ルートから `pnpm dev` を起動すると、turbo が各ワークスペースを適切な作業ディレクトリで回し、
sync は `apps/tasuki-sync` を cwd とするため、この `apps/tasuki-sync/.env` が読まれます。

```bash
pnpm dev
```

起動ログの `ai` の行に `enabled=true` が出れば設定成功です（API キーか合言葉が未設定なら `enabled=false`）。
モデルは未指定なら `sonnet`。検証では速くて安い `haiku` が便利です。

> コマンドラインに env を直接書いて渡すこともできます（`ANTHROPIC_API_KEY=... pnpm dev`）。
> その場合 `turbo.json` の `dev.passThroughEnv` 経由で透過します（新しい env を足すときは
> `passThroughEnv` も更新）。ただし `.env` 方式のほうがシェル履歴に API キーが残らず安全です。

AI 関連の環境変数:

| 変数 | 既定 | 説明 |
|---|---|---|
| `ANTHROPIC_API_KEY` | （空） | Anthropic Console で発行する API キー（#459。旧 `CLAUDE_CODE_OAUTH_TOKEN` はもう読まない）。子プロセスの env にのみ渡る（argv・ログ・snapshot 非混入） |
| `AI_UNLOCK_KEY` | （空） | 解錠の合言葉。これを知る在室者なら誰でも AI 生成を有効化できる（#95 S3 以前は host のみ） |
| `AI_PROBLEM_MODEL` | `sonnet` | `claude -p --model` に渡すモデル名 |
| `AI_GENERATION_TIMEOUT_MS` | `60000` | 生成のタイムアウト（ms）。超過で定型へ縮退 |
| `AI_DAILY_LIMIT` | `100` | 日次生成回数の上限（グローバル）。`0` でその日の生成を全面停止 |

#### 3. ブラウザで解錠して試す

1. ルームを作成 → ロビーの「お題・設定」タブを開く
2. セッション設定カードの末尾にある控えめなリンク **「AI でお題を生成する（合言葉が必要）」** をクリック
   （合言葉を知らない人には目立たない隠し導線です。在室者全員に表示されます）
3. `AI_UNLOCK_KEY` に設定した合言葉を入力して「解錠」→「AI 生成: 有効」表示になる
4. お題パネルの **「別のお題にする」** を押すと AI が新しいお題を生成（haiku で 15〜40 秒・お題に「AI」バッジ）
5. 「定型に戻す」でいつでも定型バンクへ切替

合言葉が一致しなければ「合言葉が違います。」と表示され、生成は走りません。生成に失敗（タイムアウト・
検証失敗・API キーの失効・クレジット切れなど）しても必ず定型お題へ縮退するため、お題が出ない状態にはなりません。

> 実機確認の前に必ず旧プロセスを掃除してから単一起動してください（WSL では vite の HMR 取りこぼし・
> ゾンビプロセスが古いコードを配信する罠があります）:
> `for p in $(lsof -ti tcp:5173 tcp:8787); do kill -9 $p; done`

### 同期サーバーを Node で起動する場合

`apps/tasuki-sync` は既定で Bun 起動ですが、Bun が無い環境では bundler 経由で Node 実行できます。
本番は Caddy（[deploy/timer/caddy/](../../deploy/timer/caddy/)）を前段に置く構成を想定しています。

環境変数:

| 変数 | 既定 | 説明 |
|---|---|---|
| `PORT` | `8787` | 待受ポート |
| `ALLOWED_ORIGINS` | （空） | カンマ区切りの許可 Origin。開発時は空で全許可。**`NODE_ENV=production` かつ空だと起動を拒否する**（fail-closed） |

## テスト

```bash
pnpm test:unit          # 全ワークスペースのユニットテスト
pnpm --filter @tasuki/timer-core test:unit   # core のみ
pnpm typecheck          # 型チェック
pnpm build              # ビルド
```

ドメインは Vitest + fast-check（プロパティテスト）で不変条件を検証します。
振る舞いテスト（Example Map / 受け入れ基準 / Gherkin）は
[docs/plans/tdd-mob-pro-timer/](../plans/tdd-mob-pro-timer/) にあります。

## ディレクトリ構成

timer が触るパッケージの配置です（リポジトリのルートから見た配置）。

```
Tasuki/
├─ packages/timer-core/  # @tasuki/timer-core — 純粋ドメイン
│  └─ src/{aggregate,decide,evolve,events,errors,schemas,problem,problem-bank,
│           records,participants,permissions,error-messages}.ts
├─ packages/room-core/   # @tasuki/room-core — メンバーシップ文脈（表示名の規約。#95 S1）
│  └─ src/{display-name,index}.ts
├─ apps/tasuki-sync/     # @tasuki/sync — 同期サーバー（poker と共用）
│  └─ src/{domain なし→core 再利用, application/, ports/, adapters/, server.ts}
├─ apps/timer-web/       # @tasuki/timer-web — フロントエンド
│  └─ src/{ui/, sync/, ai/, records/, prefs/, platform/}
├─ scripts/              # audit-structure.mjs（成功基準の走査）/ mutation-check.mjs（変異検査）
├─ deploy/               # 本番資材（共通の deploy.sh / setup.sh。アプリ別は deploy/timer/）
└─ docs/timer/           # ARCHITECTURE.md / adr/
```

## ライセンス

[MIT](../../LICENSE)（書体・読み上げの音声など第三者のものを除く。ルートの [README](../../README.md#ライセンス)）。
