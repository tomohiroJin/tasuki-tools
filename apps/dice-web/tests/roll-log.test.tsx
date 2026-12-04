import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RollLog } from '../src/components/RollLog';
import { COLOR_NAMES, LOG_EMPTY, SECRET_ROLL_TEXT, TOTAL_LABEL } from '../src/copy';
import { hiddenRoll, rollView } from './support/dice-states';

/**
 * @requirements #725 設計 §4.6（ログ。合計と出目は止まってから出す・伏せた他人の振りは式だけ）
 */
describe('RollLog', () => {
  it('Given 振りが無い / When 見る / Then 空の文言', () => {
    render(<RollLog rolls={[]} sinceReceivedMs={0} reducedMotion={false} />);
    expect(screen.getByText(LOG_EMPTY)).toBeInTheDocument();
  });

  it('Given 止まった 2 件 / When 見る / Then 新しい順に並ぶ', () => {
    const older = rollView({ id: 'a', expr: '1D4', elapsedMs: 1000 });
    const newer = rollView({ id: 'b', expr: '1D8', elapsedMs: 1000 });
    render(<RollLog rolls={[older, newer]} sinceReceivedMs={0} reducedMotion={false} />);
    const items = screen.getAllByRole('listitem').filter((li) => li.getAttribute('data-roll') !== null);
    expect(items.map((li) => li.getAttribute('data-roll'))).toEqual(['b', 'a']);
  });

  it('Given 止まった振り / When 見る / Then 名前・式・色の名前つきの各出目・修正値・合計が出る', () => {
    render(<RollLog rolls={[rollView({ elapsedMs: 1000 })]} sinceReceivedMs={0} reducedMotion={false} />);
    const item = screen.getByRole('listitem', { name: /あや/ });
    expect(item).toHaveTextContent('あや');
    expect(item).toHaveTextContent('2D6+1');
    expect(item).toHaveTextContent(COLOR_NAMES.ruby);
    expect(item).toHaveTextContent('+1');
    expect(item).toHaveTextContent(`${TOTAL_LABEL} 8`);
    expect(within(item).getAllByText(/D6/).length).toBeGreaterThanOrEqual(2);
  });

  it('Given 転がっている振り / When まだ止まらない時計 / Then 合計も出目も出ない', () => {
    render(<RollLog rolls={[rollView({ elapsedMs: 0 })]} sinceReceivedMs={999} reducedMotion={false} />);
    const item = screen.getByRole('listitem', { name: /あや/ });
    expect(item).not.toHaveTextContent(TOTAL_LABEL);
    expect(item).not.toHaveTextContent('8');
    expect(item).toHaveTextContent('2D6+1');
  });

  it('Given 転がっている振り / When ちょうど止まる時計 / Then 合計が出る', () => {
    render(<RollLog rolls={[rollView({ elapsedMs: 0 })]} sinceReceivedMs={1000} reducedMotion={false} />);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 動きを減らす設定 / When 転がっている振りを受けた直後 / Then 合計が出る', () => {
    render(<RollLog rolls={[rollView({ elapsedMs: 0 })]} sinceReceivedMs={0} reducedMotion />);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 他人の伏せた未公開の振り / When 見る / Then 「伏せて振った」と式だけで、出目も合計も DOM に無い', () => {
    const { container } = render(<RollLog rolls={[hiddenRoll({ elapsedMs: 800 })]} sinceReceivedMs={5000} reducedMotion={false} />);
    const item = screen.getByRole('listitem', { name: /ゆう/ });
    expect(item).toHaveTextContent(SECRET_ROLL_TEXT);
    expect(item).toHaveTextContent('1D20');
    expect(container).not.toHaveTextContent(TOTAL_LABEL);
    expect(container).not.toHaveTextContent(COLOR_NAMES.ruby);
  });

  it('Given 公開された元・伏せ振り / When 見る / Then ふつうの振りと同じに出目と合計が出る', () => {
    const revealed = rollView({ secret: true, revealed: true, elapsedMs: 1000 });
    render(<RollLog rolls={[revealed]} sinceReceivedMs={0} reducedMotion={false} />);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 修正値が負 / When 見る / Then 符号つきで出る', () => {
    render(<RollLog rolls={[rollView({ modifier: -2, total: 5, expr: '2D6-2', elapsedMs: 1000 })]} sinceReceivedMs={0} reducedMotion={false} />);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent('-2');
  });
});
