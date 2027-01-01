/**
 * 持ち出す Markdown の形（#956・EARS 18・`docs/adr/0040`）。
 */
import { describe, expect, it } from 'vitest';
import { memoMarkdown } from '../src/memo-markdown';
import { item } from './support/memo-states';

const TOPICS = [
  { id: 't-1', title: '認証' },
  { id: 't-2', title: '配布' },
];
const plain = { names: false };

describe('memoMarkdown', () => {
  it('Given 話題を使わないルーム / Then 節の見出し「メモ」と箇条書きだけを出す', () => {
    const items = [item(1, { keyword: '認可', body: '確かめる' }), item(2, { keyword: '', body: '内容だけ' })];
    expect(memoMarkdown(items, [], plain)).toBe('## メモ\n\n- 認可 … 確かめる\n- 内容だけ');
  });

  it('Given キーワードだけの 1 件 / Then 「…」を付けない', () => {
    expect(memoMarkdown([item(1, { keyword: '認可', body: '' })], [], plain)).toBe('## メモ\n\n- 認可');
  });

  it('Given お題はあるが、どの 1 件もルーム全体 / Then 話題の見出しを出さない', () => {
    expect(memoMarkdown([item(1)], TOPICS, plain)).toBe('## メモ\n\n- K1 … B1');
  });

  it('Given 話題の分とルーム全体 / Then お題の一覧の順、最後にルーム全体。中の並びは一覧の順で、メモの無い話題は出さない', () => {
    const items = [
      item(1),
      item(2, { topicId: 't-2' }),
      item(3, { topicId: 't-1' }),
      item(4, { topicId: 't-2' }),
    ];
    expect(memoMarkdown(items, [...TOPICS, { id: 't-3', title: '監視' }], plain)).toBe(
      '## メモ\n\n### 認証\n\n- K3 … B3\n\n### 配布\n\n- K2 … B2\n- K4 … B4\n\n### ルーム全体\n\n- K1 … B1',
    );
  });

  it('Given 子を持つ 1 件 / Then 子は 4 字下げの入れ子にする', () => {
    const items = [item(1), item(2, { parentId: 'm-1' }), item(3)];
    expect(memoMarkdown(items, [], plain)).toBe('## メモ\n\n- K1 … B1\n    - K2 … B2\n- K3 … B3');
  });

  it('Given 一覧に無くなった話題の 1 件 / Then ルーム全体の末尾に入れる', () => {
    const items = [item(1, { topicId: 't-9' }), item(2), item(3, { topicId: 't-1' })];
    expect(memoMarkdown(items, TOPICS, plain)).toBe('## メモ\n\n### 認証\n\n- K3 … B3\n\n### ルーム全体\n\n- K2 … B2\n- K1 … B1');
  });

  it('Given 名前を入れる / Then 行の末尾に「（名前）」を付ける。選ばなければ付けない', () => {
    const items = [item(1, { by: 'ゆう' }), item(2, { parentId: 'm-1', by: 'a_b' })];
    expect(memoMarkdown(items, [], { names: true })).toBe('## メモ\n\n- K1 … B1（ゆう）\n    - K2 … B2（a_b）');
    expect(memoMarkdown(items, [], plain)).not.toContain('ゆう');
  });

  it.each([
    ['# 見出し', '\\# 見出し'],
    ['### 見出し', '\\### 見出し'],
    ['*強調*', '\\*強調\\*'],
    ['_強調_', '\\_強調\\_'],
    ['![a](b)', '!\\[a\\](b)'],
    ['\u0060code\u0060', '\\\u0060code\\\u0060'],
    ['<b>', '\\<b\\>'],
    ['> 引用', '\\> 引用'],
    ['- 箇条', '\\- 箇条'],
    ['+ 箇条', '\\+ 箇条'],
    ['-', '\\-'],
    ['---', '\\---'],
    ['--', '\\--'],
    ['- -', '\\- -'],
    ['- - -', '\\- - -'],
    ['--  -', '\\--  -'],
    ['1. 番号', '1\\. 番号'],
    ['1) 番号', '1\\) 番号'],
    ['2027.', '2027\\.'],
    ['改\n行', '改 行'],
  ])('Given 記法の字 %j / Then 記法として働かない形にする', (text, escaped) => {
    expect(memoMarkdown([item(1, { keyword: text, body: '' })], [], plain)).toBe(`## メモ\n\n- ${escaped}`);
    expect(memoMarkdown([item(1, { keyword: '', body: text })], [], plain)).toBe(`## メモ\n\n- ${escaped}`);
  });

  it.each([
    ['https://example.com/a_b?x=1.', '<https://example.com/a_b?x=1>.'],
    ['https://example.com は資料', '<https://example.com> は資料'],
    ['1.5 倍', '1.5 倍'],
    ['R&D', 'R&D'],
    ['snake_case', 'snake_case'],
    ['-5 度', '-5 度'],
    ['--force', '--force'],
    ['+1', '+1'],
    ['#956 の件', '#956 の件'],
    ['v1.2: a@b!', 'v1.2: a@b!'],
  ])('Given 記法にならない字 %j / Then 読める形のまま置く', (text, readable) => {
    expect(memoMarkdown([item(1, { keyword: '', body: text })], [], plain)).toBe(`## メモ\n\n- ${readable}`);
  });

  it('Given 話題の題と名前 / Then 内容と同じ規則を通す。題の末尾の「#」は見出しの閉じにしない', () => {
    const items = [item(1, { topicId: 't-1', by: 'https://example.com' })];
    const topics = [{ id: 't-1', title: '1. R&D [x] #' }];
    expect(memoMarkdown(items, topics, { names: true })).toBe(
      '## メモ\n\n### 1. R&D \\[x\\] \\#\n\n- K1 … B1（<https://example.com>）',
    );
  });

  it('Given 子の内容が「--」だけ / Then 子の行でも区切り線にしない', () => {
    const items = [item(1), item(2, { parentId: 'm-1', keyword: '', body: '--' })];
    expect(memoMarkdown(items, [], plain)).toBe('## メモ\n\n- K1 … B1\n    - \\--');
  });

  // 性質: どんな字でも、箇条書きの行の数は件数と同じで、見出しの数は区切りの数（と節の 1 つ）と同じ
  it('Given 任意の字の一覧 / Then 箇条書きの行は件数と同じで、見出しは区切りの数と同じ', () => {
    const PIECES = ['#', '##', '-', '*', '+', '_', '[', ']', '(', ')', '`', '```', '~~~', '<', '>', '|', '1.', '=', ' ', '    ', '\n', '\r\n', '\t', '\u2028', '\\', 'あ', 'a', '!', '.', ')', '&amp;', 'https://', '1)'];
    let seed = 956;
    const next = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const text = (): string => Array.from({ length: next(7) }, () => PIECES[next(PIECES.length)]).join('');
    for (let run = 0; run < 500; run += 1) {
      const topics = Array.from({ length: next(4) }, (_, i) => ({ id: `t-${i}`, title: `${text()}x` }));
      const items = Array.from({ length: next(8) }, (_, i) => {
        const key = topics.length === 0 || next(3) === 0 ? null : (topics[next(topics.length)]?.id ?? null);
        return item(i + 1, next(3) === 0 ? { keyword: '', body: '-'.repeat(1 + next(3)), by: text(), topicId: key } : { keyword: `${text()}k`, body: text(), by: text(), topicId: key });
      });
      const lines = memoMarkdown(items, topics, { names: next(2) === 0 }).split(/\r\n|\r|\n|\u2028|\u2029/);
      const used = new Set(items.map((i) => i.topicId));
      const sections = [...used].some((key) => key !== null) ? used.size : 0;
      expect(lines.filter((line) => /^ *- /.test(line))).toHaveLength(items.length);
      expect(lines.filter((line) => /^ {0,3}#{1,6}( |$)/.test(line))).toHaveLength(1 + sections);
      expect(lines.filter((line) => line !== '' && !line.startsWith('- ') && !line.startsWith('#'))).toEqual([]);
      expect(lines.filter((line) => /^ *(-[ \t]*){3,}$/.test(line))).toEqual([]);
      // 箇条書きの中に、見出し・入れ子の箇条書き・引用が生まれない
      expect(lines.filter((line) => /^ *- (#{1,6}( |$)|[-+*]( |$)|\d{1,9}[.)]( |$)|>)/.test(line))).toEqual([]);
      // 自動リンクと逃がした字を除くと、強調・コード・リンク・画像・HTML を作る字が残らない
      const rest = lines.map((line) => line.replace(/<https?:\/\/[^<>\s]*>|\\./g, '').replace(/(?<=[\p{L}\p{N}])_+(?=[\p{L}\p{N}])/gu, ''));
      expect(rest.filter((line) => /[*_\u0060~[\]<>]/.test(line))).toEqual([]);
    }
  });
});
