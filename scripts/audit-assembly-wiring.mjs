#!/usr/bin/env node
/**
 * 組み立ての集約を見る検査（`docs/adr/0004` 決定 4・#165 の E1 が E2 へ割り当てた機械検査）。
 *
 * ADR-0004 決定 4 は「サーバーの組み立て（アダプタの生成・相互配線）は
 * `create-sync-server.ts` のような **1 つの関数に集約する（MUST）**。本番の
 * エントリポイント（`server.ts`）とテストの両方が、この関数を経由して組み立てる」と
 * 定めている。この検査はその MUST のうち**機械で見える部分**を見る。
 *
 * ## 何を見るか（7 つ）
 *
 * 宣言した組（`ASSEMBLY_TARGETS`）ごとに、次を見る。
 *
 *   1. 組み立て関数のファイル（`create-sync-server.ts`）が実在する
 *   2. エントリ（`server.ts`）が実在する
 *   3. エントリが組み立て関数を **import して呼んでいる**
 *   4. エントリに `Bun.serve` が現れない（組み立てが集約されている証拠）
 *
 * **#591 で、組み立て関数が道具ごとの組み立て（`assembly/<道具>.ts`）へ分かれた。** 分けた先は組の
 * `parts` に宣言し、次の 3 つを足して見る（集約の単位が「1 ファイル」から「1 つの組み立て関数とその部品」になった）。
 *
 *   5. 分けた先のファイルが実在する
 *   6. 組み立て関数が分けた先を **import して、宣言した関数を呼んでいる**（呼ばれない部品は配線から落ちている）
 *   7. 分けた先に `new WsAdapter(` と `Bun.serve` が現れない（サーバーを起こすのは組み立て関数 1 か所だけ）
 *
 * 5〜7 は 3・4 と同じ見方（行単位・無状態）を使う。分けた先の**中身**（どう配線したか）は見ない。
 *
 * ## 何を見ていないか — **「足りる」とは言わない**
 *
 * - **テスト側が経由すること**は直接見ていない。poker のサブプロセス起動テストは
 *   `tests/helpers.ts` が `bun run src/server.ts` でサブプロセス起動する形なので、
 *   **エントリの経由を検査すれば、それらのテストも同じ経路を通る**（起動する対象が
 *   同じ `src/server.ts` だからである）。in-process で組み立てる別経路のテスト
 *   （`tests/create-sync-server.substitution.test.ts` の系統）まで機械で縛ってはいない。
 * - **組み立ての中身**（どのアダプタをどう配線したか）は見ていない。それは
 *   差し替えテスト（`docs/adr/0007` の追記が定める MUST）の領分である。
 * - 3 は「import 文にファイル名が出る」「関数名に `(` が続く」という**行単位の見方**で
 *   判定する。行をまたぐ状態は持たない（`audit-log-hygiene.mjs` と同じ方針。手書きの
 *   字句解析は直すたびに別の検出漏れを作った経緯がある）。
 *
 * ## コメント行の扱い — **向きによって非対称にする**
 *
 * 「あること」を求める 3 と、「無いこと」を求める 4 とでは、コメント行を読み飛ばす
 * ことの安全な向きが逆になる。どちらも**赤くなりやすい側**へ倒す。
 *
 * - **3（あること）では、コメント行と分かるものを証拠に数えない。** 実際、このファイルの
 *   初版はコメントを一切読み飛ばさなかったため、`server.ts` の冒頭コメントにある
 *   「`createSyncServer()` が持つ」という**説明文が呼び出しの証拠として通り**、
 *   呼び出し行を実際に消しても緑のままだった（本 PR の破壊検証で発覚）。
 * - **4（無いこと）ではコメント行も読む。** エントリのコメントに `Bun.serve` と
 *   書くと赤くなる。現に両エントリのコメントには出てこない（2026-08-18 実測）。
 *
 * ## コメント判定の機構 — **行頭しか見ない**
 *
 * {@link isEvidenceLine} は行の**先頭の非空白文字**だけを見て、`//` `*` `/*` で
 * 始まる行を落とす。行をまたぐ状態は持たない（手書きの字句解析は、直すたびに別の
 * 検出漏れを作った経緯がある）。
 *
 * したがって**「コメント行を証拠に数えない」とは言えない。** 正確に言えるのは
 * **「行頭にコメントマーカーが来る行だけを落とす」**であり、裏を返せば
 * **行頭にマーカーが来ないものは、コメントであっても一切落とせない。**
 * 件数の問題ではなく機構の帰結なので、形を数え上げても網羅にはならない。
 * 2026-08-18 にプローブで実際に通り抜けることを確かめた例:
 *
 * - **行末コメント**: `const x = 1; // かつては createSyncServer(config) を呼んでいた`
 *   （`/* ... *\/` を行末に置いた形も同じ）。
 *   **import 側でも同型**で、本物の import 行の行末コメントに関数名とモジュール名を
 *   書くと import の証拠として通る。
 * - **行頭にマーカーが無いブロックコメントの本文**: `/*` と `*\/` の間の行が
 *   `*` で始まらない場合（`依存の組み立ては createSyncServer(config) が持つ`
 *   のような素の本文行）。
 * - **別の文字で始まる行に埋め込んだコメント**: `{/* createSyncServer(config) *\/}` など。
 *
 * ## 既知の限界（意図して受け入れる）
 *
 * **緑になる向き**（見落とす側。**すべて「行頭しか見ない」という 1 つの機構から出る**）:
 *
 * - 上に挙げたコメントの各形（行末・`*` 無しの本文・埋め込み）。
 * - 文字列リテラル・テンプレートリテラルの中身（行頭が `const` 等になるため）。
 *
 * **赤になる向き**（余計に落ちる側。安全なので放置する）:
 *
 * - import を複数行に折り返すと 3 の import 側を拾えない。
 * - `*\/ const server = createSyncServer(config);` のように**ブロックコメントを閉じた
 *   あとに実コードが続く行**は、`*` 始まりなのでコメントとして落とす。
 *
 * これらを塞ぐには式レベルの解析が要る。エントリはプロセスの起動だけを持つ短いファイル
 * （2026-08-18 実測で poker-sync 19 行・timer-sync 70 行。#95 S2 で 1 本に統合された）で、上のどれもレビューで
 * 目に入る。**精緻にすると「賢い検査ほど穴が増える」を踏む**と判断し、踏み込まない。
 *
 * ## コメント判定がリポジトリ内に 2 本ある — **片側だけ直さないこと**
 *
 * `scripts/audit-log-hygiene.mjs` の `isCommentLine`（同ファイル内で定義）が
 * もう 1 本である。**挙動は同じではない。**
 *
 * - あちらは `*\/` の後ろに実コードが続く行を**コメント扱いしない**（精緻）。
 *   こちらは落とす（上記「赤になる向き」）。
 * - `/*` で始まる行の扱いが**逆**である。あちらはコメント扱いしない
 *   （`//` か `*` 始まりだけを見る）。こちらはコメント扱いする。
 *
 * 逆になっていること自体は、**求めているものの向きが逆だから**である（あちらは禁止
 * 構文の検出＝落とし過ぎが危険、こちらは証拠の検出＝落とし足りないのが危険）。
 * 1 本化するなら**両方の向きを同時に見て**行うこと。片方の都合で寄せると、もう一方に
 * 穴が空く。#165 PR-2 の時点では、最終段で load-bearing な検査に触るのを避けて分けたままにした。
 *
 * 設計方針: 判定は純粋関数（{@link findAssemblyProblems}）にし、実ファイル I/O は
 * `main()` とその読み込みヘルパ（`readDeclaredSources`）だけに閉じる。
 * 追加依存は禁止のため Node 標準の fs / path のみを使う。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hasZeroScanTargets } from "./lib/scan-targets.mjs";
import { isDirectRun } from "./lib/direct-run.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

/**
 * 検査する組。**同期サーバーは全部ここに並べる。**
 *
 * 片方だけ見る検査は、もう片方が壊れても緑のままになる（#135 が繰り返し踏んだ
 * 「走査対象がハードコードで片側だけ」の形）。実在しない組を宣言したら `main()` が赤にする。
 *
 * **#95 S2 で同期サーバーが 1 本になったので、この表も 1 組になった**
 * （`apps/timer-sync` と `apps/poker-sync` が `apps/tasuki-sync` へ統合された）。
 * 1 組しか無いのは「片側だけ見ている」からではなく、対象が 1 つしか無いからである。
 * 2 本目の同期サーバーが増えたとき、この表に載せ忘れてもここは緑のままになるが、
 * 新しいパッケージ自体は `audit-structure.mjs` の走査対象照合が未宣言として先に落とす。
 */
