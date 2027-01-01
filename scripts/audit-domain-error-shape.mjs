#!/usr/bin/env node
/**
 * ドメインエラー型の形を見る検査（`docs/adr/0016` 決定 2 項目 3 が #72 E2 へ割り当てた機械検査）。
 *
 * ADR-0016 決定 2 項目 3 は「エラー値は**判別子と機械可読な詳細だけ**を持ち、表示文言は
 * 別モジュール（`error-messages.ts`）が担う」と定めている。この検査はその規範のうち
 * **機械で見える部分**、すなわち**ドメインエラー型の宣言に `message` フィールドが現れない**
 * ことだけを見る。ADR-0016 の逐語（`docs/adr/0016-core-domain-representation.md`）:
 *
 * > 項目 3 の検査は E2 が置く（`packages/poker-core` のドメインエラー型（`RoundError`
 * > `RoomError`）に `message` フィールドが 0 件。WS プロトコルの `ProtocolError` や
 * > `ServerMessage` の `message` は対象外）。
 *
 * 型システムはこれを守り切らない。`RoundError` の**合併の一部メンバーへ任意フィールドとして**
 * `message?:` を足すと、既存の構築箇所はどのメンバーにも適合するのでコンパイルは通り、
 * 文言関数は `code` しか見ないので既存テストも緑のままである（本 PR の破壊検証で確認済み）。
 * 全メンバーへ必須フィールドとして足した場合は構築箇所で型検査が落ちる。
 * **通ってしまう書き方がある**以上、機械検査が要る。
 *
 * ## 何を見るか
 *
 * 宣言した組（{@link DOMAIN_ERROR_TARGETS}）ごとに、次を見る。
 *
 *   1. 宣言したファイルが実在する
 *   2. そのファイルに `export type <名前>` / `export interface <名前>` の宣言が実在する
 *      （改名・削除で検査が静かに空振りするのを防ぐ）
 *   3. その**宣言の範囲**（下記「範囲の決め方」）に禁止フィールド（{@link FORBIDDEN_FIELDS}）が
 *      現れない
 *
 * あわせて、**宣言の漏れ**を見る（#856）。`packages/*-core/src` で名前が `Error` で終わる
 * `type`・`interface`・`class` の宣言を集め、{@link DOMAIN_ERROR_TARGETS} か、理由つきの除外
 * {@link NOT_DOMAIN_ERRORS} のどちらかに在ることを求める。宣言した型が合併なら、並んでいる型の名前も宣言に在ることを求める
 * （timer-core の `EmptyName` のように、名前が `Error` で終わらないメンバーのため）。
 *
 * ## 何を見ていないか — **「足りる」とは言わない**
 *
 * - **フィールドを見るのは宣言した型だけである。** 範囲を読むのは {@link DOMAIN_ERROR_TARGETS} が名指しした
 *   ファイルと型に限られる。**WS プロトコルの `ProtocolError`（`packages/poker-core/src/protocol.ts`）や
 *   `ServerMessage` は宣言に入れていないので、フィールドを見ない。** これらは `message` を
 *   正しく持っており、巻き込めば誤検出になる（ADR-0016 の逐語がそう限定している）。
 *   `packages/poker-core/src/error-messages.ts`（文言生成関数）も同じ理由で対象外である。
 * - **名前が `Error` で終わらず、宣言した合併にも並ばない型の漏れ**は見つからない。`packages/*-core` の外の型も集めない。
 * - **漏れを探すときに集まらない書き方**: `enum`、`export default` の付いた宣言、`export type { X as YError }` の別名、
 *   同じ行の 2 つ目の宣言、名前と `{` の間にコメントを挟んだ宣言。
 *   合併のメンバーでは、交差（`Foo & { … }`）・括弧つき・`N.Foo`。いまの core には無い。
 * - **文言が実際にどこで作られているか**は見ていない。「エラー型が文言を持たない」ことしか
 *   見ないので、たとえばハンドラが `code` を無視して即席の文字列を組み立てても緑になる。
 *   そちらは文言の特性テスト（`apps/tasuki-sync/test/poker/error-messages.characterization.test.ts`）の領分である。
 * - **型の外に置いた文言**（`error-messages.ts` の `switch`）は規範どおりなので、当然見ない。
 * - **`export` の有無は見ていない。** 非公開の宣言も同じ規範に服する（ADR-0016 決定 2 項目 3 は
 *   公開かどうかを条件にしていない）。その代わり、**同名の宣言がファイル内に複数ある場合は
 *   最初に現れたものだけ**を読む。走査対象はファイルと型名で明示宣言しているため、
 *   同名の別宣言を作らない限り問題にならない。
 *
 * ## 範囲の決め方 — **宣言の 1 個ぶんだけを読む**
 *
 * 型宣言の開始行から、次の規則で終端行まで（両端を含む）を範囲とする。
 * 中括弧の深さ（`{` と `}` の個数の差の累計）だけを持つ。
 *
 * - `interface` 始まり: **深さが 0 に戻り、かつその行に `}` を含む**最初の行で終える。
 * - `type` 始まり: **深さが 0 で、かつ行の末尾が `;`** である最初の行で終える。
 *
 * 分けているのは、この 2 つを 1 つの規則にまとめると実物で壊れるからである。
 * 「深さ 0 かつ末尾が `}`」で終えると `RoundError` の合併型が 1 メンバー目で切れる
 * （`  | { code: 'not-voting'; op: ... }` が終端に見える）。実物 4 形すべてで確かめた:
 * 1 行の `type`（`RoomError`）、複数行の合併 `type`（`RoundError`）、
 * 複数行の `interface`（timer-core の合併メンバー）、名前の合併 `type`（timer-core の `DomainError`）。
 *
 * 終端が見つからないまま EOF に達したら**問題として報告する**（黙って全文を読まない）。
 *
 * ## 禁止フィールドの見つけ方 — **行に名前が現れる書き方だけを拾う**
 *
 * {@link fieldRegExp} が返す正規表現は `message:` `message?:` `'message':` `"message":` を拾う。
 * **「`message` フィールドをすべて拾う」とも「この 4 形だけを拾う」とも言えない。**
 * 語境界で見るので `'send-message': ...` のようなハイフン付きキーにも当たる（過剰検出＝安全側）。
 * 拾えないと分かっているもの:
 *
 * - **計算キー**（`[FIELD_NAME]: string` のように変数経由で書いたもの）。名前が行に現れない。
 * - **複数形・別名・複合語**（`messages` `msg` `errorMessage` など）。`\bmessage\b` は
 *   前後に語構成文字が続くと一致しない（`messages` は `s` が、`errorMessage` は `r` が
 *   語境界を潰す。2026-08-18 にプローブで両方とも不一致になることを確認）。
 *   ADR-0016 の逐語が名指ししているのは `message` なので、それに合わせている。
 * - **別ファイルに置いた型を合併しただけの場合**。合併先の型を宣言に足さない限り読まない
 *   （だから timer-core は合併の `DomainError` ではなく**メンバーを個別に宣言**している）。
 *
 * ## コメント行の扱い — **読み飛ばさない**
 *
 * これは「**無いこと**」を求める検査なので、読み飛ばすと緑に倒れる。
 * `audit-assembly-wiring.mjs` の `FORBIDDEN_IN_ENTRY` と同じ向きに倒し、
 * **範囲内のコメント行も読む**。宣言の中に `message:` と書いたコメントを置くと赤くなる。
 * **「範囲内にコメントは置けない」ではない** — 2026-08-18 の実測（#95 S3 で `Unauthorized` を
 * 落としたあと 2026-09-09 に再測）では、timer-core の入力長の上限超過の型の `field` に付いた
 * doc コメント 1 行が範囲内にあり、`message:` を含まないので緑のままだった。
 * その型は #91 PR 3 でお題ごと落としたので、2026-09-25 の再測（対象の宣言を目で全件確認）では
 * 範囲内のコメントは 0 行である。**置いてよいが、置けば読まれる。**
 * 宣言の**手前**にある doc コメントは範囲外（範囲は `export` の行から始まる）。
 *
 * ## 既知の限界（意図して受け入れる）
 *
 * **緑になる向き**（見落とす側）: 上記「拾えないと分かっているもの」の 3 形。
 * **赤になる向き**（余計に落ちる側。安全なので放置する）: 範囲内のコメント・文字列リテラルに
 * `message:` と書いた場合。ブロックコメントやテンプレート文字列の中で、行頭に `type XError =` がある場合（漏れとして報告される）。
 *
 * これらを塞ぐには TypeScript の構文解析器が要る（追加依存は禁止）。対象は少数の短い型宣言で、
 * どれもレビューで目に入る。**精緻にすると「賢い検査ほど穴が増える」を踏む**と判断し、踏み込まない。
 *
 * 設計方針: 判定は純粋関数（{@link findDomainErrorProblems} / {@link findUndeclaredErrorProblems} ほか）にし、
 * 実ファイル I/O は `main()` とその読み込みヘルパ（`readSources`）だけに閉じる。
 * 追加依存は禁止のため Node 標準の fs / path のみを使う。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hasZeroScanTargets, listRepoFiles } from "./lib/scan-targets.mjs";
import { isDirectRun } from "./lib/direct-run.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

/**
 * 検査するドメインエラー型。**core パッケージは両方ここに並べる。**
 *
 * poker-core だけを見る形にしない。片方だけ見る検査は、もう片方が壊れても緑のままになる
 * （#135 が繰り返し踏んだ「走査対象がハードコードで片側だけ」の形）。ADR-0016 決定 2 は
 * poker / timer の**両方**に同じ規範を課しており、項目 3 の表で timer は「準拠」と
 * 記録されている。準拠している側を宣言に入れておけば、後から崩れたときに落ちる。
 *
 * timer-core は合併の `DomainError` ではなく**メンバーの interface を個別に**並べる。
 * 合併の別名だけを見てもフィールドは 1 つも読めない（名前が並んでいるだけ）。
 * 実在しない型・ファイルを宣言したら `findDomainErrorProblems` が赤にする。
 */
