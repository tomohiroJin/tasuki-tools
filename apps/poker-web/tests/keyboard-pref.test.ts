/**
 * キーボード操作の入・切の記憶（#743）。偽の `Storage` で端末 I/O を見る。
 *
 * @requirements #743 K-17
 */
import { describe, expect, it } from 'vitest';
import { KEYBOARD_PREF_KEY, loadKeyboardEnabled, saveKeyboardEnabled } from '../src/storage/keyboard-pref';

/** 最小の偽の保存先 */
class FakeStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('キーボード操作の入・切の記憶', () => {
  it('Given 何も覚えていない / When 読む / Then 入', () => {
    expect(loadKeyboardEnabled(new FakeStorage())).toBe(true);
  });

  it('Given 切を覚えた / When 読み直す / Then 切', () => {
    const storage = new FakeStorage();
    expect(saveKeyboardEnabled(false, storage)).toBe(true);
    expect(loadKeyboardEnabled(storage)).toBe(false);
  });

  it('Given 入に戻した / When 読み直す / Then 入', () => {
    const storage = new FakeStorage();
    saveKeyboardEnabled(false, storage);
    expect(saveKeyboardEnabled(true, storage)).toBe(true);
    expect(loadKeyboardEnabled(storage)).toBe(true);
  });

  it('Given 保存の鍵 / When 見る / Then tasuki.poker.keyboard', () => {
    expect(KEYBOARD_PREF_KEY).toBe('tasuki.poker.keyboard');
  });

  it.each([
    ['壊れた JSON', '{not json'],
    ['先の版', JSON.stringify({ version: 2, items: ['off'] })],
    ['知らない値', JSON.stringify({ version: 1, items: ['maybe'] })],
    ['空の列', JSON.stringify({ version: 1, items: [] })],
  ])('Given %s の保存 / When 読む / Then 入', (_label, raw) => {
    const storage = new FakeStorage();
    storage.setItem(KEYBOARD_PREF_KEY, raw);
    expect(loadKeyboardEnabled(storage)).toBe(true);
  });

  it.each([
    ['壊れた JSON', '{not json'],
    ['先の版', JSON.stringify({ version: 2, items: ['off'] })],
  ])('Given 読めない保存（%s） / When 書く / Then 上書きせず失敗を返す', (_label, raw) => {
    const storage = new FakeStorage();
    storage.setItem(KEYBOARD_PREF_KEY, raw);
    expect(saveKeyboardEnabled(false, storage)).toBe(false);
    expect(storage.getItem(KEYBOARD_PREF_KEY)).toBe(raw);
  });

  it('Given 保存先が無い / When 読む・書く / Then 入・失敗', () => {
    expect(loadKeyboardEnabled(null)).toBe(true);
    expect(saveKeyboardEnabled(false, null)).toBe(false);
  });
});
