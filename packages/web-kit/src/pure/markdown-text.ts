/**
 * 利用者の字を、読める形のまま Markdown の行の中に置く（#408・#956）。timer のまとめとメモの持ち出しが使う。
 *
 * 持ち出した字は、描画されずに字のまま読まれることも多い（玄関の欄・チャットへの貼り付け）。
 * 逃がすのは記法になる字だけにし、URL・`1.5`・`R&D`・`snake_case` はそのまま残す。
 * **行の先頭で記法になる字（見出し・箇条書き・番号）は扱わない。** 置く場所で変わるので、呼ぶ側が扱う。
 */
function escapeMarkdownText(text: string): string {
  return text
    // 単語中の下線は強調にならない。表示名や URL をそのまま保つ。
    .replace(/(?<=[\p{L}\p{N}])(_+)(?=[\p{L}\p{N}])|[<>[\]*_`~\\]/gu, (symbol, wordUnderscores: string | undefined) =>
      wordUnderscores ?? `\\${symbol}`,
    )
    // 「www.」で始まる字は自動でリンクになり、直後のエスケープの「\」まで行き先に取り込む（後ろの HTML が生きる）。
    .replace(/(?<=www)\./gi, "\\.")
    // 地の文に残った「http://」なども同じ（英数字の直後・URL として読めない・ftp）。囲んだ URL はここを通らない。
    .replace(/(?<=https?|ftp):(?=\/\/)/gi, "\\:")
    // R&D などの & は保ち、Markdown で文字参照として読まれる形だけを保護する。
    .replace(/&(?=(?:[a-z][a-z0-9]*|#[0-9]+|#x[0-9a-f]+);)/gi, "\\&");
}

function urlWithoutTrailingPunctuation(token: string): string {
  let depth = 0;
  let end = 0;
  for (let i = 0; i < token.length; i++) {
    const char = token[i];
    if (char === "(") depth++;
    if (char === ")") {
      if (depth === 0) break;
      depth--;
    }
    if (depth === 0) end = i + 1;
  }
  return token.slice(0, end).replace(/[.,;:!?]+$/, "");
}

/** 改行は空白 1 つに畳み、URL は `<…>` で囲んで中を変えず、ほかは記法になる字だけを逃がす */
export function markdownText(text: string): string {
  const line = text.replace(/\s*[\r\n\u2028\u2029]+\s*/g, " ");
  // 自動リンクの構文で囲み、エスケープや隣の本文がリンクの行き先に入るのを防ぐ。
  // 空白と日本語の句読点を境界にし、対応する丸括弧は URL 内に残す。
  let markdown = "";
  let plainTextStart = 0;
  for (const match of line.matchAll(/(?<![a-z0-9])https?:\/\/[^\s\p{Cc}<>"'`\\「」『』（）【】、。！？；：]+/giu)) {
    const url = urlWithoutTrailingPunctuation(match[0]);
    if (!URL.canParse(url)) continue;
    // URL として消費しなかった部分は、続く本文とまとめてエスケープする。
    markdown += escapeMarkdownText(line.slice(plainTextStart, match.index)) + `<${url}>`;
    plainTextStart = match.index + url.length;
  }
  return markdown + escapeMarkdownText(line.slice(plainTextStart));
}