export const DOMAIN_ERROR_TARGETS = [
  // poker-core（ADR-0016 決定 2 項目 3 が名指しした 2 型のうち、いま残っている 1 つ）
  { file: "packages/poker-core/src/round.ts", type: "RoundError" },
  // 同じ poker-core で、後から足された 2 型（#856 まで宣言から漏れていた）
  { file: "packages/poker-core/src/card-game.ts", type: "GameError" },
  { file: "packages/poker-core/src/estimate-log.ts", type: "EstimateLogError" },
  // ⚠ `RoomError`（表示名の規約が返していた型）は **#95 S5b で消えた** —— 規約ごと
  // `@tasuki/room-core` へ寄せたためである（上限 24 と timer の 40 の統合）。
  // **宣言から落とすのが正しい対応**で、実在しないファイルを残すと検査自体が赤くなる。
  // roulette-core（#94）。判別子 `code` だけを持つ
  { file: "packages/roulette-core/src/errors.ts", type: "RouletteError" },
  // agenda-core（#429）。判別子 `code` だけを持つ
  { file: "packages/agenda-core/src/errors.ts", type: "AgendaError" },
  // checkin-core（#406）。判別子 `code` だけを持つ
  { file: "packages/checkin-core/src/errors.ts", type: "CheckinError" },
  // track-core（#476）。判別子 `code` だけを持つ
  { file: "packages/track-core/src/errors.ts", type: "TrackError" },
  // dice-core（#725）。判別子 `code` だけを持つ
  { file: "packages/dice-core/src/errors.ts", type: "DiceError" },
  // vote-core（#573）。判別子 `code` だけを持つ
  { file: "packages/vote-core/src/errors.ts", type: "VoteError" },
  // amida-core（#735）。判別子 `code` だけを持つ
  { file: "packages/amida-core/src/errors.ts", type: "AmidaError" },
  // memo-core（#956）。判別子 `code` だけを持つ
  { file: "packages/memo-core/src/errors.ts", type: "MemoError" },
  // room-core（#364）。名簿を変える関数の失敗。判別子 `code` だけを持つ
  { file: "packages/room-core/src/room.ts", type: "RoomError" },
  // topic-core（#91）。AI へ渡す材料の検証の失敗。判別子 `kind` と、許可リストの外だった項目の名前だけを持つ
  { file: "packages/topic-core/src/prompt.ts", type: "TopicPromptInputError" },
  // timer-core（`DomainError` の合併メンバー。フィールドを持つのはこちら）
  { file: "packages/timer-core/src/errors.ts", type: "EmptyName" },
  { file: "packages/timer-core/src/errors.ts", type: "DuplicateName" },
  { file: "packages/timer-core/src/errors.ts", type: "MemberLimitExceeded" },
  { file: "packages/timer-core/src/errors.ts", type: "BelowMinMembers" },
  { file: "packages/timer-core/src/errors.ts", type: "EmptyRotation" },
  { file: "packages/timer-core/src/errors.ts", type: "PhaseConflict" },
  { file: "packages/timer-core/src/errors.ts", type: "InvalidInterval" },
  { file: "packages/timer-core/src/errors.ts", type: "InvalidIndex" },
  { file: "packages/timer-core/src/errors.ts", type: "OnBreak" },
  { file: "packages/timer-core/src/errors.ts", type: "NotOnBreak" },
  { file: "packages/timer-core/src/errors.ts", type: "AgentWaiting" },
  { file: "packages/timer-core/src/errors.ts", type: "NotAgentWaiting" },
  { file: "packages/timer-core/src/errors.ts", type: "ExtensionNotAllowed" },
  { file: "packages/timer-core/src/errors.ts", type: "ExtensionLimitReached" },
  { file: "packages/timer-core/src/errors.ts", type: "ExtensionTurnChanged" },
  { file: "packages/timer-core/src/errors.ts", type: "RestartNotAllowed" },
  // ⚠ 入力長の上限超過の型は #91 PR 3 でお題ごと落とした（宣言からも落とす。
  // 実在しない型を残すと検査自体が赤くなる）。
  { file: "packages/timer-core/src/errors.ts", type: "DomainError" },
];

