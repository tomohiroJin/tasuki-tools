#!/usr/bin/env node
/**
 * ADR の索引（一覧・主題別の地図・追記の索引）が、ADR の実体と合っているかを見る検査（#723・docs/adr/0030 決定 2）。
 *
 *   node scripts/audit-adr-index.mjs
 *
 * 索引は手で書く。#723 の前は、一覧が実体とずれたまま気づかれなかった（範囲の数・追記のステータスの漏れ・題のずれ）。
 * 追記の索引も、ADR に追記を足して索引に足し忘れると黙ってずれる。そこを機械で照合する。
 *
 * ## 何を見るか
 *
 * A. **一覧と ADR のファイルの 1 対 1**（置き場ごと。置き場は下の `ADR_DIRS`）
 *    1. 置き場の `NNNN-….md`（追跡下）と、その置き場の `README.md` の一覧の表の行が 1 対 1
 *       （行の無い ADR・ADR の無い行・行の番号とリンク先の番号の食い違い・同じ ADR の行の重複）
 *    2. 一覧の題が、ADR の H1（`# ADR-NNNN: 題`）の題と一致する。H1 の番号がファイル名の番号と一致する
 *    3. 一覧のステータスの語が、ADR の冒頭の「ステータス」の行の語と一致する（比べ方は `parseStatus`）
 *    4. `docs/adr/README.md` の「主題別の地図」に、`docs/adr/` の全 ADR が 1 回以上出る
 * B. **追記の索引（`docs/adr/addenda.md`）と ADR の見出しの 1 対 1**（`docs/adr/` だけ）
 *    1. ADR の追記の見出し（型は `isAddendumHeading`）が、索引のその ADR の節に、その見出しを指す行として 1 つある
 *    2. 索引の行が指す見出しが ADR に在り、行の字がその見出しの字と同じ（アンカーを別の見出しへ向けたら赤）
 *    3. 索引の行が、リンク先の ADR の節に置かれている
 *    4. 索引の節（`## NNNN 題`）の番号が実在の ADR で、題が H1 と一致する
 * C. **走査対象**
 *    1. 置き場の宣言（`ADR_DIRS`）と、追跡下の `docs/…/adr/` の実体が一致する（新しい置き場が黙って対象外にならない）
 *    2. 置き場の中のファイルが、ADR（`NNNN-….md`）か、宣言した索引のファイルのどちらかである
 *    3. 置き場ごとの ADR・一覧の行・地図のリンク・追記の見出し・索引の行が、どれも 0 件でない
 *
 * ## 何を見ていないか
 *
 * - **「本文の中:」の箇条（見出しになっていない追記・改定・訂正・撤回）は照合しない。** 手で拾ったもので、機械では拾えない。
 *   `addenda.md` の、行頭のリンクで始まらない箇条は読み飛ばす
 * - **一覧の備考の中身**（どの追記が自分のステータスを持つか・どの決定が置き換わったか）
 * - **ステータスの括弧書き**（日付・誰が採択したか）と、**追記のステータス**
 * - **主題別の地図の分け方の妥当性**（どの主題に置くか）。見るのは「どこかに 1 回出ること」だけ
 * - **索引の行の要旨**（` — ` の後ろ）と、行の並び・字下げ
 * - **`docs/timer/adr/`・`docs/poker/adr/` の追記。** この 2 つには追記の索引が無く、追記の所在は一覧の備考に手で書いている
 * - **`#####` 以下の見出しと、型に入らない見出しの追記。** 型に入らない見出しを索引に載せるのは認める（指す先が在ることは見る）
 * - **ADR の本文の作法**（追記のみ・改定節つきの訂正）。`docs/adr/0002` が定め、レビューで見る
 * - **リンク先のファイルの実在。** `scripts/check-links.mjs` の役目（ここでは ADR のファイル名との一致として現れる）
 *
 * 設計方針: 判定は純粋関数（文字列を受けて違反の配列を返す）、実 I/O と `process.exitCode` は `main()` の薄い配線だけに置く。追加依存は禁止。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listTrackedFiles, diffTargets, hasTargetDrift, formatTargetDiff, findEmptyScanDimensions } from "./lib/scan-targets.mjs";
import { isDirectRun } from "./lib/direct-run.mjs";
import { listHeadings, stripCodeRegions } from "./check-links.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const INDEX_FILE = "README.md";

/**
 * ADR の置き場の宣言。実体（追跡下の `docs/…/adr/`）と全単射で照合する（docs/adr/0014）。
 *
 * - `others`: 置き場に在ってよい、ADR でないファイル（索引と雛形）。ここに無く、ADR の名前の形でもないファイルは赤
 * - `addenda`: 追記の索引。持たない置き場は `null`（追記の所在を一覧の備考に手で書いている。照合しない）
 * - `topicMap`: 一覧のほかに「主題別の地図」を持つか
 *
 * 新しい置き場 `docs/<app>/adr/` を足したら、ここに 1 行足す。足すまでこの検査は赤になる。
 */
