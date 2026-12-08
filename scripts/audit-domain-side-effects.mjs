#!/usr/bin/env node
/**
 * ドメインが環境から直接値を読んでいないかを見る検査
 * （`docs/adr/0016` 決定 2 項目 4 が #72 E3 へ割り当てた機械検査）。
 *
 * ## 何を見るか
 *
 * 宣言したドメインパッケージ（{@link DOMAIN_PACKAGES}）の `src/` 配下の `.ts` に、
 * {@link FORBIDDEN} の語が**字面として 1 つも現れない**ことだけを見る。
 *
 * ドメインのほかに、**web アプリをまたぐ共有の純粋な置き場**（{@link SHARED_PURE_DIRS}。`@tasuki/web-kit/pure`）も見る
 * （#723）。こちらに当てるのは {@link FORBIDDEN}（時計・乱数・環境の値の語）だけで、{@link FORBIDDEN_PATTERNS}
 * （投げない・モジュールの状態を持たない）はドメインの決まりなので当てない。
 * **DOM（`window`・`document`・`localStorage` など）の語は語彙に無く、どちらの走査でも見ない。**
 *
 * ## 何を見ていないか — **「足りる」とは言わない**
 *
 * - **計算プロパティ・別名束縛はすり抜ける。** `globalThis["Date"].now()`、
 *   `const D = Date; D.now()`、`const { now } = Date; now()` はいずれも
 *   禁止語彙の字面を持たない。この検査は純粋性を見ていないので
 *   `audit-domain-purity` とは名乗らない。
 * - **走査根は宣言したパッケージの `src` だけである。** 見ない範囲は列挙ではなく、この
 *   走査根の作りから決まる。したがって次のいずれも見ない:
 *   1. **`src` の外**（`apps/` 一式・`e2e`・除外したパッケージ・パッケージ直下の `test/`）。
 *   2. **`.ts` 以外の拡張子**（`.tsx` `.mts` `.cts`）。収集は `endsWith(".ts")` である。
 *   3. **`src` 配下で `dist` / `node_modules` という名を持つディレクトリ**
 *      （`readTsFiles` が basename で読み飛ばす）。
 * - **2 と 3 は実在する穴である。「まだ見ていないだけ」ではない。**
 *   `packages/timer-core/src/evil.tsx` も `packages/timer-core/src/dist/evil.ts` も、
 *   tsc に食われ、import でき、実行される普通のコードでありながらこの検査をすり抜ける
 *   （走査対象を決めているのは `readTsFiles` の basename 判定であり、tsconfig とは無関係である。
 *   当時は `packages/timer-core/tsconfig.json` の `exclude: ["node_modules","dist","test"]` が
 *   外すのはパッケージ直下の `./dist` だけで `src/dist` は外れない、と補足していたが、
 *   #173 でその `exclude` ごと消えた。**穴の有無は変わらない** —— 読み飛ばしを決めているのは
 *   この検査自身だからである）。レビュアーが陽性対照 `src/evil.ts` と並べて
 *   `.tsx` / `.mts` / `src/dist/*.ts` / `src/node_modules/*.ts` の 4 通りで実測した。
 *
 * ## コメント行の扱い — **読み飛ばさない**
 *
 * これは「**無いこと**」を求める検査なので、読み飛ばすと緑に倒れる。
 * `audit-domain-error-shape.mjs` と `audit-assembly-wiring.mjs` の `FORBIDDEN_IN_ENTRY` と
 * 同じ向きに倒す。コメントを剥がすには手書きの字句解析が要り、文字列リテラル中の
 * `//`・正規表現リテラル・入れ子のブロックコメントで穴が出る。
 * **穴はそのまま見逃し（緑）になる。**
 *
 * 代償として、宣言したパッケージの docstring に禁止語彙を書けない
 * （「現在時刻」「実時刻」と書く）。**この代償は実物で発生したことがある** —
 * 2026-08-18 時点で、timer-core の定型のお題の選び方の docstring が
 * `docs/timer/adr/0002` を逐語で引用しており、引用の中に禁止語彙の字面があった
 * （ブリーフは「該当は 0 件」と書いていたが、#166 Task 4 が同日に足した行で 1 件あった）。
 * 射程を狭めて緑にするのではなく、引用側の言い換えで解消した（規範の側を弱めない）。
 * そのファイルは #91 PR 3 でお題ごと timer-core から消えた。
 *
 * 設計方針: 判定は純粋関数（{@link findForbiddenCalls}）にし、実ファイル I/O と
 * `process.exitCode` は `main()` の薄い配線だけに置く。追加依存は禁止のため Node 標準の
 * fs / path のみを使う。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  listWorkspacePackages,
  diffTargets,
  hasTargetDrift,
  findMissingPaths,
  findEmptyScanDimensions,
  formatTargetDiff,
} from "./lib/scan-targets.mjs";
import { isDirectRun } from "./lib/direct-run.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

/**
 * 走査するドメインパッケージ。
 *
 * **`packages/` を readdir して `-core` で終わるものを拾う導出にしてはならない**
 * （`docs/adr/0014` 決定 3 の MUST NOT。pnpm の解決規則の自作再実装にあたる）。
 * サフィックス導出は `packages/timer-domain` のような名前のコアを黙って取りこぼすが、
 * 宣言＋全単射照合はパッケージが増えた時点で赤くなり、書いた人に判断を強制する。
 */