/**
 * 名前は `Error` で終わるが、ドメインエラー型ではないもの。**理由を必ず書く。**
 *
 * ここへ足すと `message` を持っても検出されなくなる。赤を消すために足さない。
 */
export const NOT_DOMAIN_ERRORS = [
  {
    file: "packages/poker-core/src/protocol.ts",
    type: "ProtocolError",
    reason: "WS プロトコルの型で、message を持つのが正しい（ADR-0016 が対象外と定めた）",
  },
  {
    file: "packages/topic-core/src/validate.ts",
    type: "TopicDraftError",
    reason: "valibot の issues の配列に名前を付けただけで、自分のフィールドを持たない",
  },
];

/** 漏れを探す置き場。git の pathspec の `*` は `/` を跨ぐので、入れ子も拾う。 */
const CORE_SOURCE_PATTERNS = ["packages/*-core/src/*.ts"];

/**
 * ドメインエラー型の宣言に現れてはならないフィールド。
 *
 * 表示文言をエラー値に持たせた証拠になる（ADR-0016 決定 2 項目 3）。
 */
export const FORBIDDEN_FIELDS = ["message"];

/** `message:` `message?:` `'message':` `"message":` の 4 形を拾う（それ以外は拾えない）。 */
function fieldRegExp(name) {
  return new RegExp(`["']?\\b${name}\\b["']?\\s*\\??\\s*:`);
}

