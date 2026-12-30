import { describe, expect, it } from 'vitest';
import type { RollSpec } from '@tasuki/dice-core';
import { acceptsPress, type DoneKind, type PressKind } from '../src/input/press-guard';

/** @requirements #917（終わった直後の押下の守り） */

const PRESSES: readonly PressKind[] = ['roll', 'save', 'edit', 'delete', 'update'];
/** 済んだ直後（500ms 未満）に、何も変えずに押した時（○ = 受ける・× = 受けない）。列は PRESSES の順 */
const TABLE: readonly (readonly [DoneKind, string])[] = [
  //        振る 保存 直す（一覧） 消す この式で直す
  ['saved', /*               */ '○×○○○'],
  ['saved-while-editing', /* */ '××××○'],
  ['updated', /*             */ '××○○○'],
  ['deleted', /*             */ '○○××○'],
  ['edit-started', /*        */ '×××××'],
  ['cleared', /*             */ '○○××○'],
];

const SPEC: RollSpec = { terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 };
const CHANGES = {
  '何も変えない': { spec: SPEC, name: '' },
  '式を変えた': { spec: { ...SPEC }, name: '' },
  '名前を変えた': { spec: SPEC, name: '火球' },
  '枠を開き直した': null,
} as const;

const CASES = TABLE.flatMap(([done, row]) =>
  PRESSES.flatMap((press, column) =>
    [499, 500].flatMap((after) =>
      (Object.keys(CHANGES) as (keyof typeof CHANGES)[]).map((change) => {
        const accepted = row[column] === '○' || after >= 500 || change !== '何も変えない';
        return [done, press, after, change, accepted] as const;
      }),
    ),
  ),
);

describe('終わった直後の押下の守り', () => {
  it.each([
    ['1 回目より大きく前', -60_000, true],
    ['500ms 前', -500, true],
    ['少しだけ前（499ms）', -499, false],
  ])('Given ふつうの保存の直後 / When 「この式を保存」の押した時刻が%s / Then 受ける = %s', (_, after, accepted) => {
    // Given（時刻の起点が違う `click`（コードが作ったもの）は、前の時刻を持ちうる）
    const record = { kind: 'saved' as const, at: 100_000, spec: SPEC, name: '' };
    // When
    const result = acceptsPress(record, { kind: 'save', at: 100_000 + after }, { spec: SPEC, name: '' });
    // Then
    expect(result).toBe(accepted);
  });

  it.each(CASES)('Given %s の直後 / When %s を %ims 後に押す（%s） / Then 受ける = %s', (done, press, after, change, accepted) => {
    // Given（枠を閉じると、済んだ操作の控えは捨てる）
    const now = CHANGES[change];
    const record = now === null ? null : { kind: done, at: 1000, spec: SPEC, name: '' };
    // When
    const result = acceptsPress(record, { kind: press, at: 1000 + after }, now ?? { spec: SPEC, name: '' });
    // Then
    expect(result).toBe(accepted);
  });
});
