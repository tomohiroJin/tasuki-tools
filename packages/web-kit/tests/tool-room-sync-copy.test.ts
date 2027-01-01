/**
 * ツールの部屋の同期が出す文（#856）。文言の正本は `sync/tool-room-sync-copy.ts` の 1 か所（アプリに写しを書かない）。
 *
 * 既定のエラーの文は timer・poker の core と同じ文にそろえてある（#378）。core は 1 つの定数を共有できない
 * （`docs/adr/0017`）ので、それぞれのテストが同じ文を固定する。core の 2 つは
 * `apps/tasuki-sync/test/default-error-text.test.ts` が見る。
 */
import { describe, expect, it } from 'vitest';
import { TOOL_ROOM_SYNC_TEXT, retryNoticeLine } from '../src/sync/tool-room-sync-copy.js';
import { baseFaces, outsideBase } from '@tasuki/test-css/font-base';

describe('ツールの部屋の同期の文', () => {
  it('Given 既定のエラーの文 / When 見る / Then ほかのツールと同じ句点なしの文', () => {
    expect(TOOL_ROOM_SYNC_TEXT.defaultError).toBe('操作を完了できませんでした');
  });

  it('Given 混雑の文 2 つ / When 見る / Then 待ちは入り直していること、使い切りは参加できないことを伝える', () => {
    expect(TOOL_ROOM_SYNC_TEXT.retryWaiting).toBe('参加を待っています。自動で入り直しています…');
    expect(TOOL_ROOM_SYNC_TEXT.retryExhausted).toBe('参加できません。時間をおいてから再読込してください');
  });

  it('Given fonts.css / When 常用の層の面を読む / Then 3 つの太さが見つかる', () => {
    expect([...baseFaces().keys()].sort()).toEqual(['zkgn-400-base.woff2', 'zkgn-500-base.woff2', 'zkgn-700-base.woff2']);
  });

  it('Given 混雑の知らせ 2 つ / When 1 行の文にする / Then 待ちと使い切りを短く言い分け、常用の層に収まる', () => {
    const waiting = retryNoticeLine(TOOL_ROOM_SYNC_TEXT.retryWaiting);
    const exhausted = retryNoticeLine(TOOL_ROOM_SYNC_TEXT.retryExhausted);
    expect(waiting).toBe('参加を待っています…');
    expect(exhausted).toBe('参加できません。再読込してください');
    expect(outsideBase([waiting, exhausted])).toEqual([]);
  });

  it('Given 同期の文 3 つ / When 常用の層の範囲に当てる / Then 外れる字は無く、件数は 3', () => {
    const texts = Object.values(TOOL_ROOM_SYNC_TEXT);
    expect(texts).toHaveLength(3);
    expect(outsideBase(texts)).toEqual([]);
  });
});
