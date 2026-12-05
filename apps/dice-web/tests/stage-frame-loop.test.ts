/**
 * 描くループの判断（#725 3D の Task 6）。全部止まったら描くのを止める・裏のタブでは計算を進めない。
 */
import { describe, expect, it } from 'vitest';
import { mayCompute, needsFrame } from '../src/stage/frame-loop';

describe('needsFrame', () => {
  it('Given どれも偽 / When needsFrame / Then 偽（全部止まったら描くのを止める）', () => {
    expect(needsFrame({ anyRolling: false, anyChoosing: false, resized: false })).toBe(false);
  });

  it.each([
    ['転がっている盤', { anyRolling: true, anyChoosing: false, resized: false }],
    ['選ぶ途中の盤だけ', { anyRolling: false, anyChoosing: true, resized: false }],
    ['区画の大きさが変わった直後だけ', { anyRolling: false, anyChoosing: false, resized: true }],
  ])('Given %s が真 / When needsFrame / Then 真', (_label, input) => {
    expect(needsFrame(input)).toBe(true);
  });
});

describe('mayCompute', () => {
  it('Given hidden / When mayCompute / Then 偽（裏のタブでは計算を始めない）', () => {
    expect(mayCompute('hidden')).toBe(false);
  });

  it('Given visible / When mayCompute / Then 真', () => {
    expect(mayCompute('visible')).toBe(true);
  });
});
