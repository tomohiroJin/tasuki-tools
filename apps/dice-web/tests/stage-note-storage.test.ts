// @vitest-environment jsdom
/**
 * 「動きを減らす」の知らせを閉じたことの記憶（#898）。閉じたことだけを覚える。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { STAGE_NOTE_KEY, isReducedMotionNoteDismissed, saveReducedMotionNoteDismissed } from '../src/storage/stage-note';

beforeEach(() => localStorage.clear());

describe('「動きを減らす」の知らせを閉じたことの記憶', () => {
  it('Given 保存が無い / When 読む / Then 閉じていない', () => {
    expect(isReducedMotionNoteDismissed()).toBe(false);
  });

  it('Given 閉じたことを書く / When 読む / Then 閉じている。書くのは版と理由の名前だけ', () => {
    expect(saveReducedMotionNoteDismissed()).toBe(true);
    expect(isReducedMotionNoteDismissed()).toBe(true);
    expect(JSON.parse(localStorage.getItem(STAGE_NOTE_KEY) ?? '')).toEqual({ version: 1, items: ['reducedMotion'] });
  });

  it('Given 2 回書く / When 読む / Then 項は増えない', () => {
    saveReducedMotionNoteDismissed();
    saveReducedMotionNoteDismissed();
    expect(JSON.parse(localStorage.getItem(STAGE_NOTE_KEY) ?? '')).toEqual({ version: 1, items: ['reducedMotion'] });
  });

  it.each([
    ['壊れた JSON', '{'],
    ['先の版', JSON.stringify({ version: 2, items: [] })],
  ])('Given %s の保存 / When 読んで書く / Then 閉じていない扱いで、上書きしない', (_name, stored) => {
    localStorage.setItem(STAGE_NOTE_KEY, stored);
    expect(isReducedMotionNoteDismissed()).toBe(false);
    expect(saveReducedMotionNoteDismissed()).toBe(false);
    expect(localStorage.getItem(STAGE_NOTE_KEY)).toBe(stored);
  });

  it('Given 保存先が無い / When 読む・書く / Then 投げず、false', () => {
    expect(isReducedMotionNoteDismissed(null)).toBe(false);
    expect(saveReducedMotionNoteDismissed(null)).toBe(false);
  });
});
