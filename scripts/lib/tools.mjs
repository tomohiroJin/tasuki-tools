import fs from "node:fs";
import path from "node:path";

/**
 * 道具の一覧の正本（同期サーバーの `tool-id.ts`）から、監査が宣言に使う道具のパッケージ名を導く（#856 の D8）。
 *
 * **これは宣言の側である。** 実体（workspace・`vite.config.ts` の実在）からは導かないので、各監査は
 * これまでどおり `diffTargets` で実体と照合する（`docs/adr/0014` 決定 1）。一覧にだけ在る道具も、
 * パッケージだけが在って一覧に無い道具も、照合が赤にする。
 *
 * TypeScript は実行せず、字で読む。**読めない形は、空や一部を返さずに投げる**（黙って返すと、
 * 監査の走査対象が静かに減る）。
 */

/** 道具の一覧の正本（リポジトリ相対）。 */
export const TOOL_ID_SOURCE = "apps/tasuki-sync/src/application/tool-id.ts";

/** 道具ではないもの（ハブの接続。値は `null`）の定数名。 */
const HUB_CONST = "TOOL_HUB";
/** 一覧の配列の名前。 */
const LIST_CONST = "TOOL_IDS";

/** コメント（文字列の中の `//` は残すため、文字列も一緒に拾う）。 */
const COMMENT_OR_STRING = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g;

/** `TOOL_*` の宣言の頭。ここに当たったものは、すべて下の 3 つの形のどれかで読めなければならない。 */
const DECLARATION_HEAD = /\b(?:const|let|var)\s+(TOOL_\w*)/g;

const TOOL_DECLARATION = /^export const TOOL_\w+ = "([a-z][a-z0-9-]*)";/;
const HUB_DECLARATION = /^export const TOOL_HUB(?:: [^=;]+)? = null;/;
const LIST_DECLARATION = /^export const TOOL_IDS = \[([^\]]*)\] as const;/;

function unreadable(detail) {
  return new Error(`道具の一覧（${TOOL_ID_SOURCE}）を読めません: ${detail}（読み方は scripts/lib/tools.mjs）`);
}

/**
 * `tool-id.ts` のソースから、道具の ID を `TOOL_IDS` の並び順で返す（純粋）。
 *
 * 投げるもの: 読めない形の宣言・0 件・定数と配列の過不足・重複（定数名・綴り・配列の要素）・未知の定数名。
 *
 * @param {string} source
 * @returns {string[]}
 */
export function parseToolIds(source) {
  const code = source.replace(COMMENT_OR_STRING, (m) => (m.startsWith("/") ? " " : m));
  const idOf = new Map();
  let entries = null;
  for (const head of code.matchAll(DECLARATION_HEAD)) {
    const name = head[1];
    // 宣言の頭から読む。`export` の無い宣言は、ほかから取り込めないので読めない形に数える
    const statement = code.slice(code.lastIndexOf("\n", head.index) + 1).trimStart();
    if (name === HUB_CONST) {
      if (!HUB_DECLARATION.test(statement)) throw unreadable(`${name} の宣言の形が違います`);
    } else if (name === LIST_CONST) {
      const list = LIST_DECLARATION.exec(statement);
      if (list === null) throw unreadable(`${name} の宣言の形が違います`);
      if (entries !== null) throw unreadable(`${name} の宣言が 2 つあります`);
      const body = list[1].trim().replace(/,$/, "");
      entries = body === "" ? [] : body.split(",").map((e) => e.trim());
    } else {
      const tool = TOOL_DECLARATION.exec(statement);
      if (tool === null || !statement.startsWith(`export const ${name} `)) throw unreadable(`${name} の宣言の形が違います`);
      if (idOf.has(name)) throw unreadable(`${name} の宣言が 2 つあります`);
      if ([...idOf.values()].includes(tool[1])) throw unreadable(`綴り "${tool[1]}" の定数が 2 つあります`);
      idOf.set(name, tool[1]);
    }
  }
  if (entries === null) throw unreadable(`${LIST_CONST} の宣言がありません`);
  if (idOf.size === 0) throw unreadable("道具の定数が 0 件です");

  const unknown = entries.filter((e) => !idOf.has(e));
  if (unknown.length > 0) throw unreadable(`${LIST_CONST} に、道具の定数でないものがあります: ${unknown.map((e) => e || "（空）").join(" / ")}`);
  if (new Set(entries).size !== entries.length) throw unreadable(`${LIST_CONST} に同じ定数が 2 回あります`);
  const unlisted = [...idOf.keys()].filter((name) => !entries.includes(name));
  if (unlisted.length > 0) throw unreadable(`${LIST_CONST} に入っていない定数があります: ${unlisted.join(" / ")}`);
  return entries.map((e) => idOf.get(e));
}

/** 正本のファイルを読んで、道具の ID を並び順のまま返す。 */
export function readToolIds(repoRoot) {
  return parseToolIds(fs.readFileSync(path.join(repoRoot, TOOL_ID_SOURCE), "utf8"));
}

/** 道具の画面のパッケージ（リポジトリ相対）。 */
export function webPackageOf(id) {
  return `apps/${id}-web`;
}

/** 道具のドメインのパッケージ（リポジトリ相対）。 */
export function corePackageOf(id) {
  return `packages/${id}-core`;
}

/**
 * 道具ごとの宣言を作る。多くの道具に共通の値（`base`）に、道具だけの例外（`exceptions`。道具名 → 違うところ）を重ねる。
 *
 * **例外の表に一覧に無い道具名があれば投げる。** 道具を消した・綴りを変えたときに、例外だけが残って
 * 効かなくなるのを防ぐ。
 *
 * @template T
 * @param {readonly string[]} toolIds
 * @param {T} base
 * @param {Record<string, Partial<T>>} exceptions
 * @returns {{ id: string, value: T }[]}
 */
export function withToolExceptions(toolIds, base, exceptions) {
  const unknown = Object.keys(exceptions).filter((id) => !toolIds.includes(id));
  if (unknown.length > 0) {
    throw new Error(`道具の例外の表に、一覧（${TOOL_ID_SOURCE}）に無い道具があります: ${unknown.join(" / ")}`);
  }
  return toolIds.map((id) => ({ id, value: { ...base, ...exceptions[id] } }));
}
