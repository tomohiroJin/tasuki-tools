#!/usr/bin/env node
/**
 * 依存の向きを見る検査（憲法 原則 VI・`docs/adr/0017` 決定 4）。
 *
 * ## なぜ要るか
 *
 * 原則 VI「依存は内向き」は MUST でありながら、2026-09-06 の実測時点で
 * `scripts/*.mjs` の非テスト 14 本に**パッケージ間の依存方向を見る検査は 1 つも無かった**。
 * 近い形のものは 2 つあるが、どちらも別のものを見ている。
 *   - `audit-web-sync-boundary.mjs`: 1 つの web アプリ**内**のファイル単位 import 許可リスト
 *   - `audit-assembly-wiring.mjs`: 組み立ての集約（エントリが create-sync-server を経由するか）
 *
 * ## 何を見るか
 *
 *   1. **宣言と実体の全単射照合**（`docs/adr/0014` 決定 1）: {@link ALLOWED} のキーと、
 *      pnpm が答える実在パッケージが一致する
 *   2. **`package.json` の依存宣言**（`dependencies`・`devDependencies`・`peerDependencies`・
 *      `optionalDependencies`）に、表に無い `@tasuki/*` が無い。{@link TEST_ONLY} は
 *      `devDependencies` 以外の欄に書くと、表にあっても違反（#599）
 *   3. **追跡下の `.ts` / `.tsx` の import 文**に、表に無い `@tasuki/*` が無い
 *   4. **同じ import 文に、パッケージの外へ出る相対パスが無い**
 *
 * 5. **層の向きと入口外の参照**（#592）: web アプリの層（画面・同期フック・端末 I/O・純粋判断）と
 *    同期サーバーの層（ポート・アプリケーション・アダプタ）が、`docs/adr/0015` の追記の許可表より内側を読まない。
 *    判定は `lib/layer-direction.mjs`（無状態の許可リスト）が持つ
 *
 * 2 と 3 の**両方**を見る。片方だけだと、宣言せずに import する経路（あるいは
 * 宣言だけして使わない経路）が抜ける。
 *
 * 4 が要るのは、**規範を迂回する側だけが通る形**になっていたからである。
 * `@tasuki/room-core` と書けば赤くなるのに、`../../room-core/src/display-name.js` と
 * 書くと緑のままだった（2026-09-07 のレビューで指摘され、実測で再現した）。
 * `moduleResolution: "Bundler"` と各パッケージの `include: ["src", "tests"]` の下では
 * tsc も vite も bun もこの import を解決するので、実在しうる経路である。
 * **パッケージ間は必ずパッケージ名で参照する**（そうでなければ 2 と 3 が意味を失う）。
 *
 * **走査は `src` に限らない。** テストコードからの取り込みも依存であり、
 * `src` だけを見ると `test/` 経由の逆流が素通りする（2026-09-07 の実測では
 * `packages/timer-core/test` `apps/tasuki-sync/test` `apps/timer-web/test` の 3 つが
 * 実際に `@tasuki/*` を取り込んでいた）。テストディレクトリ名は `test` と `tests` で
 * 割れているので、名前を導出せず**パッケージ配下を再帰で見る**。
 *
 * **拡張子は {@link SCANNED_EXTENSIONS} で宣言する。** ディレクトリは絞らないが、
 * 拡張子は絞る（`packages/ui` は woff2 を 7 本 = 約 722KB 同梱しており、全ファイルを
 * 読むのは無駄である）。**当初 `.ts` / `.tsx` だけを見ていて `.mjs` が素通りした** ——
 * `apps/tasuki-sync/scripts/quality-experiment.mjs` は実在し `@tasuki/timer-core` を
 * 取り込んでいるのに走査外で、そこへ禁止依存を 2 本足しても `exit 0` だった
 * （2026-09-07 のレビューで指摘され、実測で再現した）。**拡張子を変えるだけで
 * 決定 4 を迂回できる状態だった** → 実行可能なモジュールの拡張子をすべて宣言する。
 *
 * ## 走査量は合計だけでなく内訳も見る（#253・ADR-0014 決定 8）
 *
 * **0 件ガードを走査量の合計にしか掛けないと、パッケージ単位の空振りが素通りする。**
 * 1 つのパッケージだけが走査対象ファイルを失っても、他パッケージ分で合計が非ゼロの
 * まま緑になる。2026-09-07 の実測では、`apps/timer-web` の 196 ファイル（全体の 38%）を
 * 走査から落としても `exit 0` で、**その状態で timer-web に表に無い依存を足しても
 * 報告しなかった**。走査量の行に「316 ファイル」と出るが、比較する基準が無いので
 * 人も気づけない。
 *
 * `audit-log-hygiene.mjs` は同じ型の穴を `findMissingPaths`（導出先ディレクトリの
 * 実在確認）で塞いでいるが、あちらは `${pkg}/src` というディレクトリを導出する構造で
 * あるのに対し、こちらは git の pathspec でファイルを直接列挙し**中間のディレクトリを
 * 導出しない**ため、同じ関数は当てはまらない。そこで**パッケージごとの件数を
 * 走査量の内訳として扱い**、0 件のものを {@link EXCLUDED_PACKAGES} に載っていない限り
 * 名指しして落とす（ADR-0014 決定 8 の「内訳のどれか 1 つでも 0 件なら落とす」）。
 *
 * ## 賢くしない
 *
 * 無状態の許可リストにする。「テストなら許す」「型 import なら許す」といった例外を
 * 足さない。例外を足すほど穴が増える。**新しいパッケージを足したら、表を更新するまで
 * 赤になる。それが望む挙動である**（依存方向は決定であり、黙って通してよいものではない）。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "./lib/direct-run.mjs";
import {
  diffTargets,
  findEmptyScanDimensions,
  formatTargetDiff,
  hasTargetDrift,
  listTrackedFiles,
  listWorkspacePackages,
} from "./lib/scan-targets.mjs";
import { WEB_HOOK_FILES, WEB_IO_FILES, exportKeys, findLayerViolations, findStaleIoFiles } from "./lib/layer-direction.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/**
 * 各パッケージが依存してよい `@tasuki/*` の許可リスト。
 *
 * **これは「S1 完了時点の実体」であり、設計の最終形ではない。** 設計正本 D17 の表は
 * 最終形（`sync-client` や LP の同期依存を含む）を書いている。表は段ごとに更新する。
 *
 * **期限つきの一時依存には期限を書く**（`docs/adr/0017` 決定 4）。期限の段が終わったら
 * 行を消す。消し忘れても検査は緑のままなので、その段の DoD で確認する。
 */
