import { describe, expect, it } from 'vitest';
import { FIBONACCI_DECK } from '@tasuki/poker-core';
import { deckKeyHint, estimateKeyAction, type EstimateKeyState } from '../src/estimate-keys';
import {
  REASON_AFTER_REVEAL,
  REASON_ALREADY_REVEALED,
  REASON_NOT_REVEALED,
  REASON_OFFLINE,
  REASON_SPECTATING,
} from '../src/keyboard-copy';

const voting: EstimateKeyState = { phase: 'voting', offline: false, spectating: false };
const revealed: EstimateKeyState = { phase: 'revealed', offline: false, spectating: false };

/**
 * @requirements #743 K-1〜K-7, K-8
 */
describe('見積もりの近道の判定', () => {
  it('Given 投票中 / When 1〜9・0 を押す / Then デッキの前から順の札を出す（0 は 10 枚目の ☕）', () => {
    // Given / When / Then
    expect(estimateKeyAction('1', voting)).toEqual({ type: 'vote', card: { kind: 'number', value: 0 } });
    expect(estimateKeyAction('4', voting)).toEqual({ type: 'vote', card: { kind: 'number', value: 3 } });
    expect(estimateKeyAction('9', voting)).toEqual({ type: 'vote', card: { kind: 'question' } });
    expect(estimateKeyAction('0', voting)).toEqual({ type: 'vote', card: { kind: 'coffee' } });
  });

  it('Given 投票中 / When 1〜9・0 を順に押す / Then デッキの 10 枚が前から順に出る', () => {
    const cards = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((k) => estimateKeyAction(k as '1', voting));
    expect(cards).toEqual(FIBONACCI_DECK.map((card) => ({ type: 'vote', card })));
  });

  it('Given 投票中の見学者 / When 5 を押す / Then 札を出さず、見学中は投票できないと伝える', () => {
    expect(estimateKeyAction('5', { ...voting, spectating: true })).toEqual({ type: 'refuse', reason: REASON_SPECTATING });
  });

  it('Given 投票中の見学者 / When R を押す / Then 公開する', () => {
    expect(estimateKeyAction('r', { ...voting, spectating: true })).toEqual({ type: 'reveal' });
  });

  it('Given 開票後 / When 3 を押す / Then 公開のあとは選べないと伝える', () => {
    expect(estimateKeyAction('3', revealed)).toEqual({ type: 'refuse', reason: REASON_AFTER_REVEAL });
  });

  it('Given 開票後 / When R を押す / Then もう公開していると伝える', () => {
    expect(estimateKeyAction('r', revealed)).toEqual({ type: 'refuse', reason: REASON_ALREADY_REVEALED });
  });

  it('Given 投票中 / When V・N を押す / Then まだ公開していないと伝える', () => {
    expect(estimateKeyAction('v', voting)).toEqual({ type: 'refuse', reason: REASON_NOT_REVEALED });
    expect(estimateKeyAction('n', voting)).toEqual({ type: 'refuse', reason: REASON_NOT_REVEALED });
  });

  it('Given 開票後 / When V・N を押す / Then 再投票・次へになる', () => {
    expect(estimateKeyAction('v', revealed)).toEqual({ type: 'revote' });
    expect(estimateKeyAction('n', revealed)).toEqual({ type: 'next' });
  });

  it.each([['voting'], ['revealed']] as const)('Given 接続が切れている（%s） / When 5・R・V・N を押す / Then 送らず、接続していないと伝える', (phase) => {
    const offline: EstimateKeyState = { phase, offline: true, spectating: false };
    for (const k of ['5', 'r', 'v', 'n'] as const) {
      expect(estimateKeyAction(k, offline)).toEqual({ type: 'refuse', reason: REASON_OFFLINE });
    }
  });

  it.each([['absent'], ['table']] as const)('Given 入室前・隠しモード（%s） / When 5・R・V・N を押す / Then 何もしない', (phase) => {
    for (const k of ['5', 'r', 'v', 'n'] as const) {
      expect(estimateKeyAction(k, { phase, offline: false, spectating: false })).toBeNull();
      expect(estimateKeyAction(k, { phase, offline: true, spectating: false })).toBeNull();
    }
  });

  it('Given 見積もり / When K・A・Enter を押す / Then 何もしない', () => {
    for (const k of ['k', 'a', 'enter'] as const) {
      expect(estimateKeyAction(k, voting)).toBeNull();
      expect(estimateKeyAction(k, revealed)).toBeNull();
    }
  });

  it('Given 札の位置 / When 番号を引く / Then 1〜9 と 0、範囲の外は無し', () => {
    expect(deckKeyHint(0)).toBe('1');
    expect(deckKeyHint(8)).toBe('9');
    expect(deckKeyHint(9)).toBe('0');
    expect(deckKeyHint(-1)).toBeNull();
    expect(deckKeyHint(10)).toBeNull();
  });
});