/**
 * ソースから型宣言 1 個ぶんの範囲を切り出す（純粋）。
 *
 * @param source ファイル全文
 * @param typeName 型の名前
 * @returns `{ startLine, endLine, lines }`（1 始まりの行番号）。宣言が無ければ `null`、
 *   宣言はあるが終端に達しなければ `{ startLine, endLine: null, lines }`。
 */
export function findDeclarationSpan(source, typeName) {
  const lines = source.split("\n");
  // `export` は任意にする。ADR-0016 決定 2 項目 3 は「ドメインエラーは判別子と機械可読な
  // 詳細のみを持つ」と定めており、**公開されているかどうかを条件にしていない**。
  // #168 Task 1 で timer-core の合併メンバーが非公開になったとき、`export` 必須の
  // 正規表現では「宣言が見つかりません」に落ちて検査が空振りした（実測）。
  const startRe = new RegExp(`^\\s*(?:export\\s+)?(type|interface)\\s+${typeName}\\b`);

  let start = -1;
  let kind = null;
  for (let i = 0; i < lines.length; i++) {
    const m = startRe.exec(lines[i] ?? "");
    if (m) {
      start = i;
      kind = m[1];
      break;
    }
  }
  if (start < 0) return null;

  let depth = 0;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const opens = (line.match(/\{/g) ?? []).length;
    const closes = (line.match(/\}/g) ?? []).length;
    depth += opens - closes;

    const ended =
      kind === "interface"
        ? depth === 0 && closes > 0
        : depth === 0 && line.trimEnd().endsWith(";");
    if (ended) {
      return { startLine: start + 1, endLine: i + 1, lines: lines.slice(start, i + 1) };
    }
  }
  return { startLine: start + 1, endLine: null, lines: lines.slice(start) };
}

