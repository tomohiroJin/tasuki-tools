import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import type { DieView } from '@tasuki/dice-core';
import { RollLog } from '../src/components/RollLog';
import { rollView } from './support/dice-states';

const dice = (sides: 6 | 20, values: number[]): DieView[] => values.map((value) => ({ sides, color: 'ruby', value }));

/**
 * @requirements #725 設計 §6.3（結果の画面の文字も書体の base 層に収める。集計・当たりの印）
 */
describe('描いた結果の文字は書体の常用の層に収まる', () => {
  it.each([
    ['集計つきの行', rollView({ expr: '3D6', dice: dice(6, [4, 4, 5]), modifier: 0, total: 13, elapsedMs: 1000 })],
    ['面が 2 つの集計', rollView({ expr: '2D6+2D20', dice: [...dice(6, [1, 2]), ...dice(20, [7, 20])], modifier: 0, total: 30, elapsedMs: 1000 })],
    ['全部最大の印', rollView({ expr: '2D6', dice: dice(6, [6, 6]), modifier: 0, total: 12, elapsedMs: 1000 })],
    ['全部 1 の印', rollView({ expr: '2D6', dice: dice(6, [1, 1]), modifier: 0, total: 2, elapsedMs: 1000 })],
    ['そろった印', rollView({ expr: '2D6', dice: dice(6, [3, 3]), modifier: 0, total: 6, elapsedMs: 1000 })],
  ])('Given %s / When ログを描く / Then 外れる字は無く、描けている', (_label, roll) => {
    const { container } = render(<RollLog rolls={[roll]} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />);
    expect(outsideBase([container.textContent ?? ''])).toEqual([]);
    expect(container.textContent?.length).toBeGreaterThan(5);
  });
});