export const DOMAIN_PACKAGES = [
  "packages/poker-core",
  "packages/room-core",
  // お題の文脈（#91）。timer・poker・room と同格のドメインパッケージ。
  "packages/topic-core",
  // ルーレットの文脈（#94）。時計と乱数は引数で受ける（Date.now() や Math.random() を置いたら赤になるべき）。
  "packages/roulette-core",
  // 進行タイマーの文脈（#429）。時計は引数で受ける。
  "packages/agenda-core",
  // 会の始まりと終わりの札の文脈（#406）。乱数は引数で受ける。
  "packages/checkin-core",
  // うちわけの文脈（#476）。時計は引数で受ける。
  "packages/track-core",
  // ダイスの文脈（#725）。時計と乱数は引数で受ける。
  "packages/dice-core",
  // 投票の文脈（#573）。時計も乱数も使わない。
  "packages/vote-core",
  // あみだくじの文脈（#735）。時計と乱数は引数で受ける。
  "packages/amida-core",
  "packages/timer-core",
  // #91 PR 3 で新設。純粋な関数のみ（Date.now() や Math.random() を置いたら赤になるべき）。
  "packages/markdown",
];

/** 走査から外すパッケージ。**理由が要る。** 実在しなくなったら落ちる（ADR-0014 決定 2）。 */
export const EXCLUDED_PACKAGES = [
  { pkg: "apps/landing", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/poker-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/topic-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/roulette-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/agenda-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/checkin-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/track-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/dice-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/vote-web", reason: "アプリ層。副作用を置いてよい境界" },
  { pkg: "apps/amida-web", reason: "アプリ層。副作用を置いてよい境界" },
  {
    pkg: "apps/tasuki-sync",
    reason:
      "アプリ層。時刻は Clock（timer）/ MonotonicClock（poker）ポートのアダプタが読む。" +
      "#95 S2 で apps/timer-sync と apps/poker-sync がここへ統合された",
  },
  { pkg: "apps/timer-web", reason: "アプリ層。NoAiProvider は ProblemProvider ポートのアダプタ" },
  { pkg: "e2e", reason: "テストコード。ドメインではない" },
  {
    pkg: "packages/invite-ui",
    reason:
      "招待のブラウザ操作（ADR-0020）。Clipboard API・表示タイマー・QR 生成を担う境界であり、" +
      "ドメインの判断を持たない",
  },
  {
    pkg: "packages/web-kit",
    reason:
      "web の同期フックが共有する React の部品（#369）。タイマー・接続の副作用を持つ境界であり、" +
      "ドメインの判断を持たない。パッケージとしては外すが、純粋な関数の入口（src/pure）だけは " +
      "SHARED_PURE_DIRS で禁止語彙を見る（#723）",
  },
  {
    pkg: "packages/dev-hub-redirect",
    reason:
      "dev サーバー専用の Vite プラグインと玄関のポート（#95 S5c 追補）。ドメインの判断を持たず、" +
      "本番ビルドにも載らない（apply: \"serve\"）。時刻も乱数も使わない",
  },
  { pkg: "packages/protocol", reason: "WS メッセージの型定義のみ。ドメインの判断を持たない" },
  {
    pkg: "packages/rate-limit",
    reason:
      "node 専用の共有ユーティリティ。docs/guides/architecture.md の層対応表でドメインと別の行に置かれている",
  },
  {
    pkg: "packages/sync-client",
    reason:
      "ブラウザ側のインフラ（WebSocket・タイマー・入室の待ち時間）。ドメインの判断を持たない。" +
      "待ち時間のばらつきに Math.random を既定引数として持つが、呼び出し側が差し替えられる形であり" +
      "（joinRetryDelayMs の第 2 引数）、テストはそこを固定して判定する（#95 S5a で新設）",
  },
  { pkg: "packages/ui", reason: "CSS トークンと書体のみ。TS を 1 つも持たない" },
  { pkg: "packages/test-css", reason: "試験の共有支援（CSS を字で読む解析器・書体の base 層の判定・台本つきの偽の WebSocket・画面の CSS の契約の補助。#554・#594・#599）。製品コードを持たず、ドメインも実行時の副作用も持たない。読めるのは各パッケージの試験だけ（audit-dependency-direction）" },
];

/**
 * 実際に走査するディレクトリ。**宣言（パッケージ名）から機械的に導出する。**
 *
 * 導出先の実在は `main()` で `findMissingPaths` により検査する（#158・ADR-0014 決定 1）。
 * 全単射照合はパッケージ名しか見ないため、ここで導出した先が改名・消失しても
 * 照合は通ってしまう。
 */
const SCAN_DIRS = DOMAIN_PACKAGES.map((pkg) => `${pkg}/src`);

/**
 * ドメインではないが、**時計・乱数・環境の値を読まない**と決めた置き場（#723）。**理由が要る。**
 *
 * パッケージ単位の宣言（{@link DOMAIN_PACKAGES}・{@link EXCLUDED_PACKAGES}）とは別の軸で、
 * 除外したパッケージの中の 1 ディレクトリを名指しする。見るのは {@link FORBIDDEN} の語だけ
 * （{@link collectSharedPureProblems}）。実在は `main()` が {@link SCAN_DIRS} と同じ形で確かめ、
 * 置き場・ファイルが 0 件なら落とす（改名や宣言の削除で静かに空振りしない）。
 *
 * **ここから行を消すのは検査を弱める変更である**（`scripts/audit-domain-side-effects.test.mjs` の
 * `REQUIRED_SHARED_PURE_DIRS` が赤にする）。
 *
 * @type {ReadonlyArray<{ dir: string, reason: string }>}
 */
export const SHARED_PURE_DIRS = [
  {
    dir: "packages/web-kit/src/pure",
    reason:
      "web アプリをまたいで共有する純粋な関数の入口（`@tasuki/web-kit/pure`）。時計・乱数を読まないと決めてあり" +
      "（docs/adr/0015 の追記（2026-11-30・#723）の決定 1・3）、各アプリの純粋判断が読む。" +
      "import の向きは scripts/lib/layer-direction.mjs が見るが、本文が環境の値を読むことは向きの検査では止まらない",
  },
];

/**
 * 禁止語彙。**ADR-0016 決定 2 項目 4 の逐語（`Date.now()` / `Math.random()`）より広い。**
 *
 * 2 語だけにすると `new Date().getTime()` や `crypto.randomUUID()` がすり抜け、
 * 対策が自分の塞ぐ欠陥と同じ欠陥を持つことになる。射程を広げたぶんは
 * `docs/adr/0016` 決定 2 項目 4 への追記と**対で意味を持つ**（追記は同じ PR の別タスクが入れる）。
 *
 * **規範側が逐語 2 語のままである間、この検査は規範より広く網を張っている。**
 * 広い側＝安全側なので、そのこと自体は問題ない。狭めるときは**規範を先に直すこと** —
 * 検査だけを狭めるのは「赤を消す最短経路」であり、`scripts/audit-domain-side-effects.test.mjs`
 * の `REQUIRED_FORBIDDEN` がそれを赤にする。
 *
 * `new Date(` は引数の有無で分けない（分けると字句解析が要る）。過剰検出側へ倒す。
 */
export const FORBIDDEN = [
  "Date.now(",
  "Math.random(",
  "new Date(",
  "performance.now(",
  "crypto.",
  "process.env",
];

/** 最上位の可変な `Map` / `Set` を指す語（検査の出力と例外の突き合わせに使う） */
const MUTABLE_COLLECTION_TOKEN = "トップレベルの可変な Map/Set";

/**
 * 行ごとの正規表現で見る禁止（#364）。字面の語（{@link FORBIDDEN}）では書けないものを置く。
 *
 * - `throw`: **ドメインは投げない。** 失敗は `Result` で返す（憲法 IV・`docs/adr/0005`）。
 *   単語の境界で見るので `neverthrow` は拾わない
 * - トップレベルの `let`: **ドメインはモジュールの状態を持たない。** 状態は呼び出し側が持つ
 *   （例: `packages/timer-core/src/records.ts` の `createRecordIdGenerator`）。行頭（字下げ無し）だけを見るので、
 *   関数の内側の `let` は拾わない
 *
 * {@link FORBIDDEN} と同じく、コメント行も読む（このファイル冒頭の「コメント行の扱い」）。
 *
 * @type {ReadonlyArray<{ token: string, pattern: RegExp }>}
 */
export const FORBIDDEN_PATTERNS = [
  { token: "throw", pattern: /\bthrow\b/ },
  { token: "トップレベルの let", pattern: /^(export\s+)?let\s/ },
  // 最上位の `const` の可変な `Map` / `Set`（#596）。`const` なので上の `let` の検査をすり抜けるが、
  // 中身は書き換えられる＝モジュールの状態である。行頭（字下げ無し）だけを見る。
  // 型の注釈が `ReadonlyMap` / `ReadonlySet` のものは定数の表なので拾わない（注釈の先頭で見分ける）。
  // 例外は {@link ALLOWED_TOP_LEVEL_MUTABLE} で宣言する（名前は 1 つ目の捕捉）。
  {
    token: MUTABLE_COLLECTION_TOKEN,
    pattern:
      /^(?:export\s+)?const\s+([\w$]+)\s*(?::(?!\s*Readonly(?:Map|Set)\b)[^\n]*?)?=\s*new\s+(?:Map|Set|WeakMap|WeakSet)\b/,
  },
];

/**
 * 最上位の可変な `Map` / `Set` のうち、宣言して許すもの（#596）。**理由が要る。**
 * 実物から宣言が消えたら {@link findStaleAllowances} が赤くする（腐った例外を残さない）。
 *
 * @type {ReadonlyArray<{ path: string, name: string, reason: string }>}
 */
export const ALLOWED_TOP_LEVEL_MUTABLE = [
  {
    path: "packages/room-core/src/display-name.ts",
    name: "skeletonCache",
    reason:
      "純関数 `nameSkeleton` の結果のメモ（表示名 → 骨格）。同じ入力には同じ値で、古い値が誤りになることが無く、" +
      "上限（SKELETON_CACHE_MAX）で打ち切る。呼び出し側の状態にはならず、消えても答えは変わらない",
  },
];

/**
 * 例外の宣言のうち、実物に対応する宣言が無いものを返す。
 *
 * @param {ReadonlyMap<string, string>} scanned リポジトリ相対パス → 本文
 * @param {ReadonlyArray<{ path: string, name: string }>} allowed
 */
export function findStaleAllowances(scanned, allowed = ALLOWED_TOP_LEVEL_MUTABLE) {
  const mutable = FORBIDDEN_PATTERNS.find((p) => p.token === MUTABLE_COLLECTION_TOKEN).pattern;
  return allowed.filter((a) => {
    const text = scanned.get(a.path);
    if (text === undefined) return true;
    return !text.split("\n").some((line) => mutable.exec(line)?.[1] === a.name);
  });
}

/**
 * 本文から禁止語彙の出現を拾う。**状態を持たない純粋関数。**
 *
 * 各行は他の行と無関係に、独立に判定する。コメント行も読む
 * （このファイル冒頭の「コメント行の扱い」を参照）。
 *
 * @param {string} text ファイル本文
 * @param {string} filePath 報告に使うリポジトリ相対パス
 * @returns {Array<{ path: string, line: number, token: string }>} 行番号は 1 始まり
 */
export function findForbiddenCalls(text, filePath, allowed = ALLOWED_TOP_LEVEL_MUTABLE, patterns = FORBIDDEN_PATTERNS) {
  const found = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    for (const token of FORBIDDEN) {
      if (lines[i].includes(token)) {
        found.push({ path: filePath, line: i + 1, token });
      }
    }
    for (const { token, pattern } of patterns) {
      const m = pattern.exec(lines[i]);
      if (m === null) continue;
      // 宣言した例外（パスと名前が両方合うものだけ）。名前を捕捉するのは可変な Map/Set の語だけ
      if (token === MUTABLE_COLLECTION_TOKEN && allowed.some((a) => a.path === filePath && a.name === m[1])) continue;
      found.push({ path: filePath, line: i + 1, token });
    }
  }
  return found;
}

