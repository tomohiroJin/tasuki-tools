import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NumbersStage } from '../src/stage/NumbersStage';
import type { StageTray } from '../src/stage/types';
import { COLOR_NAMES } from '../src/copy';
import { HIDDEN_VALUE, PENDING_VALUE, STAGE_LABEL } from '../src/copy-result';

function tray(over: Partial<StageTray> = {}): StageTray {
  return {
    key: 't1',
    owner: 'あや',
    dice: [
      { sides: 6, color: 'ruby', value: 4 },
      { sides: 20, color: 'sapphire', value: 17 },
    ],
    durationMs: 1000,
    power: 'normal',
    elapsedMs: 1000,
    slot: 0,
    ...over,
  };
}

/**
 * @requirements #725 設計 §4.5（数字だけの盤。動きを減らす設定・WebGL なしの代わりに残る）
 */
describe('NumbersStage', () => {
  it('Given 盤が無い / When 見る / Then 区画は出ない', () => {
    render(<NumbersStage trays={[]} layout="single" quality="lite" />);
    expect(screen.queryAllByRole('group')).toEqual([]);
  });

  it('Given 止まった盤 / When 見る / Then 名前と、面の数・色の名前・数字の札が出る', () => {
    render(<NumbersStage trays={[tray()]} layout="single" quality="crystal" />);
    const group = screen.getByRole('group', { name: /あや/ });
    expect(group).toHaveTextContent('あや');
    expect(group).toHaveTextContent('D6');
    expect(group).toHaveTextContent(COLOR_NAMES.ruby);
    expect(group).toHaveTextContent('4');
    expect(group).toHaveTextContent('D20');
    expect(group).toHaveTextContent(COLOR_NAMES.sapphire);
    expect(group).toHaveTextContent('17');
  });

  it('Given 理由の一言を渡す / When 見る / Then 一言は盤の中（盤の外に兄弟として足さない）に、空の盤の文と区別して出る（#785）', () => {
    const { container } = render(<NumbersStage trays={[tray()]} layout="single" quality="lite" note={{ text: '一言です', onClose: () => undefined }} />);
    const board = screen.getByRole('region', { name: STAGE_LABEL });
    expect(board).toContainElement(screen.getByText('一言です'));
    expect(container.children).toHaveLength(1);
    expect(board.querySelector(':scope > .dice-hint')).toBeNull();
  });

  it('Given 理由の一言を渡す / When 見る / Then 一言は盤の中の最初の子（札より前。盤のスクロールが上端のとき見える・#785 直し 4）', () => {
    render(<NumbersStage trays={[tray()]} layout="single" quality="lite" note={{ text: '一言です', onClose: () => undefined }} />);
    const board = screen.getByRole('region', { name: STAGE_LABEL });
    expect(board.firstElementChild).toHaveTextContent('一言です');
    expect(board.firstElementChild).toHaveClass('dice-stage-note');
  });

  it('Given 転がっている盤 / When まだ止まらない / Then 数字は待ちの表示で、止まると数字になる', () => {
    const { rerender } = render(<NumbersStage trays={[tray({ elapsedMs: 999 })]} layout="single" quality="lite" />);
    const group = screen.getByRole('group', { name: /あや/ });
    expect(group).toHaveTextContent(PENDING_VALUE);
    expect(group).not.toHaveTextContent('17');
    rerender(<NumbersStage trays={[tray({ elapsedMs: 1000 })]} layout="single" quality="lite" />);
    expect(screen.getByRole('group', { name: /あや/ })).not.toHaveTextContent(PENDING_VALUE);
    expect(screen.getByRole('group', { name: /あや/ })).toHaveTextContent('17');
  });

  it('Given 伏せた他人の振り（value が null） / When 止まっても / Then 「？」で、数字は出ない', () => {
    render(<NumbersStage trays={[tray({ owner: 'ゆう', dice: [{ sides: 20, color: 'ruby', value: null }] })]} layout="single" quality="lite" />);
    const group = screen.getByRole('group', { name: /ゆう/ });
    expect(group).toHaveTextContent(HIDDEN_VALUE);
    expect(group).not.toHaveTextContent(PENDING_VALUE);
  });

  it('Given 品質の指定 / When crystal と lite / Then 見た目（出る文字）は変わらない', () => {
    const { container: a } = render(<NumbersStage trays={[tray()]} layout="single" quality="crystal" />);
    const { container: b } = render(<NumbersStage trays={[tray()]} layout="single" quality="lite" />);
    expect(a.innerHTML).toBe(b.innerHTML);
  });

  it('Given 2 つの盤 / When 見る / Then 順に出る', () => {
    render(<NumbersStage trays={[tray({ key: 'a', owner: 'あや', slot: 0 }), tray({ key: 'b', owner: 'ゆう', slot: 1 })]} layout="pair" quality="lite" />);
    expect(screen.getAllByRole('group').map((g) => g.textContent?.slice(0, 2))).toEqual(['あや', 'ゆう']);
  });

  it('Given quad で slot 3 と slot 0 の順に渡す / When NumbersStage を描く / Then DOM は渡した順のまま、各盤の data-slot は 3・0', () => {
    render(<NumbersStage trays={[tray({ key: 'a', owner: 'あや', slot: 3 }), tray({ key: 'b', owner: 'ゆう', slot: 0 })]} layout="quad" quality="lite" />);
    const groups = screen.getAllByRole('group');
    expect(groups.map((g) => g.textContent?.slice(0, 2))).toEqual(['あや', 'ゆう']);
    expect(groups.map((g) => g.getAttribute('data-slot'))).toEqual(['3', '0']);
  });

  it('Given layout pair と slot 1 の盤 / When NumbersStage を描く / Then 根の data-layout は pair・盤の data-slot は 1', () => {
    render(<NumbersStage trays={[tray({ key: 'b', owner: 'ゆう', slot: 1 })]} layout="pair" quality="lite" />);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toHaveAttribute('data-layout', 'pair');
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveAttribute('data-slot', '1');
  });
});