/**
 * 1 組ぶんの問題を返す（純粋）。問題が無ければ空配列。
 *
 * @param target `{ file, type }`
 * @param sources `Map<相対パス, ソース>`。**実在しないファイルはキーを持たせない。**
 *   （`undefined` を「読めなかった」ではなく「存在しない」として扱う）
 */
export function findDomainErrorProblems(target, sources) {
  const { file, type } = target;
  const source = sources.get(file);
  if (source === undefined) {
    return [`宣言にあるが実在しない: ${file}（ADR-0016 決定 2 項目 3）`];
  }

  const span = findDeclarationSpan(source, type);
  if (span === null) {
    return [
      `${file} に ${type} の型宣言が見つかりません（改名・削除で検査が空振りします。ADR-0016 決定 2 項目 3）`,
    ];
  }
  if (span.endLine === null) {
    return [
      `${file}:${span.startLine} ${type} の宣言の終端が見つかりません（検査の範囲を決められません）`,
    ];
  }

  const problems = [];
  for (const name of FORBIDDEN_FIELDS) {
    const re = fieldRegExp(name);
    span.lines.forEach((line, offset) => {
      if (re.test(line)) {
        problems.push(
          `${file}:${span.startLine + offset} ドメインエラー型 ${type} に ${name} フィールドがあります。` +
            `文言は error-messages.ts が持ちます（ADR-0016 決定 2 項目 3）`,
        );
      }
    });
  }
  return problems;
}

/** 漏れを探すファイルか（純粋）。pathspec の `*` が `/` を跨いで拾う余計なものと、テストを落とす。 */
export function isCoreSource(file) {
  return /^packages\/[^/]+-core\/src\/.+\.ts$/.test(file) && !file.endsWith(".test.ts");
}

/** 型・クラスの宣言の行。取り込みの並びの `type X,` と分けるため、名前の直後の字まで見る。 */
function declarationRegExp(namePattern) {
  return new RegExp(
    `^\\s*(?:export\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(?:type|interface|class)\\s+(${namePattern})\\s*(?:[=<{]|extends\\b|implements\\b)`,
    "gm",
  );
}

/**
 * 名前が `Error` で終わる型・クラスの宣言の名前を、現れた順に返す（純粋）。
 *
 * 名前の直後に `=` `<` `{` `extends` `implements` が来るものだけを宣言とみなす。取り込みの並びの
 * `type GameError,` を拾わないため。
 */
export function findErrorTypeNames(source) {
  return [...source.matchAll(declarationRegExp("\\w*Error"))].map((m) => m[1]);
}

/**
 * `type` の宣言の行から、合併に並ぶ型の名前を返す（純粋）。オブジェクトの中・文字列・コメントは見ない。
 *
 * @param lines {@link findDeclarationSpan} が返す `lines`
 */
export function findUnionMemberNames(lines) {
  if (!/^\s*(?:export\s+)?type\s/.test(lines[0] ?? "")) return [];
  let body = lines.join("\n").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  // 内側の中括弧から順に消す（入れ子の中の合併を拾わないため）
  while (/\{[^{}]*\}/.test(body)) body = body.replace(/\{[^{}]*\}/g, "");
  // 宣言側の型引数の既定値（`<C = Code>`）の `=` を飛ばし、山括弧の外の最初の `=` から後ろを読む
  let depth = 0;
  let start = 0;
  for (; start < body.length; start++) {
    if (body[start] === "<") depth++;
    else if (body[start] === ">") depth--;
    else if (body[start] === "=" && depth === 0) break;
  }
  return body
    .slice(start + 1)
    .split("|")
    .map((s) => /^([A-Z]\w*)(?:<|$)/.exec(s.replace(";", "").trim())?.[1])
    .filter((name) => name !== undefined);
}

/**
 * 宣言にも除外にも無い型と、腐った除外を返す（純粋）。問題が無ければ空配列。
 *
 * @param sources 漏れを探す全ファイルの `Map<相対パス, ソース>`
 */