/**
 * 走査した全ファイルの問題を集める（腐った例外と禁止語彙の違反）。**どちらかで打ち切らない。**
 *
 * @param {ReadonlyMap<string, string>} scanned リポジトリ相対パス → 本文
 * @param {ReadonlyArray<{ path: string, name: string, reason: string }>} allowed
 */
export function collectProblems(scanned, allowed = ALLOWED_TOP_LEVEL_MUTABLE) {
  const forbidden = [];
  for (const [rel, text] of scanned) forbidden.push(...findForbiddenCalls(text, rel, allowed));
  return { stale: findStaleAllowances(scanned, allowed), forbidden };
}

/**
 * 共有の純粋な置き場（{@link SHARED_PURE_DIRS}）の違反を集める。**当てるのは {@link FORBIDDEN} の語だけ。**
 * 行ごとの正規表現（{@link FORBIDDEN_PATTERNS}）はドメインの決まりなので渡さない。コメント行も読む。
 *
 * @param {ReadonlyMap<string, string>} scanned リポジトリ相対パス → 本文
 */
export function collectSharedPureProblems(scanned) {
  return [...scanned].flatMap(([rel, text]) => findForbiddenCalls(text, rel, [], []));
}

/**
 * ディレクトリ配下の `.ts` を再帰的に集める。戻り値はリポジトリ相対パス → 本文の Map。
 *
 * `dist` と `node_modules` を読み飛ばす。**この除外は再帰の全階層で basename 照合される。**
 * 「走査根が `src` なので兄弟にあたる両者へは到達しない」という理由づけは**誤りである** —
 * `src/dist/` を作れば除外はそこで効く（そして `src/dist/*.ts` は実行される普通のコードなので、
 * 効くこと自体が検出漏れの穴になる。ファイル冒頭の「何を見ていないか」を参照）。
 * 今日この行が走査量を変えないのは、到達しないからではなく **`src` 配下にその名の
 * ディレクトリが今は無いから**である（除外行を削ったコピーとの対照実行で走査量が同一と実測）。
 * **「効いている」と書かないこと** — 除外が無い仮説でも今日の観測は同じなので、
 * 走査量が安定していることは除外行の証拠にならない。
 *
 * **実在しないディレクトリを渡してはならない。** ここに `fs.existsSync` の
 * 早期 return を置くと、走査対象を失った状態を静かに「0 件読めた」に変換してしまう
 * （#158 が `audit-log-hygiene.mjs` から取り除いた穴と同じ形）。実在確認は `main()` が
 * 走査の前に済ませるため、実在しないディレクトリを受け取ったら例外で落ちるのが正しい。
 *
 * `.d.ts` は**除外しない**。この検査は「無いこと」を求めるので、射程を狭める向きの
 * 例外を置かない（`audit-log-hygiene.mjs` は `.d.ts` を外しているが、あちらは
 * 「ログの出口」という実行される経路を見る検査であり、向きが逆である）。
 */
