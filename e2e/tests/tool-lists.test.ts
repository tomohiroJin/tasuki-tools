/**
 * E2E の手で書く道具の表に、道具の抜けが無いことを固定する（#856）。
 */
import { describe, expect, it } from 'vitest';
import { PUT_TOOLS } from '../support/takeaway-put';
import { TOOL_IDS } from '../support/tool-lists';

describe('持ち帰りに入れる手順の表', () => {
  it('Given 道具の一覧 / When PUT_TOOLS の道具を読む / Then 全部の道具が 1 回ずつ載っている', () => {
    // Given: 同期サーバーの道具の一覧 / When: 表の道具を読む
    const listed = PUT_TOOLS.map((tool) => tool.id);
    // Then: 抜けた道具は takeaway-put-*.spec.ts が 1 件も流さないまま緑になる
    expect([...listed].sort()).toEqual([...TOOL_IDS].sort());
  });
});