export function findUndeclaredErrorProblems(sources, targets, exclusions) {
  const key = (e) => `${e.file} の ${e.type}`;
  const found = new Set(
    [...sources].flatMap(([file, source]) => findErrorTypeNames(source).map((type) => key({ file, type }))),
  );
  const declared = new Set(targets.map(key));
  const excluded = new Set(exclusions.map(key));

  const problems = [];
  for (const k of found) {
    if (declared.has(k) || excluded.has(k)) continue;
    problems.push(
      `${k} が DOMAIN_ERROR_TARGETS にありません。ドメインエラー型なら宣言へ足し、` +
        `違うなら理由を書いて NOT_DOMAIN_ERRORS へ足します。この監査は class のフィールドを` +
        `読めないので、ドメインエラーなら type か interface で書きます（ADR-0016 決定 2 項目 3）`,
    );
  }
  for (const t of targets) {
    // 走査の置き場が狭まると、狭まった先の漏れが黙って見えなくなる
    if (t.type.endsWith("Error") && !found.has(key(t))) {
      problems.push(`宣言した型が、漏れを探すために集めた範囲にありません: ${key(t)}`);
    }
    const source = sources.get(t.file);
    const span = source === undefined ? null : findDeclarationSpan(source, t.type);
    if (span === null || span.endLine === null) continue;
    for (const name of findUnionMemberNames(span.lines)) {
      // このファイルで宣言された型なら置き場も合わせる。取り込んだ型は名前だけで見る
      const isLocal = declarationRegExp(name).test(source);
      const ok = isLocal ? declared.has(key({ file: t.file, type: name })) : targets.some((o) => o.type === name);
      if (!ok) {
        problems.push(`${key(t)} の合併にある ${name} が DOMAIN_ERROR_TARGETS にありません（ADR-0016 決定 2 項目 3）`);
      }
    }
  }
  for (const e of exclusions) {
    if (!found.has(key(e))) problems.push(`除外にあるが実在しない: ${key(e)}`);
    if (e.reason.trim() === "") problems.push(`除外に理由がありません: ${key(e)}`);
    if (declared.has(key(e))) problems.push(`宣言と除外の両方にあります: ${key(e)}`);
  }
  return problems;
}

/** ファイルを読む（実在しないものはキーを作らない）。 */
function readSources(files) {
  const sources = new Map();
  for (const file of new Set(files)) {
    const abs = path.join(REPO_ROOT, file);
    if (fs.existsSync(abs)) sources.set(file, fs.readFileSync(abs, "utf8"));
  }
  return sources;
}

function main() {
  // 走査対象が 0 件なら赤（ADR-0014 決定 8。判定は共有モジュールへ寄せる）。
  // 宣言を空にして緑にする経路を最初に塞ぐ。
  //
  // **ここで宣言の件数を渡してよい理由**: 宣言の各要素が指すファイルと型の実在は
  // `findDomainErrorProblems` が 1 組ずつ見て、無ければ赤にする。「宣言の行数は減らないのに
  // 走査だけ静かに空になる」経路が別に塞がれているので、ここは宣言そのものが
  // 空になる経路だけを見ればよい。
  if (hasZeroScanTargets(DOMAIN_ERROR_TARGETS.length)) {
    console.error("[audit-domain-error-shape] 検査する型が 0 件です（検査が空振りします）");
    process.exitCode = 1;
    return;
  }

  const coreSources = readSources(listRepoFiles(REPO_ROOT, CORE_SOURCE_PATTERNS).filter(isCoreSource));
  if (hasZeroScanTargets(coreSources.size)) {
    console.error("[audit-domain-error-shape] core のソースが 0 件です（宣言の漏れの照合が空振りします）");
    process.exitCode = 1;
    return;
  }

  const sources = readSources(DOMAIN_ERROR_TARGETS.map((t) => t.file));
  // 走査量は成否によらず必ず出す（#135 D5）。何を見たかが赤の根拠になる。
  console.log(
    `[audit-domain-error-shape] 走査対象: ${DOMAIN_ERROR_TARGETS.length} 型 / ${sources.size} ファイル`,
  );
  console.log(`  宣言の漏れを探した core のソース: ${coreSources.size} ファイル・除外 ${NOT_DOMAIN_ERRORS.length} 型`);

  const problems = DOMAIN_ERROR_TARGETS.flatMap((t) => findDomainErrorProblems(t, sources));
  problems.push(...findUndeclaredErrorProblems(coreSources, DOMAIN_ERROR_TARGETS, NOT_DOMAIN_ERRORS));
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    console.error(`\n${problems.length} 件の問題があります`);
    process.exitCode = 1;
    return;
  }
  console.log("ドメインエラー型の形 OK");
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
