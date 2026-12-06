/**
 * GPU の資源の袋（#725 3D の Task 6）。片付けで袋の全部を解く。
 */
import { describe, expect, it, vi } from 'vitest';
import { createResourceBag } from '../src/stage/resource-bag';

describe('createResourceBag', () => {
  it('Given 3 つの資源を入れた袋 / When 解く / Then 3 つとも dispose が 1 回ずつ呼ばれ、2 度目は何も呼ばない', () => {
    const bag = createResourceBag();
    const items = [{ dispose: vi.fn() }, { dispose: vi.fn() }, { dispose: vi.fn() }];
    for (const item of items) bag.add(item);
    expect(bag.size).toBe(3);
    bag.disposeAll();
    bag.disposeAll();
    for (const item of items) expect(item.dispose).toHaveBeenCalledTimes(1);
  });

  it('Given add / When 入れる / Then 入れたものをそのまま返す', () => {
    const item = { dispose: vi.fn() };
    expect(createResourceBag().add(item)).toBe(item);
  });

  it('Given 1 つが投げる / When 解く / Then 残りも解き、最初の失敗を投げ直す', () => {
    const bag = createResourceBag();
    const bad = { dispose: vi.fn(() => { throw new Error('壊れた'); }) };
    const good = { dispose: vi.fn() };
    bag.add(good);
    bag.add(bad);
    expect(() => bag.disposeAll()).toThrow('壊れた');
    expect(good.dispose).toHaveBeenCalledTimes(1);
  });

  it('Given 解いた後の袋 / When 入れる / Then その場で解く（取り残さない）', () => {
    const bag = createResourceBag();
    bag.disposeAll();
    const late = { dispose: vi.fn() };
    bag.add(late);
    expect(late.dispose).toHaveBeenCalledTimes(1);
  });
});
