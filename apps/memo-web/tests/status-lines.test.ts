/**
 * 状態の行の文の長さ（#956）。行は幅 320px・字 100% で、右端の「このメモを消す」「ぶら下げる」と並んで 1 行に収める。
 * 折れると入力欄が下がる。上限は実 Chromium で測った幅から決めた（文は 1 字 13px。右端のボタンを除いた残りは
 * 181px、操作のボタン「元に戻す」なども並ぶと 117px 前後）。
 */
import { describe, expect, it } from 'vitest';
import { MEMO_DOMAIN_ERROR_CODES } from '@tasuki/memo-core';
import { connectionNoticeLine } from '@tasuki/web-kit/room';
import { retryNoticeLine, TOOL_ROOM_SYNC_TEXT } from '@tasuki/web-kit/sync';
import * as copy from '../src/copy';
import { editReason } from '../src/edit';

/** 全角を 1、半角を 0.5 と数える */
const width = (text: string): number => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x80 ? 0.5 : 1), 0);

/** 状態の行に出ない文。**copy.ts に文を足したら、ここか状態の行の列のどちらかに入れる** */
const ELSEWHERE = new Set<unknown>([
  'PAGE_HEADING', 'CLOSE_BUTTON', 'LIST_LABEL', 'EMPTY_LIST', 'SEPARATOR', 'COMPOSER_LABEL', 'KEYWORD_LABEL', 'BODY_LABEL',
  'ADD_BUTTON', 'NOTICE_EPHEMERAL', 'NOTICE_SECRET', 'SEE_BUTTON', 'UNSENT_LABEL', 'RESTORE_BUTTON', 'DISCARD_BUTTON',
  'RESTORE_BLOCKED', 'RESTORE_BLOCKED_EDITING', 'SENDING', 'UNCONFIRMED', 'CHILD_NOT_ADDED', 'CHILD_NOT_SENT', 'EDIT_BUTTON',
  'EDITING_SUFFIX', 'COMPOSER_EDIT_LABEL', 'SAVE_BUTTON', 'ADD_AS_NEW_BUTTON', 'CANCEL_BUTTON', 'REMOVE_BUTTON', 'UNDO_BUTTON',
  'SORT_LABEL', 'SORT_TIME', 'SORT_KEYWORD', 'UNSORT_BUTTON', 'UNSORT_SHORT', 'MOVE_BAR_LABEL', 'MOVE_UP', 'MOVE_DOWN', 'NEST',
  'UNNEST', 'MOVED_MANY', 'ROOM_SECTION', 'DESTINATION_PREFIX',
  'MOVED_UP', 'MOVED_DOWN', 'NESTED', 'UNNESTED',
  // 持ち出し（入力欄の下。状態の行には出ない）
  'TAKEOUT_LABEL', 'NAMES_LABEL', 'COPY_BUTTON', 'COPY_DONE', 'COPY_FAILED', 'COPY_MANUAL_FIELD',
]);

describe('状態の行の文', () => {
  it('Given copy.ts の文 / When 分ける / Then 状態の行に出る文は列にあり、残りは出ない文の列にある', () => {
    const listed = new Set([...copy.STATUS_BESIDE, ...copy.STATUS_WITH_ACTION, ...copy.STATUS_ALONE]);
    const unsorted = Object.entries(copy).flatMap(([name, value]) =>
      typeof value === 'string' && !listed.has(value) && !ELSEWHERE.has(name) ? [name] : [],
    );
    expect(unsorted).toEqual([]);
  });

  it('Given 右端のボタンと並ぶ文と断った理由 / When 長さを数える / Then 13.5 字まで', () => {
    const reasons = [...MEMO_DOMAIN_ERROR_CODES, 'RATE_LIMITED', 'NOT_IN_ROOM'].map((code) => editReason(code as 'MEMO_GONE'));
    expect([...copy.STATUS_BESIDE, ...reasons].filter((text) => width(text) > 13.5)).toEqual([]);
  });

  it('Given web-kit から来る接続の文 / When 長さを数える / Then 13.5 字まで', () => {
    const lines = [
      ...(['reconnecting', 'unreachable', 'stale'] as const).map(connectionNoticeLine),
      retryNoticeLine(TOOL_ROOM_SYNC_TEXT.retryWaiting),
      retryNoticeLine(TOOL_ROOM_SYNC_TEXT.retryExhausted),
    ];
    expect(lines.filter((text) => width(text) > 13.5)).toEqual([]);
  });

  it('Given 操作のボタンも並ぶ文 / When 長さを数える / Then 9 字まで', () => {
    expect([...copy.STATUS_WITH_ACTION, copy.unsentCount(999)].filter((text) => width(text) > 9)).toEqual([]);
  });

  it('Given ほかに何も並ばない文 / When 長さを数える / Then 22 字まで', () => {
    expect(copy.STATUS_ALONE.filter((text) => width(text) > 22)).toEqual([]);
  });
});
