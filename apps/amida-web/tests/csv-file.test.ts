import { describe, expect, it } from 'vitest';
import { resultRows, toCsv } from '@tasuki/amida-core';
import { csvFileName, withBom } from '../src/result/csv-file';
import { revealedRound } from './support/amida-states';

/**
 * @requirements #735 設計 §4.6（CSV は BOM 付き UTF-8・CRLF。ファイル名は dice・track に合わせる）
 */
describe('結果の CSV の保存の形', () => {
  it('Given 手直しのある結果 / When BOM を付ける / Then 先頭が BOM で、手直しの列に「あり」が残る', () => {
    const round = revealedRound({}, { owners: ['p3', 'p2', 'p1'] });
    const csv = withBom(toCsv(resultRows(round)));
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split('\r\n')[0]).toBe('行き先,メンバー,手直し');
    expect(csv).toContain('"朝会","けん","あり"');
  });

  it('Given 2026-12-08 14:05（日本時間） / When ファイル名を作る / Then amida-20261208-1405.csv', () => {
    expect(csvFileName(Date.UTC(2026, 11, 8, 5, 5, 30), 540)).toBe('amida-20261208-1405.csv');
  });
});