export const ASSEMBLY_TARGETS = [
  {
    entry: "apps/tasuki-sync/src/server.ts",
    assembler: "apps/tasuki-sync/src/create-sync-server.ts",
    fn: "createSyncServer",
    /**
     * 分けた先（#591）。`file` は組み立て関数が import するファイル、`fns` は組み立て関数が呼ぶ関数。
     * `assembly/` の実体との全単射は `audit-assembly-wiring.test.mjs` が見る（足し忘れは赤）。
     */
    parts: [
      { file: "apps/tasuki-sync/src/assembly/hub.ts", fns: ["assembleHub"] },
      { file: "apps/tasuki-sync/src/assembly/topic.ts", fns: ["createAiBudget", "createTopicResources", "assembleTopic"] },
      { file: "apps/tasuki-sync/src/assembly/roulette.ts", fns: ["assembleRoulette"] },
      { file: "apps/tasuki-sync/src/assembly/agenda.ts", fns: ["assembleAgenda"] },
      { file: "apps/tasuki-sync/src/assembly/checkin.ts", fns: ["assembleCheckin"] },
      { file: "apps/tasuki-sync/src/assembly/track.ts", fns: ["assembleTrack"] },
      { file: "apps/tasuki-sync/src/assembly/dice.ts", fns: ["assembleDice"] },
      { file: "apps/tasuki-sync/src/assembly/vote.ts", fns: ["assembleVote"] },
      { file: "apps/tasuki-sync/src/assembly/amida.ts", fns: ["assembleAmida"] },
      { file: "apps/tasuki-sync/src/assembly/memo.ts", fns: ["assembleMemo"] },
      { file: "apps/tasuki-sync/src/assembly/poker.ts", fns: ["assemblePoker"] },
    ],
  },
];

