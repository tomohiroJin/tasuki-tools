/** 持ち帰りのページの経路（#766）。玄関と道具の両方が読む 1 か所。期待は手で書く。 */
import { describe, expect, it } from 'vitest';
import { choicePathFor, isTakeawayView, takeawayPathFor } from '../src/room/takeaway-path.js';

describe('takeawayPathFor / choicePathFor / isTakeawayView', () => {
  it('Given 英数のルームコード / When 経路を作る / Then /?room=CODE&view=takeaway', () => {
    expect(takeawayPathFor('room-1')).toBe('/?room=room-1&view=takeaway');
  });

  it('Given 日本語・記号のルームコード / When 経路を作る / Then 符号化され、URL で読み戻すと元のコード', () => {
    const path = takeawayPathFor('朝会モブ-a1b2&x=1');
    expect(path.startsWith('/?room=')).toBe(true);
    expect(path.endsWith('&view=takeaway')).toBe(true);
    expect(new URL(`https://tasuki.test${path}`).searchParams.get('room')).toBe('朝会モブ-a1b2&x=1');
  });

  it('Given ルームコード / When 選択画面の経路を作る / Then view を持たない', () => {
    expect(choicePathFor('room-1')).toBe('/?room=room-1');
  });

  it('Given URL / When view を読む / Then takeaway だけが持ち帰りで、無い・別の値は違う', () => {
    expect(isTakeawayView('https://t.test/?room=a&view=takeaway')).toBe(true);
    expect(isTakeawayView('https://t.test/?room=a')).toBe(false);
    expect(isTakeawayView('https://t.test/?room=a&view=history')).toBe(false);
  });
});