export const ADR_DIRS = [
  { dir: "docs/adr", others: [INDEX_FILE, "addenda.md", "template.md"], addenda: "addenda.md", topicMap: true },
  { dir: "docs/timer/adr", others: [INDEX_FILE], addenda: null, topicMap: false },
  { dir: "docs/poker/adr", others: [INDEX_FILE], addenda: null, topicMap: false },
];

/** 置き場の実体を引く pathspec（`*` は `/` を跨ぐ。`scripts/lib/scan-targets.mjs` の `listTrackedFiles`）。 */
const ADR_PATHSPECS = ["docs/adr/*.md", "docs/*/adr/*.md"];

const ADR_FILE = /^(\d{4})-[^/]+\.md$/;
const TOPIC_MAP_HEADING = "主題別の地図";
const CODE_HEADING_MARK = "（見出しにコードを含む）";

/** 追跡下の `*.md` の一覧から、`adr/` の置き場（リポジトリ相対）を導く。 */
export function findAdrDirs(trackedDocs) {
  const dirs = new Set();
  for (const rel of trackedDocs) {
    const m = /^(docs\/(?:[^/]+\/)*?adr)\//.exec(rel);
    if (m) dirs.add(m[1]);
  }
  return [...dirs].sort();
}

/**
 * 置き場の中のファイルを、ADR と、宣言した索引のファイルに分ける。どちらでもないものは名指しする
 * （`39-x.md` のような形の崩れた ADR が、黙って照合の対象から外れないように）。
 * @param {{ dir: string, others: string[] }} decl
 * @param {string[]} trackedDocs 追跡下の `*.md`（リポジトリ相対）
 * @returns {{ adrFiles: string[], problems: string[] }} `adrFiles` は置き場からの相対（ファイル名）
 */
export function classifyAdrDirFiles(decl, trackedDocs) {
  const prefix = `${decl.dir}/`;
  const names = trackedDocs.filter((rel) => rel.startsWith(prefix)).map((rel) => rel.slice(prefix.length));
  const adrFiles = names.filter((n) => ADR_FILE.test(n)).sort();
  const problems = [];
  for (const n of names) {
    if (!ADR_FILE.test(n) && !decl.others.includes(n)) {
      problems.push(`${prefix}${n}: ADR の名前の形（NNNN-….md）でも、宣言した索引のファイルでもありません`);
    }
  }
  for (const o of decl.others) {
    if (!names.includes(o)) problems.push(`${prefix}${o}: 宣言した索引のファイルが追跡下にありません`);
  }
  const byNumber = new Map();
  for (const f of adrFiles) {
    const num = f.slice(0, 4);
    if (byNumber.has(num)) problems.push(`${prefix}${f}: 同じ番号の ADR が重複しています（${byNumber.get(num)}）`);
    else byNumber.set(num, f);
  }
  return { adrFiles, problems };
}

/**
 * ステータスの字を、比べる値に読む。読めなければ `null`。
 *
 * **比べるのは先頭の語（Accepted・Proposed・Rejected・Superseded。`docs/adr/template.md` の値）と、`Superseded by` なら置換先まで。**
 * 後ろの括弧書き（日付・誰が採択したか・「0005 を置換」）は比べない。語の後ろに続けてよいのは括弧書きだけで、括弧なしの字が続けば読めない。ADR の冒頭の行はここに経緯を長く書き、
 * 一覧はそれを写さない（索引は中身を写さない）ので、括弧まで比べると全行が食い違う。
 * 逆に語だけにすると、`Superseded by 0008` を `Superseded by 0007` と書き違えても通るので、置換先は比べる。
 *
 * 置換先は「置き場/番号」（例 `docs/timer/adr/0008`）に揃える。ADR はリンクで（`[ADR-0008](./0008-….md)`）、
 * 一覧は字で（`0008`・`docs/adr/0002`）書いているので、どの書き方でも同じ値になるように読む。番号だけなら同じ置き場とみなす。
 *
 * @param {string} text ステータスの字（ADR の行の `- **ステータス**: ` の後ろ、または一覧のセル）
 * @param {string} dir その ADR の置き場（相対の置換先を解くため）
 * @returns {{ kind: string, target?: string } | null}
 */
