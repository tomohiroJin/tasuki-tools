import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RollView } from '@tasuki/dice-core';
import { RollLog } from '../src/components/RollLog';
import { COLOR_NAMES } from '../src/copy';
import { LOG_EMPTY, SECRET_ROLL_TEXT, TOTAL_LABEL } from '../src/copy-result';
import { hiddenRoll, rollView } from './support/dice-states';

function renderLog(rolls: RollView[], over: Partial<{ since: number; reducedMotion: boolean; you: string }> = {}) {
  return render(<RollLog rolls={rolls} you={over.you ?? 'p1'} sinceReceivedMs={over.since ?? 0} reducedMotion={over.reducedMotion ?? false} />);
}

/**
 * @requirements #725 設計 §4.3・§4.6（ログ。行は止まってから出す・伏せた他人の振りは式だけ）
 */
describe('RollLog', () => {
  it('Given 振りが無い / When 見る / Then 空の文言', () => {
    renderLog([]);
    expect(screen.getByText(LOG_EMPTY)).toBeInTheDocument();
  });

  it('Given 止まった 2 件 / When 見る / Then 新しい順に並ぶ', () => {
    const older = rollView({ id: 'a', expr: '1D4', elapsedMs: 1000 });
    const newer = rollView({ id: 'b', expr: '1D8', elapsedMs: 1000 });
    renderLog([older, newer]);
    const items = screen.getAllByRole('listitem').filter((li) => li.getAttribute('data-roll') !== null);
    expect(items.map((li) => li.getAttribute('data-roll'))).toEqual(['b', 'a']);
  });

  it('Given 止まった振り / When 見る / Then 名前・式・色の名前つきの各出目・修正値・合計が出る', () => {
    renderLog([rollView({ elapsedMs: 1000 })]);
    const item = screen.getByRole('listitem', { name: /あや/ });
    expect(item).toHaveTextContent('あや');
    expect(item).toHaveTextContent('2D6+1');
    expect(item).toHaveTextContent(COLOR_NAMES.ruby);
    expect(item).toHaveTextContent('+1');
    expect(item).toHaveTextContent(`${TOTAL_LABEL} 8`);
    expect(within(item).getAllByText(/D6/).length).toBeGreaterThanOrEqual(2);
  });

  it('Given 転がっている振り / When まだ止まらない時計 / Then その振りの行そのものが無い', () => {
    const { container } = renderLog([rollView({ elapsedMs: 0 })], { since: 999 });
    expect(screen.queryByRole('listitem', { name: /あや/ })).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('2D6+1');
    expect(container).not.toHaveTextContent(TOTAL_LABEL);
  });

  it('Given 転がっている振りしか無い / When 見る / Then 空のときの文言を出す', () => {
    renderLog([rollView({ elapsedMs: 0 })], { since: 0 });
    expect(screen.getByText(LOG_EMPTY)).toBeInTheDocument();
  });

  it('Given 転がっている振り / When ちょうど止まる時計 / Then 行と合計が出て、空の文言は消える', () => {
    renderLog([rollView({ elapsedMs: 0 })], { since: 1000 });
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
    expect(screen.queryByText(LOG_EMPTY)).not.toBeInTheDocument();
  });

  it('Given 止まった振りと転がっている振り / When 見る / Then 止まった行だけが出る', () => {
    const settled = rollView({ id: 'a', elapsedMs: 1000 });
    const rolling = rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 0 });
    renderLog([settled, rolling]);
    const ids = screen.getAllByRole('listitem').map((li) => li.getAttribute('data-roll')).filter((id) => id !== null);
    expect(ids).toEqual(['a']);
  });

  it('Given 動きを減らす設定 / When 転がっている振りを受けた直後 / Then 行と合計が出る', () => {
    renderLog([rollView({ elapsedMs: 0 })], { reducedMotion: true });
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 他人の伏せた未公開の振り / When 止まった後に見る / Then 「ふせて振った」と式だけで、出目も合計も DOM に無い', () => {
    const { container } = renderLog([hiddenRoll({ elapsedMs: 800 })], { since: 5000 });
    const item = screen.getByRole('listitem', { name: /ゆう/ });
    expect(item).toHaveTextContent(SECRET_ROLL_TEXT);
    expect(item).toHaveTextContent('1D20');
    expect(container).not.toHaveTextContent(TOTAL_LABEL);
    expect(container).not.toHaveTextContent(COLOR_NAMES.ruby);
  });

  it('Given 他人の伏せた振りが転がっている / When 見る / Then 他の振りと同じに行が無い', () => {
    renderLog([hiddenRoll({ elapsedMs: 0 })], { since: 100 });
    expect(screen.queryByRole('listitem', { name: /ゆう/ })).not.toBeInTheDocument();
  });

  it('Given 伏せた他人の未公開の振りに、誤って value と total が載っている / When 見る / Then 出目も合計も出さない', () => {
    const leaked = rollView({
      id: 'leak',
      by: { id: 'p2', name: 'ゆう' },
      expr: '2D6',
      dice: [
        { sides: 6, color: 'ruby', value: 5 },
        { sides: 6, color: 'ruby', value: 6 },
      ],
      modifier: 0,
      total: 11,
      secret: true,
      revealed: false,
      elapsedMs: 1000,
    });
    const { container } = renderLog([leaked]);
    const item = screen.getByRole('listitem', { name: /ゆう/ });
    expect(item).toHaveTextContent(SECRET_ROLL_TEXT);
    expect(container).not.toHaveTextContent(TOTAL_LABEL);
    expect(container).not.toHaveTextContent('11');
    expect(container).not.toHaveTextContent(COLOR_NAMES.ruby);
  });

  it('Given 自分の伏せた未公開の振り / When 見る / Then 自分には出目と合計が出る', () => {
    renderLog([rollView({ secret: true, revealed: false, elapsedMs: 1000 })]);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 公開された元・伏せ振り / When 見る / Then ふつうの振りと同じに出目と合計が出る', () => {
    renderLog([rollView({ id: 'x', by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: true, elapsedMs: 1000 })]);
    expect(screen.getByRole('listitem', { name: /ゆう/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 修正値が負 / When 見る / Then 符号つきで出る', () => {
    renderLog([rollView({ modifier: -2, total: 5, expr: '2D6-2', elapsedMs: 1000 })]);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent('-2');
  });
});
