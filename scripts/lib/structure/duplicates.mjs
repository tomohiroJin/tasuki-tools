/**
 * SC-041: 製品コードどうしの写し（#856 の D9）。
 *
 * 正規化した行が {@link SC041_WINDOW} 行以上続けて、**別のファイル**と同じなら写しとみなす（20 行は ADR 0007 の目安）。
 *
 * **数えるのは「写しに入る行数の合計」で、塊の数ではない。** 塊の数だと、長い写しの途中を消して短くした改善が
 * 「2 つに増えた」と出て、3 つ目のファイルが 2 つの塊をつなぐと「減った」と出る。
 *
 * 名前だけを変えた写しは見つけられない（字で比べるため）。同じファイルの中の繰り返しも数えないので、
 * 繰り返しを持つファイルを分けると増えることがある（隠れていた写しが見えるようになる）。
 * 合否は持たない。増えたことは `scripts/lib/structure-metrics.mjs` が merge-base と比べて知らせる。
 */
import { createHash } from "node:crypto";

/** 写しとみなす、続けて同じ行の数（正規化した後）。 */
export const SC041_WINDOW = 20;

/** 閉じ括弧だけの行。 */
const CLOSING_ONLY = /^[\])}][\])};,]*$/;

/**
 * 比べる行だけを残す。字下げを落とし、空行・コメント・取り込みと再輸出・閉じ括弧だけの行を外す。
 * @param {string} source
 * @returns {string[]}
 */
export function normalizeLines(source) {
  const out = [];
  let inComment = false;
  let inImport = false;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (inComment) {
      if (line.includes("*/")) inComment = false;
      continue;
    }
    if (line.startsWith("/*") || line.startsWith("{/*")) {
      if (!line.includes("*/")) inComment = true;
      continue;
    }
    if (inImport) {
      if (/\bfrom\s+["']/.test(line) || /^\};?$/.test(line)) inImport = false;
      continue;
    }
    if (line === "" || line.startsWith("//") || line.startsWith("*")) continue;
    // `import(…)` と `import.meta` は文でなく式。取り込み文と読むと、続く行を閉じ括弧まで飲み込む
    if (/^import\b(?!\s*[(.])/.test(line)) {
      if (!/\bfrom\s+["']/.test(line) && !/^import\s+["']/.test(line)) inImport = true;
      continue;
    }
    if (/^export\s+(type\s+)?(\*|\{[^}]*\})\s+from\b/.test(line)) continue;
    if (/^export\s+(type\s+)?\{[^}]*$/.test(line)) {
      inImport = true;
      continue;
    }
    if (CLOSING_ONLY.test(line)) continue;
    out.push(line);
  }
  return out;
}

/**
 * 写しに入る行の合計と、ファイルごとの行数・写しの相手（行の多い順）。
 * @param {Map<string, string>} productFiles リポジトリ相対パス → 中身
 * @returns {{ lines: number, files: { file: string, lines: number, partners: string[] }[] }}
 */
export function sc041DuplicatedLines(productFiles) {
  /** 窓の中身のハッシュ → 現れた場所 */
  const windows = new Map();
  for (const [file, source] of productFiles) {
    const lines = normalizeLines(source);
    for (let start = 0; start + SC041_WINDOW <= lines.length; start++) {
      const hash = createHash("sha1").update(lines.slice(start, start + SC041_WINDOW).join("\n")).digest("base64");
      const places = windows.get(hash);
      if (places) places.push({ file, start });
      else windows.set(hash, [{ file, start }]);
    }
  }

  /** ファイル → 写しに入る行の番号（正規化した後）と相手 */
  const found = new Map();
  for (const places of windows.values()) {
    const files = new Set(places.map((p) => p.file));
    if (files.size < 2) continue;
    for (const { file, start } of places) {
      if (!found.has(file)) found.set(file, { covered: new Set(), partners: new Set() });
      const { covered, partners } = found.get(file);
      for (let i = start; i < start + SC041_WINDOW; i++) covered.add(i);
      for (const other of files) if (other !== file) partners.add(other);
    }
  }

  const files = [...found]
    .map(([file, { covered, partners }]) => ({ file, lines: covered.size, partners: [...partners].sort() }))
    .sort((a, b) => b.lines - a.lines || (a.file < b.file ? -1 : 1));
  return { lines: files.reduce((n, f) => n + f.lines, 0), files };
}