/** エントリに現れてはならない構文。組み立てがエントリに残っている証拠になる。 */
export const FORBIDDEN_IN_ENTRY = [{ name: "Bun.serve", re: /\bBun\s*\.\s*serve\b/ }];

/** 分けた先に現れてはならない構文（#591）。サーバーを起こす出口は組み立て関数の 1 か所だけにする。 */
export const FORBIDDEN_IN_PARTS = [
  { name: "Bun.serve", re: /\bBun\s*\.\s*serve\b/ },
  { name: "new WsAdapter(", re: /\bnew\s+WsAdapter\s*\(/ },
];

/** 行が import 文か（インデントは無視。行単位・無状態）。 */
function isImportLine(line) {
  return /^\s*import\b/.test(line);
}

/**
 * 「あること」の証拠に数えてよい行か。
 *
 * **行頭にコメントマーカー（`//` `*` `/*`）が来る行だけを落とす。**
 * 「コメント行を落とす」ではない — 行末コメントや `*` の無いブロック本文は
 * 落とせない（ファイル冒頭の「コメント判定の機構」を参照）。
 *
 * 落とし損ねると証拠が増える＝緑になる向きなので、この粗さは限界そのものである。
 * 逆に落とし過ぎたときは証拠が減る＝赤くなる向きで、そちらは安全。
 */
export function isEvidenceLine(line) {
  const t = line.trimStart();
  return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/*"));
}

/**
 * `assemblerSource` の import のうち、`target`（リポジトリ相対）へ解ける指定子から取り込む名前の集合を返す（純粋）。
 *
 * - 複数行に折り返した `import { a,\n b } from "…"` も読む（ソース全体に対する正規表現。コメント行は先に落とす）。
 * - 指定子は `assembler` のあるディレクトリからの相対パスとして解き、`.js` は `.ts` に読み替えて `target` と比べる
 *   （別のディレクトリの同名ファイルは、解いた先が違うので数えない）。
 * - `import type` は名前を数えない（呼べないので証拠にならない）。`as` の別名は元の名前で数える。
 */
export function importedNamesFrom(assemblerSource, assembler, target) {
  const code = assemblerSource
    .split("\n")
    .filter((l) => isEvidenceLine(l))
    .join("\n");
  const names = new Set();
  const re = /\bimport\s+(type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
  for (let m = re.exec(code); m !== null; m = re.exec(code)) {
    const [, isType, list, spec] = m;
    if (!spec.startsWith(".")) continue;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(assembler), spec)).replace(/\.js$/, ".ts");
    if (resolved !== target) continue;
    for (const item of list.split(",")) {
      const t = item.trim();
      if (t === "" || isType || /^type\s/.test(t)) continue;
      names.add(t.split(/\s+as\s+/)[0].trim());
    }
  }
  return names;
}

/**
 * 1 組ぶんの問題を返す（純粋）。問題が無ければ空配列。
 *
 * @param target `{ entry, assembler, fn }`
 * @param sources `Map<相対パス, ソース>`。**実在しないファイルはキーを持たせない。**
 *   （`undefined` を「読めなかった」ではなく「存在しない」として扱う）
 */
export function findAssemblyProblems(target, sources) {
  const { entry, assembler, fn } = target;
  const problems = [];

  if (!sources.has(assembler)) {
    problems.push(`組み立て関数のファイルがありません → ${assembler}（ADR-0004 決定 4）`);
  }

  const { parts = [] } = target;
  const assemblerSource = sources.get(assembler);
  for (const { file, fns } of parts) {
    const partSource = sources.get(file);
    if (partSource === undefined) {
      problems.push(`分けた先のファイルがありません → ${file}（ADR-0004 決定 4・#591）`);
      continue;
    }
    if (assemblerSource !== undefined) {
      const assemblerLines = assemblerSource.split("\n");
      // import は複数行に折り返されていても読み、指定子を組み立て関数からの相対パスとして解いた先が
      // 分けた先のファイルそのものであるものだけを数える（別のディレクトリの同名ファイルは数えない）。
      const importedNames = importedNamesFrom(assemblerSource, assembler, file);
      for (const f of fns) {
        if (!importedNames.has(f)) {
          problems.push(`${assembler} が ${file} から ${f} を import していません（ADR-0004 決定 4・#591）`);
        }
        const called = assemblerLines.some((l) => isEvidenceLine(l) && !isImportLine(l) && l.includes(`${f}(`));
        if (!called) problems.push(`${assembler} が ${f}() を呼んでいません（ADR-0004 決定 4・#591）`);
      }
    }
    for (const { name, re } of FORBIDDEN_IN_PARTS) {
      // 禁止構文はコメント行も読む（見落とすより余計に赤くなるほうが安全な向き）。
      const hit = partSource.split("\n").findIndex((l) => re.test(l));
      if (hit >= 0) {
        problems.push(
          `${file}:${hit + 1} 分けた先に ${name} が現れています。` +
            `サーバーを起こすのは ${path.basename(assembler)} の 1 か所だけです（ADR-0004 決定 4・#591）`,
        );
      }
    }
  }

  const entrySource = sources.get(entry);
  if (entrySource === undefined) {
    problems.push(`エントリがありません → ${entry}（ADR-0004 決定 4）`);
    // エントリが読めない以上、以降の 3 つは判定できない。ここで返す。
    return problems;
  }

  const lines = entrySource.split("\n");
  // 組み立て関数のファイル名（拡張子なし）。import 指定子は `.js` 付き・無しの両方がある。
  const assemblerModule = path.basename(assembler).replace(/\.ts$/, "");

  const imported = lines.some(
    (l) => isEvidenceLine(l) && isImportLine(l) && l.includes(fn) && l.includes(assemblerModule),
  );
  if (!imported) {
    problems.push(
      `${entry} が ${assemblerModule} から ${fn} を import していません（ADR-0004 決定 4）`,
    );
  }

  const called = lines.some(
    (l) => isEvidenceLine(l) && !isImportLine(l) && l.includes(`${fn}(`),
  );
  if (!called) {
    problems.push(`${entry} が ${fn}() を呼んでいません（ADR-0004 決定 4）`);
  }

  for (const { name, re } of FORBIDDEN_IN_ENTRY) {
    // **ここだけはコメント行も読む。** 見落とすより余計に赤くなるほうが安全な向き。
    const hit = lines.findIndex((l) => re.test(l));
    if (hit >= 0) {
      problems.push(
        `${entry}:${hit + 1} エントリに ${name} が現れています。` +
          `組み立ては ${assemblerModule} へ集約してください（ADR-0004 決定 4）`,
      );
    }
  }

  return problems;
}

/** 宣言した全ファイルを読む（実在しないものはキーを作らない）。 */
function readDeclaredSources(targets) {
  const sources = new Map();
  for (const t of targets) {
    for (const rel of [t.entry, t.assembler, ...(t.parts ?? []).map((p) => p.file)]) {
      const abs = path.join(REPO_ROOT, rel);
      if (fs.existsSync(abs)) sources.set(rel, fs.readFileSync(abs, "utf8"));
    }
  }
  return sources;
}

function main() {
  // 走査対象が 0 件なら赤（ADR-0014 決定 8。判定は共有モジュールへ寄せる）。
  // 宣言を空にして緑にする経路を最初に塞ぐ。
  //
  // **ここで宣言の件数を渡してよい理由**: 宣言の各要素が指すファイルの実在は
  // `findAssemblyProblems` が 1 組ずつ見て、無ければ赤にする（破壊検証 D-4 で確認済み）。
  // 「宣言の行数は減らないのに走査だけ静かに空になる」経路が別に塞がれているので、
  // ここは宣言そのものが空になる経路だけを見ればよい。
  if (hasZeroScanTargets(ASSEMBLY_TARGETS.length)) {
    console.error("[audit-assembly-wiring] 検査する組が 0 件です（検査が空振りします）");
    process.exitCode = 1;
    return;
  }

  const sources = readDeclaredSources(ASSEMBLY_TARGETS);
  // 走査量は成否によらず必ず出す（#135 D5）。何を見たかが赤の根拠になる。
  console.log(
    `[audit-assembly-wiring] 走査対象: ${ASSEMBLY_TARGETS.length} 組 / ${sources.size} ファイル`,
  );

  const problems = ASSEMBLY_TARGETS.flatMap((t) => findAssemblyProblems(t, sources));
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    console.error(`\n${problems.length} 件の問題があります`);
    process.exitCode = 1;
    return;
  }
  console.log("組み立ての集約 OK");
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
