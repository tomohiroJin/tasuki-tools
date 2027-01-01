/**
 * 利用者の字を、読める形のまま Markdown の行に置く（#408・#956）。timer のまとめとメモの持ち出しが使う。
 */
import { describe, expect, it } from 'vitest';
import { markdownText } from '../src/pure/markdown-text.js';

describe('markdownText', () => {
  it.each([
    ['https://example.com', '<https://example.com>'],
    ['https://example.com/a.', '<https://example.com/a>.'],
    ['資料はhttps://example.com/a。次へ', '資料は<https://example.com/a>。次へ'],
    ['https://ja.wikipedia.org/wiki/A_(b)', '<https://ja.wikipedia.org/wiki/A_(b)>'],
    ['(https://example.com/a)', '(<https://example.com/a>)'],
    ['https://example.com/a_b_?q=1&amp;r=*', '<https://example.com/a_b_?q=1&amp;r=*>'],
    ['1.5', '1.5'],
    ['R&D', 'R&D'],
    ['snake_case', 'snake_case'],
    ['a.b:c@d!e|f#g(h)', 'a.b:c@d!e|f#g(h)'],
  ])('Given 記法にならない字と URL %j / Then 読める形のまま置く', (text, expected) => {
    expect(markdownText(text)).toBe(expected);
  });

  it.each([
    ['*強調*', '\\*強調\\*'],
    ['_強調_', '\\_強調\\_'],
    ['![a](b)', '!\\[a\\](b)'],
    ['`code` ~~消~~', '\\`code\\` \\~\\~消\\~\\~'],
    ['<b>', '\\<b\\>'],
    ['a\\b', 'a\\\\b'],
    ['&amp; &#38; &#x26;', '\\&amp; \\&#38; \\&#x26;'],
    ['改 \r\n 行\u2028次', '改 行 次'],
    ['www.example.com<br>', 'www\\.example.com\\<br\\>'],
    ['WWW.Example.com', 'WWW\\.Example.com'],
    ['(www.a.jp) と https://www.a.jp', '(www\\.a.jp) と <https://www.a.jp>'],
    // 囲まれずに地の文へ残った「://」（英数字の直後・URL として読めない・ftp）
    ['1https://x.com<img src=x>', '1https\\://x.com\\<img src=x\\>'],
    ['https://exa%<img src=x>', 'https\\://exa%\\<img src=x\\>'],
    ['ftp://x.com<img src=x>', 'ftp\\://x.com\\<img src=x\\>'],
    ['FTP://x.com HTTP://[', 'FTP\\://x.com HTTP\\://\\['],
  ])('Given 記法になる字 %j / Then 働かない形にする', (text, expected) => {
    expect(markdownText(text)).toBe(expected);
  });
});
