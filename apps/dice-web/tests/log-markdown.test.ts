/**
 * @requirements #725 設計 §12.5（Markdown でコピー。未公開の伏せた出目は本人の端末でも入れない・名前が表と書式を壊さない）
 */
import { describe, expect, it } from 'vitest';
import { exportRowsOf } from '../src/result/export-rows';
import { escapeName, logMarkdown } from '../src/result/log-markdown';
import { rollView } from './support/dice-states';

const all = () => true;
const AT = { wallMs: Date.UTC(2026, 11, 5, 5, 5), tzOffsetMin: 540 };

function mdOf(rolls: Parameters<typeof exportRowsOf>[0]): string[] {
  return logMarkdown(exportRowsOf(rolls, all), AT).split('\n');
}

describe('logMarkdown', () => {
  it('Given 1 件 / When Markdown にする / Then 見出し・表の見出し・区切り・行の順に出る', () => {
    const md = mdOf([rollView()]);
    expect(md[0]).toBe('## ダイスのログ（2026-12-05 14:05）');
    expect(md[1]).toBe('');
    expect(md[2]).toBe('| 順 | 振った人 | 名前 | 式 | 出目 | 修正値 | 合計 | 集計 |');
    expect(md[3]).toBe('| --- | --- | --- | --- | --- | --- | --- | --- |');
    expect(md[4]).toBe('| 1 | あや |  | 2D6+1 | ルビー 4 3 | +1 | 8 | D6 2 個: 平均 3.5・中央値 3.5・最大 4・最小 3 |');
  });

  it('Given 色違いの項 / When Markdown にする / Then 出目は色の名前ごとに「・」でつなぐ', () => {
    const md = mdOf([
      rollView({
        expr: '2D6+1D8',
        modifier: 0,
        total: 13,
        dice: [
          { sides: 6, color: 'ruby', value: 4 },
          { sides: 6, color: 'ruby', value: 3 },
          { sides: 8, color: 'sapphire', value: 6 },
        ],
      }),
    ]);
    expect(md[4]).toContain('| ルビー 4 3・サファイア 6 |');
  });

  it('Given 同じ面が 2 個以上 / When Markdown にする / Then 集計の欄に「／」でつないだ集計が入る', () => {
    const md = mdOf([rollView()]);
    // 4・3 の 2D6: 平均 3.5・中央値 3.5・最大 4・最小 3
    expect(md[4]).toContain('D6 2 個: 平均 3.5・中央値 3.5・最大 4・最小 3');
  });

  it('Given 自分の伏せた未公開の振り（値が見えている） / When Markdown にする / Then 出目は「伏せて振った」・合計と集計は空で、値はどこにも出ない', () => {
    const md = mdOf([
      rollView({
        expr: '2D6',
        modifier: 0,
        total: 12,
        secret: true,
        revealed: false,
        dice: [
          { sides: 6, color: 'ruby', value: 6 },
          { sides: 6, color: 'ruby', value: 6 },
        ],
      }),
    ]);
    expect(md[4]).toBe('| 1 | あや |  | 2D6 | 伏せて振った |  |  |  |');
    expect(md.join('\n')).not.toContain(' 12 ');
    expect(md.join('\n')).not.toContain('平均');
  });

  it('Given 公開済みの伏せ振り / When Markdown にする / Then ほかの行と同じに値が入る', () => {
    const md = mdOf([rollView({ secret: true, revealed: true })]);
    expect(md[4]).toContain('ルビー 4 3');
    expect(md[4]).toContain('| 8 |');
  });

  it('Given 見える行が無い / When Markdown にする / Then 見出しと表の見出しだけ', () => {
    const md = logMarkdown([], AT).split('\n');
    expect(md).toHaveLength(4);
  });

  it('Given 名前 "a|b" / When Markdown にする / Then 表の欄は 1 つのまま（a\\|b）', () => {
    const md = mdOf([rollView({ by: { id: 'p1', name: 'a|b' } })]);
    expect(md[4]).toContain('| a\\|b |');
    expect(md[4]!.replace(/\\\|/g, '').split('|')).toHaveLength(10);
  });

  it('Given 名前に改行・バッククォート・< を含む / When Markdown にする / Then 行は 1 行のままで、書式にならない', () => {
    const md = mdOf([rollView({ by: { id: 'p1', name: 'a\n`b`<i>' } })]);
    expect(md).toHaveLength(5);
    expect(md[4]).toContain('a \\`b\\`\\<i\\>');
  });
});

describe('escapeName', () => {
  it('Given 表・強調・見出しの記号 / When 逃がす / Then 先頭に \\ が付く', () => {
    expect(escapeName('a|b*c_d#e')).toBe('a\\|b\\*c\\_d\\#e');
  });

  it('Given 行頭の - と 1) / When 逃がす / Then 列に読まれない', () => {
    expect(escapeName('-x')).toBe('\\-x');
    expect(escapeName('1) x')).toBe('1\\) x');
  });
});
