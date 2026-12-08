/**
 * キーボード操作（#743）の文言は書体の常用の層に収まる（`packages/ui/README.md`）。
 *
 * @requirements #743 §3.6（UI 文言は書体の base 層に収める）
 */
import { describe, expect, it } from 'vitest';
import { FIBONACCI_DECK } from '@tasuki/poker-core';
import { outsideBase } from '@tasuki/test-css/font-base';
import * as copy from '../src/keyboard-copy';
import * as tableCopy from '../src/card-table-key-copy';

describe('見積もりのキーボード操作の文言は書体の常用の層に収まる', () => {
  it('Given 見積もりのキー操作の全文言・行・札を出した読み上げ / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    // Given
    const constants: string[] = [];
    for (const v of Object.values(copy)) if (typeof v === 'string') constants.push(v);
    const texts = [
      ...constants,
      ...copy.ESTIMATE_KEY_ROWS.flatMap((row) => [row.keys, row.label]),
      ...FIBONACCI_DECK.map((card) => copy.votedSpeech(card)),
    ];
    // 対照: 定数が 1 つも拾えないまま空配列で緑に倒れるのを防ぐ
    expect(constants.length).toBeGreaterThanOrEqual(8);
    // When / Then
    expect(outsideBase(texts)).toEqual([]);
  });

  it('Given 文言 / When 読む / Then 設計で決めた値である', () => {
    expect(copy.KEYBOARD_OPEN).toBe('キーボードの近道');
    expect(copy.KEYBOARD_TOGGLE).toBe('キーで操作する');
    expect(copy.KEYBOARD_NOTE).toBe('入力の欄にいる間と、ダイアログが開いている間は使えません。');
    expect(copy.REASON_OFFLINE).toBe('いまは操作できません（接続していません）');
    expect(copy.REASON_SPECTATING).toBe('見学中は投票できません');
    expect(copy.REASON_AFTER_REVEAL).toBe('公開のあとはカードを選べません');
    expect(copy.REASON_ALREADY_REVEALED).toBe('もう公開しています');
    expect(copy.REASON_NOT_REVEALED).toBe('まだ公開していません');
    expect(copy.ESTIMATE_KEY_ROWS).toEqual([
      { keys: '1〜9・0', label: 'カードを選ぶ（前から順に）' },
      { keys: 'R', label: '票を公開する' },
      { keys: 'V', label: '再投票' },
      { keys: 'N', label: '次のアイテムへ' },
    ]);
  });

  it('Given 数字・?・コーヒーの札 / When 選んだ読み上げを見る / Then 札の値とコーヒーで読む', () => {
    const five = FIBONACCI_DECK.find((c) => c.kind === 'number' && c.value === 5);
    const question = FIBONACCI_DECK.find((c) => c.kind === 'question');
    const coffee = FIBONACCI_DECK.find((c) => c.kind === 'coffee');
    if (five === undefined || question === undefined || coffee === undefined) throw new Error('デッキに札が無い');
    expect(copy.votedSpeech(five)).toBe('「5」を選びました');
    expect(copy.votedSpeech(question)).toBe('「?」を選びました');
    expect(copy.votedSpeech(coffee)).toBe('「コーヒー」を選びました');
  });
});

describe('隠しモードのキーボード操作の文言は書体の常用の層に収まる', () => {
  it('Given 隠しモードのキー操作の全文言・行・カードの読み上げ / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    // Given
    const constants: string[] = [];
    for (const v of Object.values(tableCopy)) if (typeof v === 'string') constants.push(v);
    const texts = [
      ...constants,
      ...tableCopy.TABLE_KEY_ROWS.flatMap((row) => [row.keys, row.label]),
      ...(['S', 'H', 'D', 'C'] as const).flatMap((suit) => [
        tableCopy.pickSpeech({ suit, rank: 14 }, true),
        tableCopy.pickSpeech({ suit, rank: 10 }, false),
      ]),
    ];
    // 対照: 定数が 1 つも拾えないまま空配列で緑に倒れるのを防ぐ
    expect(constants.length).toBeGreaterThanOrEqual(5);
    // When / Then
    expect(outsideBase(texts)).toEqual([]);
  });

  it('Given 文言 / When 読む / Then 設計で決めた値である', () => {
    expect(tableCopy.TABLE_REASON_EXCHANGED).toBe('チェンジは済んでいます');
    expect(tableCopy.TABLE_REASON_NOT_PLAYER).toBe('この手には加わっていません');
    expect(tableCopy.TABLE_REASON_NOT_SHOWN).toBe('全員の手が開いてから押せます');
    expect(tableCopy.TABLE_REASON_SHOWN).toBe('全員の手が開きました');
    expect(tableCopy.TABLE_REASON_WAITING).toBe('結果を待っています');
    expect(tableCopy.TABLE_KEY_ROWS.map((r) => r.keys)).toEqual(['1〜5', 'Enter', 'K', 'A']);
    expect(tableCopy.pickSpeech({ suit: 'H', rank: 14 }, true)).toBe('ハートのAを選びました');
    expect(tableCopy.pickSpeech({ suit: 'H', rank: 14 }, false)).toBe('ハートのAを外しました');
  });
});