function readTsFiles(relDir) {
  const collected = new Map();
  const walk = (abs) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      // 全階層で basename 照合される。src 配下に同名があれば効く（上の docstring を参照）。
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      const child = path.join(abs, entry.name);
      if (entry.isDirectory()) {
        walk(child);
      } else if (entry.name.endsWith(".ts")) {
        const rel = path.relative(REPO_ROOT, child).split(path.sep).join("/");
        collected.set(rel, fs.readFileSync(child, "utf8"));
      }
    }
  };
  walk(path.join(REPO_ROOT, relDir));
  return collected;
}

function main() {
  // 宣言が workspace の実体とずれていないかを最初に見る（ADR-0014 決定 1）。
  const packages = listWorkspacePackages(REPO_ROOT);
  const declared = [...DOMAIN_PACKAGES, ...EXCLUDED_PACKAGES.map((e) => e.pkg)];
  const drift = diffTargets(declared, packages);

  // 宣言から導出した走査ディレクトリ（上の SCAN_DIRS）が実在するかを見る（#158・決定 1）。
  // **この行に導出のテンプレート文字列を書いてはならない。** 破壊検証は導出の行を
  // 文字列置換で壊し、置換後に残存数が 0 であることを確かめる。コメントに同じ
  // リテラルがあると「壊せていません」で落ちる（#135 で 1 度踏んでいる）。
  // **全単射照合はパッケージ名しか見ない。** 宣言したパッケージの導出先が改名・消失
  // しても照合は通り、走査だけが静かに空になる。
  // 共有の純粋な置き場（#723）も同じ実在確認に入れる。置き場はパッケージではないので、全単射照合には現れない
  const sharedPureDeclared = SHARED_PURE_DIRS.map((d) => d.dir);
  const missingDirs = findMissingPaths(REPO_ROOT, [...SCAN_DIRS, ...sharedPureDeclared]);

  // **走査対象はここで 1 回だけ確定させる**（ADR-0014 決定 9）。走査量の算出も
  // 実走査もこの `scanDirs` から導出し、書き分けない。実在しないものを除いた集合なので、
  // 出力する走査量は「宣言の行数」ではなく**実際に走査した対象**の件数になる。
  const scanDirs = SCAN_DIRS.filter((dir) => !missingDirs.includes(dir));
  const scanned = new Map();
  for (const dir of scanDirs) {
    for (const [rel, text] of readTsFiles(dir)) scanned.set(rel, text);
  }
  const sharedPureDirs = sharedPureDeclared.filter((dir) => !missingDirs.includes(dir));
  const sharedPureScanned = new Map();
  for (const dir of sharedPureDirs) {
    for (const [rel, text] of readTsFiles(dir)) sharedPureScanned.set(rel, text);
  }
  const summary =
    `${scanDirs.length} パッケージ / ${scanned.size} ファイル、` +
    `共有の純粋な置き場 ${sharedPureDirs.length} か所 / ${sharedPureScanned.size} ファイル`;

  // 宣言のずれ（両方向）と導出先の不在は、どちらも計測器の故障なので同じ形で出す。
  if (hasTargetDrift(drift) || missingDirs.length > 0) {
    const merged = {
      missing: [...drift.missing, ...missingDirs].sort(),
      unexpected: drift.unexpected,
    };
    console.error(formatTargetDiff("audit-domain-side-effects", merged, summary));
    process.exitCode = 1;
    return;
  }

  // 走査量は成否によらず必ず出す（ADR-0014 決定 6）。何を見たかが赤の根拠になる。
  console.log(`[audit-domain-side-effects] 走査対象: ${summary}`);

  // 走査量のどの内訳も 0 件でないことを見る（ADR-0014 決定 8）。
  // 数えるのは宣言の行数ではなく、実在確認を通った走査対象そのもの（決定 8・決定 9）。
  // 全パッケージを理由つき除外へ移せば全単射照合は素通りし、走査 0 件のまま
  // 「OK」を出せてしまう経路をここで塞ぐ。
  const emptyDimensions = findEmptyScanDimensions([
    { label: "パッケージ", count: scanDirs.length },
    { label: "ファイル", count: scanned.size },
    { label: "共有の純粋な置き場", count: sharedPureDirs.length },
    { label: "共有の純粋な置き場のファイル", count: sharedPureScanned.size },
  ]);
  if (emptyDimensions.length > 0) {
    console.error(
      `[audit-domain-side-effects] 走査対象が 0 件です（${emptyDimensions.join(" / ")}）。検査が空振りしています`,
    );
    process.exitCode = 1;
    return;
  }

  // 腐った例外（宣言が実物から消えた）と禁止語彙の違反は、**全部集めてから一度に報告する**（#596。
  // 片方で先に return すると、同じ回のもう片方が隠れる）
  const { stale, forbidden: problems } = collectProblems(scanned);
  const sharedPureProblems = collectSharedPureProblems(sharedPureScanned);

  if (stale.length > 0 || problems.length > 0 || sharedPureProblems.length > 0) {
    if (stale.length > 0) {
      console.error("[audit-domain-side-effects] 最上位の可変な Map/Set の例外が、実物に見つかりません");
      for (const a of stale) console.error(`  ${a.path}  ${a.name}`);
      console.error("  消えた宣言の例外は ALLOWED_TOP_LEVEL_MUTABLE から外してください");
    }
    if (problems.length > 0) {
      console.error(
        `[audit-domain-side-effects] ドメイン内で環境から直接値を読んでいます（${problems.length} 件）`,
      );
      for (const p of problems) {
        console.error(`  ${p.path}:${p.line}  ${p.token}`);
      }
      console.error(
        "  時刻・乱数・環境変数は引数で注入し、読み取りはアダプタ（境界）に置いてください",
      );
      console.error("  throw は Result で返し、トップレベルの let・可変な Map/Set（モジュールの状態）は呼び出し側に持たせてください（#364・#596）");
      console.error("  純関数のメモなど持たせない理由があるものは ALLOWED_TOP_LEVEL_MUTABLE へ理由つきで宣言します");
      console.error("  根拠: 憲法 原則 IV・VI / docs/adr/0005 / docs/adr/0016 決定 2 項目 4 / docs/timer/adr/0002");
    }
    if (sharedPureProblems.length > 0) {
      console.error(
        `[audit-domain-side-effects] 共有の純粋な置き場で環境から直接値を読んでいます（${sharedPureProblems.length} 件）`,
      );
      for (const p of sharedPureProblems) {
        console.error(`  ${p.path}:${p.line}  ${p.token}`);
      }
      console.error("  時刻・乱数・環境の値は、呼ぶ側が引数で渡してください（コメントの中の語も拾います）");
      console.error("  端末に触るものは @tasuki/web-kit/device へ置きます");
      console.error("  根拠: docs/adr/0015 の追記（2026-11-30・#723）の決定 1・3");
    }
    process.exitCode = 1;
    return;
  }

  console.log("[audit-domain-side-effects] OK（禁止語彙 0 件）");
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
