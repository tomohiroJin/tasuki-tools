/**
 * E2E が使う道具の一覧の読み取りと、手で書く道具の表に抜けが無いことを固定する（#856）。
 */
import { describe, expect, it } from 'vitest';
import { PUT_TOOLS } from '../support/takeaway-put';
import { parseToolIds, TOOL_IDS } from '../support/tool-lists';

const A = 'export const TOOL_A = "a";\n';
const B = 'export const TOOL_B = "b";\n';
const listOf = (body: string): string => `export const TOOL_HUB: string | null = null;\nexport const TOOL_IDS = [${body}] as const;\n`;

describe('道具の一覧の読み取り', () => {
  it('Given 定数と一覧 / When 読む / Then 一覧の並びで返し、コメントの中は読まない', () => {
    // Given
    const comments = '/*\nexport const TOOL_IDS = [TOOL_OLD] as const;\n*/\n// export const TOOL_C = "c";\n';
    // When
    const ids = parseToolIds(comments + A + B + listOf('\n  TOOL_B, // 後から足した\n  TOOL_A,\n'));
    // Then
    expect(ids).toEqual(['b', 'a']);
  });

  it.each([
    ['一覧が空', A + listOf('')],
    ['一覧が無い', A],
    ['一覧に入れ忘れた定数', A + B + listOf('TOOL_A')],
    ['一覧に無い定数名', A + listOf('TOOL_X')],
    ['同じ定数が 2 回', A + B + listOf('TOOL_A, TOOL_A')],
    ['同じ綴りの定数', A + 'export const TOOL_B = "a";\n' + listOf('TOOL_A, TOOL_B')],
    ['読めない形の定数', A + "export const TOOL_B = 'b' as string;\n" + listOf('TOOL_A')],
  ])('Given %s / When 読む / Then 一部を返さずに投げる', (_label, source) => {
    // Given: 上の表の壊れたソース / When: 読む
    const read = (): string[] => parseToolIds(source);
    // Then
    expect(read).toThrow('道具の一覧');
  });
});

describe('持ち帰りに入れる手順の表', () => {
  it('Given 道具の一覧 / When PUT_TOOLS の道具を読む / Then 全部の道具が 1 回ずつ載っている', () => {
    // Given: 同期サーバーの道具の一覧 / When: 表の道具を読む
    const listed = PUT_TOOLS.map((tool) => tool.id);
    // Then: 抜けた道具は takeaway-put-*.spec.ts が 1 件も流さないまま緑になる
    // メモ（#956）は、持ち帰りに入れる口がまだ無い。口を足す変更で、PUT_TOOLS に足してこの除外を外す
    expect([...listed].sort()).toEqual(TOOL_IDS.filter((id) => id !== 'memo').sort());
  });
});
