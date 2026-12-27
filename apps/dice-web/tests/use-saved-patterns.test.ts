// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RollSpec } from '@tasuki/dice-core';
import { useSavedPatterns } from '../src/hooks/use-saved-patterns';
import { DICE_PATTERNS_KEY } from '../src/storage/dice-patterns';

const spec: RollSpec = { terms: [{ count: 1, sides: 8, color: 'auto' }], modifier: 0 };

beforeEach(() => localStorage.clear());

/** @requirements #769 レビュー 1 回目 4（2 つのタブで保存しても両方が残り、他のタブの保存が画面に映る） */
describe('useSavedPatterns（タブをまたぐ保存）', () => {
  it('Given 2 つのタブ / When 両方が保存 / Then 端末には両方が残り、後から保存した側の画面にも先の保存が映る', () => {
    const tabA = renderHook(() => useSavedPatterns());
    const tabB = renderHook(() => useSavedPatterns());
    act(() => void tabA.result.current.add('A', spec));
    act(() => void tabB.result.current.add('B', spec));
    const names = (JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '{}') as { items: { name: string }[] }).items.map((p) => p.name);
    expect(names.slice(-2)).toEqual(['A', 'B']);
    expect(tabB.result.current.items.map((p) => p.name).slice(-2)).toEqual(['A', 'B']);
  });

  it('Given 他のタブの保存（storage イベント） / When 届く / Then 画面の一覧が端末の最新になる', () => {
    const tab = renderHook(() => useSavedPatterns());
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [{ id: 'x', name: '外', spec }] }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: DICE_PATTERNS_KEY }));
    });
    expect(tab.result.current.items.map((p) => p.id)).toEqual(['x']);
  });

  it('Given 有効 21 件の保存値 / When 開く / Then 画面は 20 件で出さない件数 1。1 件消すと 21 件目が出て 0 になり、他のタブの保存でも件数が揃う（#769 レビュー 2 回目 8）', () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ id: `p${i}`, name: `札${i}`, spec }));
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: many }));
    const tab = renderHook(() => useSavedPatterns());
    expect(tab.result.current.items).toHaveLength(20);
    expect(tab.result.current.hidden).toBe(1);
    act(() => void tab.result.current.remove('p0'));
    expect(tab.result.current.items).toHaveLength(20);
    expect(tab.result.current.hidden).toBe(0);
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [...many.slice(0, 3), { broken: true }] }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: DICE_PATTERNS_KEY }));
    });
    expect(tab.result.current.items).toHaveLength(3);
    expect(tab.result.current.hidden).toBe(1);
  });

  it('Given 有効 20 件＋合わない 1 件 / When 足す / Then full で、画面の一覧と出さない件数を端末の最新に揃える', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `札${i}`, spec }));
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [...many, { broken: true }] }));
    const tab = renderHook(() => useSavedPatterns());
    let outcome = '';
    act(() => {
      outcome = tab.result.current.add('新', spec).outcome;
    });
    expect(outcome).toBe('full');
    expect(tab.result.current.items).toHaveLength(20);
    expect(tab.result.current.hidden).toBe(1);
  });

  it('Given 無関係な鍵の storage イベント / When 届く / Then 一覧は変わらない', () => {
    const tab = renderHook(() => useSavedPatterns());
    const before = tab.result.current.items;
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [] }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
    });
    expect(tab.result.current.items).toBe(before);
  });
});