export function parseStatus(text, dir) {
  const m = /^\**(Accepted|Proposed|Rejected|Superseded)\**(?![A-Za-z])(.*)$/.exec(text.trim());
  if (!m) return null;
  // 後ろに続けてよいのは括弧書きだけ。括弧なしの字（「Accepted → Rejected」）は、後ろに別のステータスを書けてしまうので読めない字にする
  if (m[1] !== "Superseded") return /^\s*(?:[（(].*)?$/.test(m[2]) ? { kind: m[1] } : null;
  const by = /^\s+by\s+(.*)$/.exec(m[2]);
  if (!by) return null;
  const link = /^\[[^\]]*\]\(([^)\s]+)\)/.exec(by[1]);
  if (link) {
    const t = /^(.*\/adr)\/(\d{4})-[^/]*$/.exec(path.posix.normalize(path.posix.join(dir, link[1])));
    return t ? { kind: "Superseded", target: `${t[1]}/${t[2]}` } : null;
  }
  const plain = /^(?:(docs\/(?:[\w.-]+\/)*adr)\/|ADR-)?(\d{4})(?!\d)/.exec(by[1]);
  return plain ? { kind: "Superseded", target: `${plain[1] ?? dir}/${plain[2]}` } : null;
}

function formatStatus(status) {
  return status.kind === "Superseded" ? `Superseded by ${status.target}` : status.kind;
}

/**
 * ADR の H1 と、冒頭のステータスの行を読む。
 *
 * H1 は `# ADR-NNNN: 題`。コロンは半角・全角のどちらも読む。形に合わなければ「読めない」と報告する（黙って飛ばさない）。
 * ステータスは、最初の `## ` より前にある `- **ステータス**: …` の行（追記が自分のステータスの行を持つので、冒頭だけを読む）。
 *
 * @returns {{ number: string | null, title: string | null, status: { kind: string, target?: string } | null, problems: string[] }}
 */
export function parseAdrHeader(text, dir) {
  const problems = [];
  const lines = text.split("\n");
  const headings = listHeadings(text);
  const h1 = headings.find((h) => h.level === 1);
  const m = h1 ? /^ADR-(\d{4})[:：]\s*(.+)$/.exec(h1.text) : null;
  if (!m) problems.push("H1 が読めません（「# ADR-NNNN: 題」の形でない）");

  const firstSection = headings.find((h) => h.level === 2);
  const header = lines.slice(0, firstSection ? firstSection.line - 1 : lines.length);
  const statusLine = header.map((l) => /^- \*\*ステータス\*\*[:：]\s*(.*)$/.exec(l)).find(Boolean);
  let status = null;
  if (!statusLine) {
    problems.push("冒頭のステータスの行（- **ステータス**: …）がありません");
  } else {
    status = parseStatus(statusLine[1], dir);
    if (!status) problems.push(`冒頭のステータスの行が読めません → 「${statusLine[1]}」`);
  }
  return { number: m ? m[1] : null, title: m ? m[2] : null, status, problems };
}

/** 表の 1 行をセルに分ける（前後の `|` を除く。`\|` は区切りにしない）。 */
function splitCells(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());
}

/**
 * README の一覧の表を読む。
 *
 * 一覧の表は、見出しの行の先頭 3 つのセルが `#`・`タイトル`・`ステータス` の表（README にはほかの表もあるので、節の見出しでなく表の形で決める）。
 * 見つからない・2 つある・先頭のセルが `[NNNN](./NNNN-….md)` の形でない行は報告する。
 *
 * @returns {{ rows: { line: number, number: string, file: string, title: string, status: string }[], problems: string[] }}
 */
