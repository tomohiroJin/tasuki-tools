import { describe, expect, it } from 'vitest';
import { tableKeyAction, type TableKeyState } from '../src/card-table-keys';
import { REASON_OFFLINE } from '../src/keyboard-copy';
import {
  TABLE_REASON_EXCHANGED,
  TABLE_REASON_NOT_PLAYER,
  TABLE_REASON_NOT_SHOWN,
  TABLE_REASON_SHOWN,
  TABLE_REASON_WAITING,
} from '../src/card-table-key-copy';

const exchanging: TableKeyState = { shown: false, player: true, canExchange: true, offline: false, waiting: false };
const shown: TableKeyState = { shown: true, player: true, canExchange: false, offline: false, waiting: false };

/**
 * @requirements #743 K-8〜K-12, K-14
 */
describe('隠しモードの近道の判定', () => {
  it.each([
    ['1', 0],
    ['2', 1],
    ['3', 2],
    ['4', 3],
    ['5', 4],
  ] as const)('Given チェンジできる / When %s を押す / Then 手の位置 %i を選ぶ・外す', (key, index) => {
    expect(tableKeyAction(key, exchanging)).toEqual({ type: 'toggle', index });
  });

  it('Given チェンジできる / When 6〜9・0・R・V・N を押す / Then 何もしない', () => {
    for (const k of ['6', '7', '8', '9', '0', 'r', 'v', 'n'] as const) {
      expect(tableKeyAction(k, exchanging)).toBeNull();
    }
  });

  it('Given チェンジできる / When Enter・K を押す / Then チェンジ・このまま', () => {
    expect(tableKeyAction('enter', exchanging)).toEqual({ type: 'exchange' });
    expect(tableKeyAction('k', exchanging)).toEqual({ type: 'keep' });
  });

  it('Given チェンジ済み / When 1・Enter・K を押す / Then 済んでいると伝える', () => {
    const done = { ...exchanging, canExchange: false };
    for (const k of ['1', 'enter', 'k'] as const) {
      expect(tableKeyAction(k, done)).toEqual({ type: 'refuse', reason: TABLE_REASON_EXCHANGED });
    }
  });

  it('Given 手に加わっていない / When 1 を押す / Then 加わっていないと伝える', () => {
    const watcher = { ...exchanging, player: false, canExchange: false };
    expect(tableKeyAction('1', watcher)).toEqual({ type: 'refuse', reason: TABLE_REASON_NOT_PLAYER });
  });

  it('Given 開く前 / When A を押す / Then 開いてから押せると伝える', () => {
    expect(tableKeyAction('a', exchanging)).toEqual({ type: 'refuse', reason: TABLE_REASON_NOT_SHOWN });
  });

  it('Given 開いた後 / When A・1 を押す / Then もう一度・開いたと伝える', () => {
    expect(tableKeyAction('a', shown)).toEqual({ type: 'again' });
    expect(tableKeyAction('1', shown)).toEqual({ type: 'refuse', reason: TABLE_REASON_SHOWN });
  });

  it('Given 返事を待っている / When A・1・Enter を押す / Then 送らず、待っていると伝える', () => {
    const waiting = { ...exchanging, waiting: true };
    for (const k of ['1', 'enter', 'a'] as const) {
      expect(tableKeyAction(k, waiting)).toEqual({ type: 'refuse', reason: TABLE_REASON_WAITING });
    }
    expect(tableKeyAction('a', { ...shown, waiting: true })).toEqual({ type: 'refuse', reason: TABLE_REASON_WAITING });
  });

  it('Given 接続が切れている / When A・1 を押す / Then 送らず、接続していないと伝える', () => {
    const offline = { ...shown, offline: true };
    expect(tableKeyAction('a', offline)).toEqual({ type: 'refuse', reason: REASON_OFFLINE });
    expect(tableKeyAction('1', { ...exchanging, offline: true })).toEqual({ type: 'refuse', reason: REASON_OFFLINE });
  });
});