export const ALLOWED = {
  "packages/room-core": [],
  // お題の文脈（#91）。**@tasuki/* に依存しない** —— ツールのドメインと同格の文脈であり、
  // 文脈をつなぐのはアプリ層である（docs/adr/0017）。
  "packages/topic-core": [],
  // ルーレットの文脈（#94）。製品コードは **@tasuki/* に依存しない**（room-core にも依存しない・spec R3。試験だけが @tasuki/test-css を読む・決まり 5）。
  // 参加者 ID は不透明な文字列で、名簿の断片はアプリ層が引数で渡す（docs/adr/0017 決定 1・2）。
  "packages/roulette-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // 進行タイマーの文脈（#429）。製品コードは **@tasuki/* に依存しない**（他の文脈にも依存しない。試験だけが @tasuki/test-css を読む・docs/adr/0017 の追記（#599）決まり 5）。
  "packages/agenda-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // 会の始まりと終わりの札の文脈（#406）。製品コードは **@tasuki/* に依存しない**（他の文脈にも依存しない。試験だけが @tasuki/test-css を読む・決まり 5）。
  "packages/checkin-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // うちわけの文脈（#476）。製品コードは **@tasuki/* に依存しない**（他の文脈にも依存しない。試験だけが @tasuki/test-css を読む・決まり 5）。
  "packages/track-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // ダイスの文脈（#725）。製品コードは **@tasuki/* に依存しない**（他の文脈にも依存しない。試験だけが @tasuki/test-css を読む・決まり 5）。
  "packages/dice-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // 投票の文脈（#573）。製品コードは **@tasuki/* に依存しない**（room-core を含む他の文脈にも依存しない。試験だけが @tasuki/test-css を読む・決まり 5）。
  "packages/vote-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // あみだくじの文脈（#735）。製品コードは **@tasuki/* に依存しない**（他の文脈にも依存しない。試験だけが @tasuki/test-css を読む・決まり 5）。
  "packages/amida-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  "packages/memo-core": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  // 同期クライアントの接続部分（#95 S5a・D18）。**@tasuki/* に依存しない** ——
  // ツールの語彙を持たないことが、4 つの web アプリから使える条件である。
  "packages/sync-client": [],
  "packages/timer-core": [], // #95 S4b で room-core への一時依存を外した（ADR-0017 決定 4 の期限）
  "packages/poker-core": ["@tasuki/protocol"], // 既存。境界のパースを protocol に一本化
  "packages/protocol": [],
  "packages/rate-limit": [],
  // 試験専用の私的なパッケージ（試験の共有支援。CSS を字で読む解析器・書体の判定・偽の WebSocket・画面の CSS の契約の補助。#554・#594・#599）。@tasuki/* に依存しない。読めるのは {@link TEST_ONLY} の側だけ（試験から、devDependencies で）。
  "packages/test-css": [],
  "packages/ui": ["@tasuki/test-css"], // devDependency（tests/ だけが読む）
  "packages/invite-ui": ["@tasuki/test-css"], // ADR-0020: ブラウザ操作のみ。ドメイン・同期への依存なし。@tasuki/test-css は devDependency（tests/ だけが読む）
  // #369: web の同期フックが共有する React の部品（`./sync`）。同期クライアントの上に載り、ドメインには依存しない。
  // #371: 読む面の部品（`./reader`）。Markdown の描画は `@tasuki/markdown` の解析の上に載る（docs/adr/0021 の追記）。
  "packages/web-kit": ["@tasuki/markdown", "@tasuki/sync-client", "@tasuki/test-css"], // @tasuki/test-css は devDependency（tests/ だけが読む）
  // #91 PR 3: Markdown サブセットの解析（純粋な関数）。描画は @tasuki/web-kit/reader（#371）。依存 0。
  "packages/markdown": [],
  // dev サーバー専用の Vite プラグインと玄関のポートの正本（#95 S5c 追補・#249）。
  // **@tasuki/* に依存しない** —— ツールの語彙を持たず、4 つの vite.config.ts から
  // 同じものを参照できることが存在理由である。ルート直下に置いていた頃は、どの
  // パッケージの tsconfig の射程にも入らず typecheck が落ち、パッケージ外を相対パスで
  // 取り込むためこの検査（決定 4）も落ちていた。
  "packages/dev-hub-redirect": [],
  // #95 S5a で LP は同期クライアントになった（ADR-0019）。**@tasuki/timer-core を知らない** ——
  // ハブが扱うのは名簿だけで、タイマーの状態も票も通らない（ADR-0017 の文脈分割）。
  // #91 PR 2: 玄関は `topic` フレームを topic-core のスキーマで検め、タイトルだけを出す（spec §5.5）。
  // #369: 混雑のやり直しは `@tasuki/web-kit/sync` の `useJoinRetry`。
  "apps/landing": [
    "@tasuki/invite-ui",
    "@tasuki/dev-hub-redirect",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // #91 PR 3: `topic` フレームを topic-core のスキーマで検め、お題を読むだけで出す（spec §5.5）。
  // timer-core は topic-core を知らない（T1）。
  "apps/timer-web": [
    "@tasuki/invite-ui",
    "@tasuki/dev-hub-redirect",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/timer-core",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // #95 S5b: 表示名の上限（`MAX_DISPLAY_NAME`）を room-core から取る。web アプリが
  // room-core に依存することは `docs/adr/0017` 決定 2 の対象外であり、timer-web も同じ
  // （規約の写しを画面に持たせないための依存である）。
  // #91 PR 3: `topic` フレームを topic-core のスキーマで検め、お題を読むだけで出す。
  // poker-core は topic-core を知らない（T1）。
  "apps/poker-web": [
    "@tasuki/invite-ui",
    "@tasuki/dev-hub-redirect",
    "@tasuki/poker-core",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // #91 PR 2: お題ツール。お題を変えられる唯一の画面（spec T4）。
  // **timer-core・poker-core を知らない**（ツール同士は直接の関係を持たない・spec T1）。
  // room-core はハブの形（`room.join` の応答・参加の失敗）を検めるために使う。
  "apps/topic-web": [
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // #94 PR 2: ルーレット。名簿の断片（在室の人）を作るために room-core の名簿の型と
  // 参加の応答の検めを使い、入る人の計算は roulette-core の `poolOf` を呼ぶ（サーバーと同じ関数・spec R7）。
  // お題の添え書きのために topic-core の `topic` フレームを検める。
  // **timer-core・poker-core を知らない**（ツール同士は直接の関係を持たない）。
  "apps/roulette-web": [
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/roulette-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // 進行タイマー（#429）。roulette-web と同じ形（agenda-core を使い、他のツールの core を知らない）。
  "apps/agenda-web": [
    "@tasuki/agenda-core",
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // Check-in Cards（#406）。agenda-web と同じ形（自分の core だけを使い、他のツールの core を知らない）。
  "apps/checkin-web": [
    "@tasuki/checkin-core",
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // うちわけ（#476）。agenda-web と同じ形（自分の core だけを使い、他のツールの core を知らない）。
  "apps/track-web": [
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/track-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // ダイス（#725）。track-web と同じ形（自分の core だけを使い、他のツールの core を知らない）。
  "apps/dice-web": [
    "@tasuki/dev-hub-redirect",
    "@tasuki/dice-core",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // 投票（#573）。dice-web と同じ形（自分の core だけを使い、他のツールの core を知らない）。
  "apps/vote-web": [
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/vote-core",
    "@tasuki/web-kit",
  ],
  // あみだくじ（#735）。dice-web と同じ形（自分の core だけを使い、他のツールの core を知らない）。
  "apps/amida-web": [
    "@tasuki/amida-core",
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // メモ（#956）。amida-web と同じ形（自分の core だけを使い、他のツールの core を知らない）。
  "apps/memo-web": [
    "@tasuki/dev-hub-redirect",
    "@tasuki/invite-ui",
    "@tasuki/memo-core",
    "@tasuki/protocol",
    "@tasuki/room-core",
    "@tasuki/sync-client",
    "@tasuki/test-css",
    "@tasuki/topic-core",
    "@tasuki/ui",
    "@tasuki/web-kit",
  ],
  // #95 S2 で apps/timer-sync と apps/poker-sync がここへ統合された。
  // poker-core が加わったのはそのため（統合前は poker-sync 側の依存）。
  // 進行タイマー（#429）の合成ルートが agenda-core を呼ぶ。チェックイン（#406）のハンドラと配信が checkin-core を呼ぶ。
  // うちわけ（#476）のハンドラ・配信・全員切断の停止が track-core を呼ぶ。ダイス（#725）のハンドラ・配信が dice-core を呼ぶ。
  // 投票（#573）のハンドラ・配信が vote-core を呼ぶ。
  // あみだくじ（#735）のハンドラ・配信・組み立てが amida-core を呼ぶ。
  "apps/tasuki-sync": [
    "@tasuki/agenda-core",
    "@tasuki/amida-core",
    "@tasuki/checkin-core",
    "@tasuki/dice-core",
    "@tasuki/memo-core",
    "@tasuki/poker-core",
    "@tasuki/protocol",
    "@tasuki/rate-limit",
    "@tasuki/room-core",
    "@tasuki/roulette-core",
    "@tasuki/timer-core",
    "@tasuki/topic-core",
    "@tasuki/track-core",
    "@tasuki/vote-core",
  ],
  e2e: ["@tasuki/agenda-web", "@tasuki/amida-web", "@tasuki/checkin-web", "@tasuki/dice-web", "@tasuki/landing", "@tasuki/memo-web", "@tasuki/poker-web", "@tasuki/roulette-web", "@tasuki/timer-web", "@tasuki/topic-web", "@tasuki/track-web", "@tasuki/vote-web"],
};

/**
 * 走査対象が 0 件でよいパッケージ。**理由が要る**（`docs/adr/0014` 決定 2）。
 *
 * ここに載せられるのは「{@link SCANNED_EXTENSIONS} のファイルを 1 つも持たない」
 * という**現在の実測**であり、そう決めたという話ではない。したがって次の 2 つを機械が見る。
 *   - **宛先が実在しなくなったら落とす**（決定 2）。改名・移設で除外だけが残る経路。
 *   - **走査対象を持つようになったら落とす**（陳腐化）。放置すると、そのパッケージが
 *     後で走査対象を失ったときに黙って除外され、#253 の穴がここから再生する。
 *
 * **現在は空である。** かつて `packages/ui` が該当したが、`.mjs` を
 * {@link SCANNED_EXTENSIONS} へ足した時点で走査対象を持つようになり、除外は不要になった。
 * 空の表を残すのは、該当が出たときに規範ごと迷わないためである。
 *
 * **件数はここに書かない**（足すたびに腐り、それを守る検査も無い）。現況は
 * このスクリプトを実行すれば走査量として出るし、0 件のパッケージがあれば赤くなる。
 *
 * @type {{ pkg: string, reason: string }[]}
 */
export const EXCLUDED_PACKAGES = [];

/**
 * 除外の宣言そのものの妥当性を見る（`docs/adr/0014` 決定 2・決定 9）。
 *
 * **決定 2 は「除外には理由を書く」を MUST にしている。** 理由の欄が無い・空・空白だけ、
 * という行を通すと、赤くなった検査を `{ pkg: "..." }` の 1 行で黙らせられる。決定 9 も
 * 「宣言の値の妥当性（空文字列・書き忘れ）も検査する」を MUST としており、
 * **件数のガードでは 1 行の書き忘れを検知できない**（表の長さは変わらないため）。
 *
 * 判定は純粋関数にして、I/O と `process.exitCode` は呼び出し側に置く。
 */
export function findInvalidExclusions(entries) {
  return entries
    .filter((e) => typeof e?.reason !== "string" || e.reason.trim() === "")
    .map((e) => e?.pkg ?? "(pkg の指定がありません)")
    .sort();
}

/**
 * 試験の側からだけ読める私的なパッケージ（#554）。読んでよいのは、読む側のパッケージの `tests/`・`test/` の下と e2e パッケージだけ。
 * 製品コード（それ以外の全ファイル。設定ファイルを含む）から読むと、依存先が {@link ALLOWED} にあっても違反。
 * 字句の解析は持たない。指定子の拾い方は他の `@tasuki/*` と同じ（{@link TASUKI_SPECIFIER}）。
 */
export const TEST_ONLY = ["@tasuki/test-css"];

/**
 * 依存宣言として読む `package.json` の欄。`peerDependencies`・`optionalDependencies` も読む
 * （読まないと、そこへ書いた `@tasuki/*` が表で裁かれない。#599）。
 */
const MANIFEST_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

/** `@tasuki/*` の import 指定子を 1 行から拾う。 */
const TASUKI_SPECIFIER = /["'](@tasuki\/[a-z0-9-]+)/g;

/**
 * 相対パスの指定子を拾う。
 *
 * `from "..."` と `import("...")` の両方を見る。`export ... from "..."` も
 * `from` を持つので同じ式で拾える。
 */
const RELATIVE_SPECIFIER = /(?:from|import)\s*\(?\s*["'](\.[^"']*)["']/g;

/**
 * パッケージごとの `{ manifest, imports }` から違反を返す。
 *
 * 引数を受け取る形にしてあるのは、ファイルシステムを触らずに検査できるようにするため。
 * **同じ依存を経路ごとに 1 件ずつ**返す（`package.json` と import の両方に出れば 2 件）。
 * 片方だけ直して終わる取りこぼしを、件数の側から見えるようにする。
 */
export function findViolations(observed) {
  const violations = [];
  for (const [pkg, { manifest, imports, escapes = [], testOnlyInProduct = [], testOnlyInManifest = [] }] of Object.entries(observed)) {
    const allowed = ALLOWED[pkg];
    if (allowed === undefined) {
      violations.push({ pkg, dep: null, via: "declaration" });
      continue;
    }
    const set = new Set(allowed);
    for (const dep of new Set(manifest)) {
      if (!set.has(dep)) violations.push({ pkg, dep, via: "package.json" });
    }
    for (const dep of new Set(imports)) {
      if (!set.has(dep)) violations.push({ pkg, dep, via: "import" });
    }
    // 相対パスでパッケージの外へ出る取り込みは、依存先が表にあるかどうかによらず違反。
    // 表に載っている依存先であっても、パッケージ名で参照しなければ 2 と 3 が空振りする。
    for (const dep of new Set(escapes)) {
      violations.push({ pkg, dep, via: "相対パス" });
    }
    // 試験専用のパッケージを製品コードが読むのは、依存先が表にあるかどうかによらず違反。
    for (const dep of new Set(testOnlyInProduct)) {
      violations.push({ pkg, dep, via: "試験専用" });
    }
    // 試験専用のパッケージを devDependencies 以外の欄に書くのも違反（宣言の上で製品の依存と見分けがつかない）。
    for (const dep of new Set(testOnlyInManifest)) {
      violations.push({ pkg, dep, via: "試験専用の依存欄" });
    }
  }
  return violations;
}

/**
 * 走査する拡張子。**JS / TS で実行される可能性のあるものをすべて挙げる。**
 *
 * ここを狭めると、狭めた拡張子のファイルから自由に越境できるようになる。
 * `.ts` / `.tsx` だけだった版では `.mjs` が素通りした（本ファイル冒頭を見よ）。
 * **設定ファイル（`*.config.js` / `*.config.mjs`）も含む** —— 設定から
 * `@tasuki/*` を取り込む経路も依存であり、除く理由が無い。
 */
export const SCANNED_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];

/**
 * パッケージ配下の追跡下ファイルを列挙する（拡張子は {@link SCANNED_EXTENSIONS}）。
 *
 * git の pathspec の `*` は `/` を跨ぐので、`<pkg>/*.ts` だけで再帰列挙になる
 * （`**` を書いてはならない。`scripts/lib/scan-targets.mjs` の docstring を見よ）。
 * 追跡下だけを見るので `node_modules` と `dist` は自動的に外れる。
 *
 * **pathspec は宣言から導く。** ここに拡張子を直書きすると、宣言を書き換えても
 * 走査が変わらない（宣言と実体がずれるのに検査は緑のまま）。
 */
function listPackageSources(pkg) {
  return listTrackedFiles(
    REPO_ROOT,
    SCANNED_EXTENSIONS.map((ext) => `${pkg}/*${ext}`),
  );
}

/** 実体を観測する（`root` は走査の起点。既定はリポジトリ。自己テストは一時のディレクトリを渡す）。 */
export function observe(pkg, files, root = REPO_ROOT, texts = null) {
  const manifestPath = path.join(root, pkg, "package.json");
  const manifest = [];
  const testOnlyInManifest = [];
  if (fs.existsSync(manifestPath)) {
    const json = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    for (const field of MANIFEST_FIELDS) {
      for (const dep of Object.keys(json[field] ?? {})) {
        if (!dep.startsWith("@tasuki/")) continue;
        manifest.push(dep);
        // 試験専用のパッケージは devDependencies にだけ書ける（docs/adr/0017 の追記（#599）決まり 2）
        if (field !== "devDependencies" && TEST_ONLY.includes(dep)) testOnlyInManifest.push(`${field} → ${dep}`);
      }
    }
  }
  const imports = [];
  const escapes = [];
  const testOnlyInProduct = [];
  for (const rel of files) {
    const text = texts?.get(rel) ?? fs.readFileSync(path.join(root, rel), "utf8");
    const isTestSide = pkg === "e2e" || rel.startsWith(`${pkg}/tests/`) || rel.startsWith(`${pkg}/test/`);
    for (const m of text.matchAll(TASUKI_SPECIFIER)) {
      imports.push(m[1]);
      if (!isTestSide && TEST_ONLY.includes(m[1])) testOnlyInProduct.push(`${rel} → ${m[1]}`);
    }
    for (const m of text.matchAll(RELATIVE_SPECIFIER)) {
      // 解決先はリポジトリ相対で持つ。パッケージの接頭辞から外れたら越境。
      // `path.posix` で畳むのは、走査対象のパスが常に `/` 区切りだから。
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      if (!target.startsWith(`${pkg}/`)) escapes.push(`${rel} → ${m[1]}`);
      // 製品コードが同じパッケージの tests・test を相対パスで読むと、そこが試験専用のパッケージを再輸出して素通りする
      if (!isTestSide && (target.startsWith(`${pkg}/tests/`) || target.startsWith(`${pkg}/test/`) || target === `${pkg}/tests` || target === `${pkg}/test`)) testOnlyInProduct.push(`${rel} → ${m[1]}`);
    }
  }
  return { manifest, imports, escapes, testOnlyInProduct, testOnlyInManifest };
}

function main() {
  // 走査対象の宣言が workspace の実体とずれていないかを最初に見る（ADR-0014 決定 1）。
  // **権威は pnpm 自身**であり、pnpm-workspace.yaml の自作解析やディレクトリの
  // readdir で代替しない（ADR-0014 決定 3 の MUST NOT）。
  const packages = listWorkspacePackages(REPO_ROOT);
  const declared = Object.keys(ALLOWED);
  const drift = diffTargets(declared, packages);

  // **走査対象はここで 1 回だけ確定させる**（ADR-0014 決定 9）。走査量の算出も
  // 実走査もこの `sources` から導出する。
  const sources = new Map(packages.map((pkg) => [pkg, listPackageSources(pkg)]));
  const fileCount = [...sources.values()].reduce((n, files) => n + files.length, 0);
  const summary = `${packages.length} パッケージ / ${fileCount} ファイル`;

  if (hasTargetDrift(drift)) {
    console.error(formatTargetDiff("audit-dependency-direction", drift, summary));
    process.exitCode = 1;
    return;
  }

  // 走査量は成否によらず必ず出す（ADR-0014 決定 6）。
  console.log(`[audit-dependency-direction] 走査対象: ${summary}`);

  // 走査量のどの内訳も 0 件でないことを見る（ADR-0014 決定 8）。
  // 表を空にすれば全単射照合は「実在するのに宣言に無い」で落ちるが、走査側の
  // 空振り（追跡下のファイルを 1 つも読めていない）はそれでは検知できない。
  const emptyDimensions = findEmptyScanDimensions([
    { label: "パッケージ", count: packages.length },
    { label: "ファイル", count: fileCount },
  ]);
  if (emptyDimensions.length > 0) {
    console.error(
      `[audit-dependency-direction] 走査対象が 0 件です（検査が空振りします）: ${emptyDimensions.join(" / ")}`,
    );
    process.exitCode = 1;
    return;
  }

  // 走査量の**内訳**（パッケージごとの件数）も 0 件でないことを見る
  // （ADR-0014 決定 8 の「走査量に内訳があるなら、内訳のどれか 1 つでも 0 件なら落とす」）。
  // 上の合計のガードでは、1 つのパッケージだけが走査対象を失った状態を検知できない
  // （他パッケージ分で合計が非ゼロのまま緑になる。#253）。
  //
  // **数えるのは宣言ではなく `sources`。** 走査量の算出も実走査も同じ 1 か所から
  // 導出する（決定 9）ので、ここで 0 件と判じた集合は実走査が見ていない集合と一致する。
  // 理由の書き忘れを最初に見る（決定 2・決定 9）。宛先の実在より前に置くのは、
  // 「理由なしの行で検査を黙らせる」経路を、宛先が実在するかどうかに依らず塞ぐため。
  const invalidExclusions = findInvalidExclusions(EXCLUDED_PACKAGES);
  if (invalidExclusions.length > 0) {
    console.error(
      `[audit-dependency-direction] 除外に理由がありません（なぜ 0 件でよいのかを書く）: ${invalidExclusions.join(" / ")}`,
    );
    process.exitCode = 1;
    return;
  }

  const excludedNames = EXCLUDED_PACKAGES.map((e) => e.pkg);

  // 除外の宛先の実在を先に見る（決定 2）。`sources` は実在パッケージからしか作らないので、
  // 実在しない宛先を後段で数えると `undefined` を読む。**順序に意味がある。**
  const missingExclusions = excludedNames.filter((pkg) => !sources.has(pkg)).sort();
  if (missingExclusions.length > 0) {
    console.error(
      `[audit-dependency-direction] 除外の宛先が実在しません（改名・移設したなら除外表を直す）: ${missingExclusions.join(" / ")}`,
    );
    process.exitCode = 1;
    return;
  }

  // 除外の行は「いま 0 件である」という主張なので、主張が偽になったら落とす。
  const staleExclusions = excludedNames.filter((pkg) => sources.get(pkg).length > 0).sort();
  if (staleExclusions.length > 0) {
    console.error(
      `[audit-dependency-direction] 除外が陳腐化しています（走査対象を持つので除外は不要）: ${staleExclusions.join(" / ")}`,
    );
    process.exitCode = 1;
    return;
  }

  const emptyPackages = findEmptyScanDimensions(
    packages
      .filter((pkg) => !excludedNames.includes(pkg))
      .map((pkg) => ({ label: pkg, count: sources.get(pkg).length })),
  );
  if (emptyPackages.length > 0) {
    console.error(
      `[audit-dependency-direction] 走査対象が 0 件のパッケージがあります（そのパッケージ分だけ検査が空振りします）: ${emptyPackages.join(" / ")}` +
        "\n  ← 走査対象を失ったなら直す。0 件が正しいなら EXCLUDED_PACKAGES へ理由つきで載せる",
    );
    process.exitCode = 1;
    return;
  }

  // 走査対象の本文は 1 回だけ読み、package 間の観測と層の観測で共有する
  const texts = readSources(sources);
  const observed = Object.fromEntries(
    packages.map((pkg) => [pkg, observe(pkg, sources.get(pkg), REPO_ROOT, texts)]),
  );
  const violations = findViolations(observed);

  // 層の向きと入口外の参照（#592・`docs/adr/0015` の追記の許可表）。package 間の向きとは別の観点で、同じ走査対象から導く
  const layerViolations = observeLayers(packages, texts);

  if (violations.length === 0 && layerViolations.length === 0) {
    console.log("依存の向き OK（表に無い @tasuki/* の依存は 0 件・層の向きの違反は 0 件）");
    return;
  }
  if (violations.length > 0) console.error("依存の向きに違反があります:");
  for (const v of violations) {
    console.error(
      v.dep === null
        ? `  ${v.pkg}: 許可表に宣言がありません`
        : v.via === "相対パス"
          ? `  ${v.pkg}: パッケージの外を相対パスで取り込んでいます ${v.dep}`
          : v.via === "試験専用"
            ? `  ${v.pkg}: 製品コードが試験専用のパッケージを読んでいます ${v.dep}`
            : v.via === "試験専用の依存欄"
              ? `  ${v.pkg}: 試験専用のパッケージは devDependencies にだけ書けます ${v.dep}`
          : `  ${v.pkg} → ${v.dep}（${v.via}）`,
    );
  }
  if (layerViolations.length > 0) console.error("層の向きに違反があります（docs/adr/0015 の追記の許可表。scripts/lib/layer-direction.mjs）:");
  for (const v of layerViolations) {
    console.error(
      v.rule === "unresolved"
        ? `  ${v.file}:${v.line}: 解決できない相対 import です ${v.to}`
        : v.rule === "external"
        ? `  ${v.file}:${v.line}: ${v.fromLayer} が React・WebSocket の外部パッケージを読んでいます ${v.to}`
        : v.rule === "deep-import"
        ? `  ${v.file}:${v.line}: package.json の exports に無い入口を取り込んでいます ${v.to}`
        : v.rule === "stale-io"
          ? `  ${v.file}: 端末 I/O・同期フックの宣言（WEB_IO_FILES・WEB_HOOK_FILES）が実在しないファイルを指しています`
          : `  ${v.file}:${v.line}: ${v.fromLayer} が ${v.toLayer} を読んでいます ${v.to}`,
    );
  }
  process.exitCode = 1;
}

/** 走査対象の本文を読む（リポジトリ相対パス → 本文）。 */
function readSources(sources) {
  const files = new Map();
  for (const list of sources.values()) {
    for (const rel of list) files.set(rel, fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"));
  }
  return files;
}

/**
 * 層の向きを観測する。入力は走査対象の本文（{@link SCANNED_EXTENSIONS} の追跡下ファイル）と各 package の `package.json`。
 * web アプリは `vite.config.ts` を持つ `apps/*`（`listWebApps` と同じ導き方）。
 */
function observeLayers(packages, files) {
  // 相対 import の解決先は、走査対象の拡張子に限らず追跡下の全ファイル（css・json・svg など）から探す
  const tracked = new Set(listTrackedFiles(REPO_ROOT, []));
  const webApps = new Set([...files.keys()].filter((f) => /^apps\/[^/]+\/vite\.config\.ts$/.test(f)).map((f) => f.split("/").slice(0, 2).join("/")));
  const nameToDir = new Map();
  const exportsOf = new Map();
  for (const pkg of packages) {
    const manifestPath = path.join(REPO_ROOT, pkg, "package.json");
    if (!fs.existsSync(manifestPath)) continue;
    const json = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (typeof json.name !== "string") continue;
    nameToDir.set(json.name, pkg);
    const keys = exportKeys(json.exports);
    if (keys !== undefined) exportsOf.set(pkg, keys);
  }
  const found = findLayerViolations(files, { webApps, ioFiles: WEB_IO_FILES, hookFiles: WEB_HOOK_FILES, nameToDir, exportsOf, tracked });
  // 宣言の実在は走査対象とは独立に、追跡下のファイルへ直接聞く（走査が空振りしたときに宣言の陳腐化と取り違えない）
  const declaredTracked = new Set(listTrackedFiles(REPO_ROOT, [...WEB_IO_FILES]));
  for (const file of findStaleIoFiles(WEB_IO_FILES, declaredTracked)) {
    found.push({ rule: "stale-io", file, line: 0, to: "", fromLayer: null, toLayer: null });
  }
  const declaredHooks = new Set(listTrackedFiles(REPO_ROOT, [...WEB_HOOK_FILES]));
  for (const file of findStaleIoFiles(WEB_HOOK_FILES, declaredHooks)) {
    found.push({ rule: "stale-io", file, line: 0, to: "", fromLayer: null, toLayer: null });
  }
  return found;
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