export function parseIndexTable(readme) {
  const lines = stripCodeRegions(readme);
  const raw = readme.split("\n");
  const isHeader = (line) => {
    if (!line.trim().startsWith("|")) return false;
    const c = splitCells(line);
    return c[0] === "#" && c[1] === "タイトル" && c[2] === "ステータス";
  };
  const headers = lines.map((l, i) => (isHeader(l) ? i : -1)).filter((i) => i >= 0);
  if (headers.length === 0) return { rows: [], problems: ["一覧の表（見出しの行が「| # | タイトル | ステータス | …」）が見つかりません"] };
  if (headers.length > 1) return { rows: [], problems: [`一覧の表が ${headers.length} つあります（${headers.map((i) => i + 1).join("・")} 行）`] };

  const rows = [];
  const problems = [];
  // 見出しの次の行は区切り（|---|）。その次から、`|` で始まる行が続く間を読む
  for (let i = headers[0] + 2; i < lines.length && lines[i].trim().startsWith("|"); i++) {
    const cells = splitCells(raw[i]);
    const m = /^\[(\d{4})\]\(\.\/([^)\s]+)\)$/.exec(cells[0]);
    if (!m || cells.length < 3) {
      problems.push(`${i + 1} 行: 一覧の行が読めません（先頭のセルが [NNNN](./NNNN-….md) の形でない）`);
      continue;
    }
    rows.push({ line: i + 1, number: m[1], file: m[2], title: cells[1], status: cells[2] });
  }
  return { rows, problems };
}

/**
 * A-1〜3: 一覧と ADR の 1 対 1・題・ステータス。
 * @param {{ dir: string, readme: string, adrs: { file: string, text: string }[] }} input `file` は置き場からの相対
 * @returns {string[]} 違反
 */
export function checkIndex({ dir, readme, adrs }) {
  const indexPath = `${dir}/${INDEX_FILE}`;
  const table = parseIndexTable(readme);
  const problems = table.problems.map((p) => `${indexPath}: ${p}`);
  const byFile = new Map(adrs.map((a) => [a.file, a]));
  const seen = new Set();

  for (const row of table.rows) {
    const at = `${indexPath}:${row.line}`;
    const adr = byFile.get(row.file);
    if (!adr) {
      problems.push(`${at} 一覧の行に当たる ADR のファイルがありません → ${row.file}`);
      continue;
    }
    if (seen.has(row.file)) {
      problems.push(`${at} 同じ ADR の行が重複しています → ${row.file}`);
      continue;
    }
    seen.add(row.file);
    if (row.number !== row.file.slice(0, 4)) {
      problems.push(`${at} 行の番号 ${row.number} が、リンク先 ${row.file} の番号と違います`);
    }
    const header = parseAdrHeader(adr.text, dir);
    if (header.title !== null && header.title !== row.title) {
      problems.push(`${at} 題が ADR の H1 と違います → ${row.file}（一覧: ${row.title} / H1: ${header.title}）`);
    }
    const rowStatus = parseStatus(row.status, dir);
    if (!rowStatus) {
      problems.push(`${at} 一覧のステータスが読めません → ${row.file}「${row.status}」`);
    } else if (header.status && formatStatus(rowStatus) !== formatStatus(header.status)) {
      problems.push(`${at} ステータスが ADR の冒頭の行と違います → ${row.file}（一覧: ${formatStatus(rowStatus)} / ADR: ${formatStatus(header.status)}）`);
    }
  }

  for (const adr of adrs) {
    if (!seen.has(adr.file)) problems.push(`${indexPath}: 一覧に行がありません → ${adr.file}`);
    // ADR そのものの読めなさは、行の有無によらず報告する
    const header = parseAdrHeader(adr.text, dir);
    for (const p of header.problems) problems.push(`${dir}/${adr.file}: ${p}`);
    if (header.number !== null && header.number !== adr.file.slice(0, 4)) {
      problems.push(`${dir}/${adr.file}: H1 の番号 ADR-${header.number} が、ファイル名の番号 ${adr.file.slice(0, 4)} と違います`);
    }
  }
  return problems;
}

/**
 * A-4: 「主題別の地図」に、置き場の全 ADR が 1 回以上出る。
 *
 * 地図の範囲は、`## 主題別の地図` の見出しから、次の `## `（同じ段）の見出しの前まで。見出しが無ければ赤（範囲を決められない）。
 * 数えるのは `[NNNN](./NNNN-….md)` の形のリンク。
 *
 * @param {{ dir: string, readme: string, adrFiles: string[] }} input
 * @returns {{ problems: string[], links: number }} `links` は地図の中の ADR へのリンクの数
 */
