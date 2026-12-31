/**
 * 「いまどこ」の一行メモ（#941）の文言は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 */
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { ROOM_NOTE_TEXT } from '../src/room/room-note-copy.js';

describe('いまどこの文言は書体の常用の層に収まる', () => {
  it('Given 文言の全部 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const texts = Object.values(ROOM_NOTE_TEXT).map((value) => (typeof value === 'function' ? value(80) : value));
    expect(outsideBase(texts)).toEqual([]);
  });
});
