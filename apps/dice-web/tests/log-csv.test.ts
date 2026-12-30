/**
 * @requirements #725 設計 §12.5（CSV で保存。未公開の伏せた出目は本人の端末でも入れない・数式として読まれる字を無害にする）
 * 出力の行（`exportRowsOf`）も、ここで確かめる（Markdown と CSV が同じ行を読む）。
 */
import { describe, expect, it } from 'vitest';
import { exportRowsOf } from '../src/result/export-rows';
import { CSV_COLUMNS, csvField, csvFileName, logCsv } from '../src/result/log-csv';
import { hiddenRoll, rollView } from './support/dice-states';

const BOM = '﻿';
const all = () => true;

/** 本人（p1）が伏せて振った未公開の 2D6。本人の画面なので値が見えている */
const ownHidden = () =>
  rollView({
    id: 'h1',
    expr: '2D6',
    modifier: 0,
    total: 12,
    secret: true,
    revealed: false,
    dice: [
      { sides: 6, color: 'ruby', value: 6 },
      { sides: 6, color: 'ruby', value: 6 },
    ],
  });

function lines(csv: string): string[] {
  return csv.slice(BOM.length).split('\r\n').filter((l) => l !== '');
}

describe('exportRowsOf', () => {
  it('Given 転がっている振り（shown が偽） / When 書き出す / Then 行に入らない', () => {
    const rolls = [rollView({ id: 'a' }), rollView({ id: 'b', elapsedMs: 0 })];
    const rows = exportRowsOf(rolls, (roll) => roll.id === 'a');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.seq).toBe(1);
  });

  it('Given 3 件 / When 書き出す / Then 古い順に 1 から振る', () => {
    const rows = exportRowsOf([rollView({ id: 'a' }), rollView({ id: 'b' }), rollView({ id: 'c' })], all);
    expect(rows.map((r) => r.seq)).toEqual([1, 2, 3]);
  });

  it('Given 自分の伏せた未公開の振り（値が見えている） / When 書き出す / Then 出目・合計・集計を持たない', () => {
    const [row] = exportRowsOf([ownHidden()], all);
    expect(row!.state).toBe('hidden');
    expect(row!.total).toBeUndefined();
    expect(row!.summary).toEqual([]);
    expect(row!.dice.every((d) => !('value' in d))).toBe(true);
    expect(row!.dice.map((d) => d.color)).toEqual(['ruby', 'ruby']);
  });

  it('Given 公開済みの伏せ振り / When 書き出す / Then 値と集計が入り、状態は revealed', () => {
    const [row] = exportRowsOf([{ ...ownHidden(), revealed: true }], all);
    expect(row!.state).toBe('revealed');
    expect(row!.total).toBe(12);
    expect(row!.dice.map((d) => d.value)).toEqual([6, 6]);
    expect(row!.summary).toHaveLength(1);
  });

  it('Given サーバーが誤って値を載せた他人の伏せた未公開の振り / When 書き出す / Then 入れない', () => {
    const leaked = { ...hiddenRoll(), total: 17, dice: [{ sides: 20 as const, color: 'ruby' as const, value: 17 }] };
    const [row] = exportRowsOf([leaked], all);
    expect(row!.state).toBe('hidden');
    expect(row!.total).toBeUndefined();
    expect(row!.dice[0]).not.toHaveProperty('value');
  });
});

describe('logCsv', () => {
  it('Given 行 2 つ / When CSV にする / Then 先頭は BOM、行末は CRLF、1 行目は列の見出し', () => {
    const csv = logCsv(exportRowsOf([rollView({ id: 'a' }), rollView({ id: 'b' })], all));
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(lines(csv)[0]).toBe('seq,roller,name,expr,values,colors,modifier,total,secret');
    expect(CSV_COLUMNS.join(',')).toBe('seq,roller,name,expr,values,colors,modifier,total,secret');
    expect(lines(csv)).toHaveLength(3);
  });

  it('Given 自分の伏せた未公開の 2D6 の 6・6（自分の端末・値が見えている） / When 書き出す / Then values と total は空・secret は hidden・colors は「ルビー ルビー」', () => {
    const csv = logCsv(exportRowsOf([ownHidden()], all));
    expect(lines(csv)[1]).toBe('"1","あや","","2D6","","ルビー ルビー","0","","hidden"');
    expect(csv).not.toContain('12');
  });

  it('Given 公開済みの伏せ振り / When 書き出す / Then values は "6 6"・total は "12"・secret は revealed', () => {
    const csv = logCsv(exportRowsOf([{ ...ownHidden(), revealed: true }], all));
    expect(lines(csv)[1]).toBe('"1","あや","","2D6","6 6","ルビー ルビー","0","12","revealed"');
  });

  it('Given 伏せていない振り / When 書き出す / Then secret は no', () => {
    const csv = logCsv(exportRowsOf([rollView()], all));
    expect(lines(csv)[1]).toBe('"1","あや","","2D6+1","4 3","ルビー ルビー","1","8","no"');
  });

  it.each(['=cmd|x', '+1', '-1', '@x', '\tx'])('Given 名前 %j / When CSV にする / Then roller の欄は先頭に \' が付く', (name) => {
    const csv = logCsv(exportRowsOf([rollView({ by: { id: 'p1', name } })], all));
    expect(csv).toContain(`"'${name}"`);
  });

  it('Given " と改行とカンマを含む名前 / When CSV にする / Then 引用符は二重にして 1 欄に収まる', () => {
    const csv = logCsv(exportRowsOf([rollView({ by: { id: 'p1', name: 'a"b,\nc' } })], all));
    expect(csv).toContain('"a""b,\nc"');
    expect(csv.split('\r\n').filter((l) => l.startsWith('"1"'))).toHaveLength(1);
  });

  it('Given 修正値 -7・合計が負 / When CSV にする / Then 数の欄は "-7"・"-3" で \' が付かない', () => {
    const csv = logCsv(
      exportRowsOf(
        [rollView({ modifier: -7, total: -3, expr: '1D6-7', dice: [{ sides: 6, color: 'ruby', value: 4 }] })],
        all,
      ),
    );
    expect(lines(csv)[1]).toBe('"1","あや","","1D6-7","4","ルビー","-7","-3","no"');
    expect(csv).not.toContain("'-");
  });

  it('Given D100 と色違いの項 / When CSV にする / Then 出目は式の項の順・色の名前は出目と同じ順', () => {
    const csv = logCsv(
      exportRowsOf(
        [
          rollView({
            expr: '1D100+1D8',
            modifier: 0,
            total: 108,
            dice: [
              { sides: 100, color: 'sapphire', value: 100 },
              { sides: 8, color: 'amber', value: 8 },
            ],
          }),
        ],
        all,
      ),
    );
    expect(lines(csv)[1]).toBe('"1","あや","","1D100+1D8","100 8","サファイア アンバー","0","108","no"');
  });

  it('Given 見える行が無い / When CSV にする / Then 見出しの行だけ', () => {
    expect(logCsv([])).toBe(`${BOM}seq,roller,name,expr,values,colors,modifier,total,secret\r\n`);
  });
});

describe('csvField', () => {
  it('Given 先頭が = の値 / When 欄にする / Then \' を付けて " で囲む', () => {
    expect(csvField('=1+1')).toBe('"\'=1+1"');
  });
});

describe('csvFileName', () => {
  it('Given 2026-12-05T05:05Z・540 分 / When csvFileName / Then dice-20261205-1405.csv', () => {
    expect(csvFileName(Date.UTC(2026, 11, 5, 5, 5), 540)).toBe('dice-20261205-1405.csv');
  });
});