export function checkTopicMap({ dir, readme, adrFiles }) {
  const indexPath = `${dir}/${INDEX_FILE}`;
  const headings = listHeadings(readme);
  const start = headings.find((h) => h.level === 2 && h.text === TOPIC_MAP_HEADING);
  if (!start) return { problems: [`${indexPath}: 「## ${TOPIC_MAP_HEADING}」の見出しがありません（地図の範囲を決められない）`], links: 0 };
  const next = headings.find((h) => h.line > start.line && h.level <= 2);
  const lines = stripCodeRegions(readme);
  const end = next ? next.line - 1 : lines.length;

  const problems = [];
  const found = new Set();
  let links = 0;
  for (let i = start.line; i < end; i++) {
    for (const m of lines[i].matchAll(/\[(\d{4})\]\(\.\/(\d{4}-[^)\s#]+\.md)\)/g)) {
      links++;
      found.add(m[2]);
      if (m[1] !== m[2].slice(0, 4)) problems.push(`${indexPath}:${i + 1} 地図のリンクの番号 ${m[1]} が、リンク先 ${m[2]} の番号と違います`);
    }
  }
  for (const f of adrFiles) {
    if (!found.has(f)) problems.push(`${indexPath}: 「${TOPIC_MAP_HEADING}」に出てこない ADR があります → ${f}`);
  }
  return { problems, links };
}

/**
 * 追記の見出しの型。**この型の見出しは、追記の索引に載っていなければ赤になる。**
 *
 * `##`〜`####` で、「追記」「改定」「実施状況」「更新」「却下の理由」で始まるか、「訂正（」を含むもの。
 * 2026-11-30 の `docs/adr/` の現物から決めた: 追記は末尾の `##` のほか、決定の節の中の `####`（0030・0032）・
 * 追記の中の `###`（0004 の改定・0008 の「…の訂正（日付）」・0038 の「追記の決定 N」）にある。
 * 型に入らない見出しの追記（0013 の「本決定を適用した最初の PR の実測」）は、索引に手で載せる（載せるのは認め、載せ忘れは拾えない）。
 */
export function isAddendumHeading(level, text) {
  return level >= 2 && level <= 4 && (/^(追記|改定|実施状況|更新|却下の理由)/.test(text) || text.includes("訂正（"));
}

const stripBackticks = (s) => s.replaceAll("`", "");

/**
 * B: 追記の索引と、ADR の見出しの 1 対 1。
 *
 * 索引の行は、節（`## NNNN 題`）の中の、**行頭のリンクで始まる箇条**（`- [字](./NNNN-….md#アンカー)`）。
 * それ以外の箇条（「本文の中:」とその下）と、要旨の中のリンクは読まない。
 *
 * - アンカーつきの行: アンカーが ADR の見出し（`scripts/check-links.mjs` の規則）に一致し、行の字がその見出しの字と同じこと
 * - アンカーの無い行で、後ろに「（見出しにコードを含む）」が続くもの: 行の字が、バッククォートを含む見出しからバッククォートを除いた字と同じこと。
 *   **コードを含む見出しはこの形だけを認める。** リンク検査の作るアンカーは、コードを空白に置き換えた字から作るので GitHub の実際のアンカーと合わず、
 *   どちらに合わせて書いても片方で壊れるため、`addenda.md` はファイルへのリンクだけにしている
 * - 型（`isAddendumHeading`）の見出しは、ちょうど 1 つの行から指されること。型の外の見出しは、指されていなくてよい
 *
 * @param {{ dir: string, addendaPath: string, addenda: string, adrs: { file: string, text: string }[] }} input
 * @returns {{ problems: string[], headings: number, entries: number, sections: number }}
 *   `headings` は型の見出しの数、`entries` は索引の行の数、`sections` は索引の節の数
 */
export function checkAddenda({ dir, addendaPath, addenda, adrs }) {
  const problems = [];
  const byNumber = new Map();
  for (const a of adrs) {
    const header = parseAdrHeader(a.text, dir);
    const headings = listHeadings(a.text).map((h) => ({ ...h, hasCode: h.text.includes("`"), refs: 0 }));
    byNumber.set(a.file.slice(0, 4), { ...a, title: header.title, headings });
  }
  const byFile = new Map([...byNumber.values()].map((a) => [a.file, a]));

  const lines = stripCodeRegions(addenda);
  const raw = addenda.split("\n");
  const sectionHeadings = listHeadings(addenda).filter((h) => h.level === 2);
  const seenSections = new Set();
  let entries = 0;

  sectionHeadings.forEach((sec, k) => {
    const at = `${addendaPath}:${sec.line}`;
    const m = /^(\d{4})\s+(.+)$/.exec(sec.text);
    if (!m) {
      problems.push(`${at} 節の見出しが読めません（「## NNNN 題」の形でない）→ 「${sec.text}」`);
      return;
    }
    const [, number, title] = m;
    const owner = byNumber.get(number);
    if (!owner) {
      problems.push(`${at} 節の番号 ${number} に当たる ADR がありません`);
      return;
    }
    if (seenSections.has(number)) {
      problems.push(`${at} 同じ番号の節が重複しています → ${number}`);
      return;
    }
    seenSections.add(number);
    if (owner.title !== null && title !== owner.title && title !== stripBackticks(owner.title)) {
      problems.push(`${at} 節の題が ADR の H1 と違います → ${owner.file}（索引: ${title} / H1: ${owner.title}）`);
    }

    const end = k + 1 < sectionHeadings.length ? sectionHeadings[k + 1].line - 1 : lines.length;
    for (let i = sec.line; i < end; i++) {
      // 行頭のリンクで始まる箇条だけが索引の行。コード領域を除いた行で形を見て、字は原文から取る
      if (!/^\s*[-*]\s+\[/.test(lines[i])) continue;
      const e = /^\s*[-*]\s+\[(.+?)\]\(\.\/(\d{4}-[^)\s#]+\.md)(?:#([^)\s]*))?\)(.*)$/.exec(raw[i]);
      if (!e) continue;
      const [, label, file, anchor, rest] = e;
      if (anchor === undefined && !rest.startsWith(CODE_HEADING_MARK)) continue; // 見出しを指さない行（ファイルへの案内）
      entries++;
      const here = `${addendaPath}:${i + 1}`;
      const target = byFile.get(file);
      if (!target) {
        problems.push(`${here} 索引の行のリンク先が ADR のファイルではありません → ${file}`);
        continue;
      }
      if (target !== owner) {
        problems.push(`${here} 別の ADR の節に置かれた行です → ${file} へのリンクが「## ${number} …」の節にある`);
        continue;
      }
      if (anchor === undefined) {
        const hit = target.headings.find((h) => h.hasCode && stripBackticks(h.text) === stripBackticks(label) && h.refs === 0) ??
          target.headings.find((h) => h.hasCode && stripBackticks(h.text) === stripBackticks(label));
        if (!hit) {
          problems.push(`${here} 「${CODE_HEADING_MARK}」の行の字に当たる、コードを含む見出しが ADR にありません → ${file}「${label}」`);
          continue;
        }
        if (hit.refs > 0) problems.push(`${here} 同じ見出しを指す索引の行が重複しています → ${file}「${label}」`);
        hit.refs++;
        continue;
      }
      const wanted = decodeURIComponent(anchor).toLowerCase();
      const hit = target.headings.find((h) => h.anchor === wanted);
      if (!hit) {
        problems.push(`${here} 索引の行が指す見出しが ADR にありません → ${file}#${anchor}`);
        continue;
      }
      if (hit.text !== label) {
        problems.push(`${here} 索引の行の字が、指す先の見出しと違います → ${file}#${anchor}（索引: ${label} / 見出し: ${hit.text}）`);
        continue;
      }
      if (hit.refs > 0) problems.push(`${here} 同じ見出しを指す索引の行が重複しています → ${file}#${anchor}`);
      hit.refs++;
    }
  });

  let headings = 0;
  for (const [number, a] of [...byNumber].sort(([x], [y]) => x.localeCompare(y))) {
    for (const h of a.headings) {
      if (!isAddendumHeading(h.level, h.text)) continue;
      headings++;
      if (h.refs > 0) continue;
      const how = h.hasCode
        ? `- [バッククォートを除いた見出し](./${a.file})${CODE_HEADING_MARK}`
        : `- [見出し](./${a.file}#${h.anchor})`;
      problems.push(`${addendaPath}: 追記の見出しが索引にありません → ${a.file}:${h.line}「${h.text}」（「## ${number} …」の節に ${how} を足す）`);
    }
  }
  return { problems, headings, entries, sections: seenSections.size };
}

function main() {
  const NAME = "audit-adr-index";
  const problems = [];
  const trackedDocs = listTrackedFiles(REPO_ROOT, ADR_PATHSPECS);
  const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
  const tracked = new Set(trackedDocs);
  /** 追跡下に在り、作業ツリーにも在るときだけ読む（無ければ名指しして null）。 */
  const readTracked = (rel) => {
    if (!tracked.has(rel)) return null; // 追跡下に無いことは classifyAdrDirFiles が名指しする
    if (!fs.existsSync(path.join(REPO_ROOT, rel))) {
      problems.push(`${rel}: 追跡下にありますが、作業ツリーにありません`);
      return null;
    }
    return read(rel);
  };

  // C-1: 置き場の宣言と実体の照合
  const diff = diffTargets(
    ADR_DIRS.map((d) => d.dir),
    findAdrDirs(trackedDocs),
  );

  const volume = [];
  const summary = [];
  for (const decl of ADR_DIRS) {
    const { adrFiles, problems: fileProblems } = classifyAdrDirFiles(decl, trackedDocs);
    problems.push(...fileProblems);
    const adrs = adrFiles.map((file) => ({ file, text: readTracked(`${decl.dir}/${file}`) })).filter((a) => a.text !== null);
    volume.push({ label: `${decl.dir} の ADR`, count: adrs.length });

    const readme = readTracked(`${decl.dir}/${INDEX_FILE}`);
    let rows = 0;
    if (readme !== null) {
      rows = parseIndexTable(readme).rows.length;
      problems.push(...checkIndex({ dir: decl.dir, readme, adrs }));
    }
    volume.push({ label: `${decl.dir}/${INDEX_FILE} の一覧の行`, count: rows });
    let part = `${decl.dir} ADR ${adrs.length} 件・一覧の行 ${rows} 件`;

    if (decl.topicMap) {
      const map = readme === null ? { problems: [], links: 0 } : checkTopicMap({ dir: decl.dir, readme, adrFiles });
      problems.push(...map.problems);
      volume.push({ label: `${decl.dir}/${INDEX_FILE} の「${TOPIC_MAP_HEADING}」のリンク`, count: map.links });
      part += `・地図のリンク ${map.links} 本`;
    }
    if (decl.addenda !== null) {
      const addendaPath = `${decl.dir}/${decl.addenda}`;
      const addenda = readTracked(addendaPath);
      const r = addenda === null ? { problems: [], headings: 0, entries: 0, sections: 0 } : checkAddenda({ dir: decl.dir, addendaPath, addenda, adrs });
      problems.push(...r.problems);
      volume.push({ label: `${decl.dir} の追記の見出し`, count: r.headings });
      volume.push({ label: `${addendaPath} の索引の行`, count: r.entries });
      part += `・追記の見出し ${r.headings} 件・追記の索引の行 ${r.entries} 件（節 ${r.sections} 件）`;
    }
    summary.push(part);
  }

  // C-3: 0 件（空振り）は、出力する走査量の内訳ごとに見る（docs/adr/0014 決定 8）
  for (const label of findEmptyScanDimensions(volume)) {
    problems.push(`走査対象が 0 件です（${label}）。検査が空振りしています`);
  }

  // 走査量は成否によらず出す（docs/adr/0014 決定 6）
  const scanSummary = `置き場 ${ADR_DIRS.length} 件 / ${summary.join(" / ")}`;
  console.log(`[${NAME}] 走査対象: ${scanSummary}`);
  if (hasTargetDrift(diff)) {
    console.error(formatTargetDiff(NAME, diff, scanSummary));
    console.error("  （ADR の置き場を足した・移したなら、scripts/audit-adr-index.mjs の ADR_DIRS を直す）");
  }
  if (problems.length > 0) {
    console.error(`[${NAME}] ADR の索引が実体とずれています（直すのは索引の側。ADR の本文は書き換えない）:`);
    for (const p of problems) console.error(`  ${p}`);
  }
  if (hasTargetDrift(diff) || problems.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log(`[${NAME}] OK`);
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
