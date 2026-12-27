/**
 * SC-040: 大きすぎる製品コード（#856 の D9）。
 *
 * **数えるのは「上限を超えた分の行数の合計」で、ファイルの数ではない。** 数だけだと、600 行のファイルが
 * 700 行になっても動かず、大きいファイルを 2 つに分ける改善が「増えた」と出る。
 *
 * 合否は持たない。増えたことは `scripts/lib/structure-metrics.mjs` が merge-base と比べて知らせる。
 */

/** 1 ファイルの行数の目安。これを超えた分を数える。 */
export const SC040_LIMIT = 300;

/** `wc -l` と同じ数え方（改行の数。空行とコメントを含む）。 */
function countLines(source) {
  return source.split("\n").length - 1;
}

/**
 * 上限を超えた分の合計と、超えたファイルの一覧（大きい順）。
 * @param {Map<string, string>} productFiles リポジトリ相対パス → 中身
 * @param {{ file: string, reason: string }[]} exceptions 数えないファイル（理由つき）
 * @returns {{ excess: number, files: { file: string, lines: number }[] }}
 */
export function sc040OversizedLines(productFiles, exceptions) {
  const excluded = new Set(exceptions.map((e) => e.file));
  const files = [];
  for (const [file, source] of productFiles) {
    const lines = countLines(source);
    if (lines > SC040_LIMIT && !excluded.has(file)) files.push({ file, lines });
  }
  files.sort((a, b) => b.lines - a.lines || (a.file < b.file ? -1 : 1));
  return { excess: files.reduce((n, f) => n + f.lines - SC040_LIMIT, 0), files };
}

/**
 * 腐った例外（理由が無い・走査対象に無い）を名指しする。
 * 上限以内に縮んだ例外は落とさない（データの行数が増減するたびに、監査が赤くなったり戻ったりするため）。
 */
export function findStaleSizeExceptions(exceptions, productFiles) {
  const problems = [];
  for (const { file, reason } of exceptions) {
    if (!reason?.trim()) problems.push(`SC-040 の例外に理由がありません: ${file}`);
    if (!productFiles.has(file)) {
      problems.push(`SC-040 の例外が指すファイル ${file} が走査対象にありません（例外を消すか、パスを直してください）`);
    }
  }
  return problems;
}
