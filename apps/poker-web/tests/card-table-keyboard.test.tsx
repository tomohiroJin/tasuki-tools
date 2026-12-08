/**
 * 隠しモードのテーブルのキーボードの近道（#743）。
 *
 * @requirements #743 K-8〜K-12, K-14, K-15, K-18
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ParticipantView, PlayingCard, TableView } from '@tasuki/poker-core';
import { CardTable } from '../src/components/CardTable';

afterEach(cleanup);

const people: ParticipantView[] = [
  { id: 'p1', name: 'あかり', connected: true, hasVoted: true, spectator: false },
  { id: 'p2', name: 'みなと', connected: true, hasVoted: true, spectator: false },
];
const royal: PlayingCard[] = ([14, 13, 12, 11, 10] as const).map((rank) => ({ suit: 'H', rank }));
const low: PlayingCard[] = ([2, 4, 6, 8, 10] as const).map((rank, i) => ({ suit: i === 0 ? 'C' : 'S', rank }));

const exchanging: TableView = {
  status: 'exchanging',
  players: [
    { participantId: 'p1', exchanged: false },
    { participantId: 'p2', exchanged: false },
  ],
  yourHand: royal,
  hands: [],
};
const shown: TableView = {
  status: 'shown',
  players: [
    { participantId: 'p1', exchanged: true },
    { participantId: 'p2', exchanged: true },
  ],
  yourHand: royal,
  hands: [
    { participantId: 'p1', cards: royal, category: 'royal-flush' },
    { participantId: 'p2', cards: low, category: 'high-card' },
  ],
};

function renderTable(table: TableView, withKeyboard = true, enabled = true) {
  const handlers = { onExchange: vi.fn(), onDealAgain: vi.fn(), onClose: vi.fn() };
  const announce = vi.fn();
  const onToggle = vi.fn();
  const keyboard = withKeyboard ? { keyboard: { enabled, onToggle, announce } } : {};
  render(<CardTable table={table} participants={people} you="p1" disabled={false} error={null} {...handlers} {...keyboard} />);
  return { ...handlers, announce, onToggle };
}

const press = (key: string, target: Element = document.body) => fireEvent.keyDown(target, { key });
const myCards = () => within(screen.getByRole('group', { name: 'あなたの手' })).getAllByRole('button');

describe('隠しモードのキーボード操作', () => {
  it('Given 配られた / When 1 と 4 を押して Enter / Then 選んだ 2 つの位置でチェンジを送り、選びを読み上げる', () => {
    const { onExchange, announce } = renderTable(exchanging);
    press('1');
    press('4');
    expect(announce).toHaveBeenNthCalledWith(1, 'ハートのAを選びました');
    expect(announce).toHaveBeenNthCalledWith(2, 'ハートのJを選びました');
    expect(myCards().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'true', 'false']);
    press('Enter');
    expect(onExchange).toHaveBeenCalledTimes(1);
    expect([...onExchange.mock.calls[0]![0]].sort()).toEqual([0, 3]);
  });

  it('Given 選んだカード / When もう一度同じ数字を押す / Then 外れて、外したと読み上げる', () => {
    const { announce } = renderTable(exchanging);
    press('2');
    press('2');
    expect(announce).toHaveBeenLastCalledWith('ハートのKを外しました');
    expect(myCards()[1]!.getAttribute('aria-pressed')).toBe('false');
  });

  it('Given 配られた / When 2 を押して K / Then 空のチェンジを送る', () => {
    const { onExchange } = renderTable(exchanging);
    press('2');
    press('k');
    expect(onExchange).toHaveBeenCalledExactlyOnceWith([]);
  });

  it('Given 何も選ばない / When Enter / Then このままと同じく空のチェンジを送る', () => {
    const { onExchange } = renderTable(exchanging);
    press('Enter');
    expect(onExchange).toHaveBeenCalledExactlyOnceWith([]);
  });

  it('Given 配られた / When 選んで Enter を 2 回押す / Then 返事が来るまで 2 回目は送らず、待っていると読み上げる', () => {
    const { onExchange, announce } = renderTable(exchanging);
    press('1');
    press('Enter');
    press('Enter');
    expect(onExchange).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith('結果を待っています');
  });

  it('Given 開いた / When A / Then もう一度を送る', () => {
    const { onDealAgain } = renderTable(shown);
    press('a');
    expect(onDealAgain).toHaveBeenCalledTimes(1);
  });

  it('Given 開いた / When A を 2 回押す / Then 返事が来るまで 2 回目は送らない', () => {
    const { onDealAgain } = renderTable(shown);
    press('a');
    press('a');
    expect(onDealAgain).toHaveBeenCalledTimes(1);
  });

  it('Given 最中 / When Escape を押す / Then 見積もりに戻らない', () => {
    const { onClose } = renderTable(exchanging);
    press('Escape');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Given 最中 / When A を押す / Then もう一度は送らず、開いてから押せると読み上げる', () => {
    const { onDealAgain, announce } = renderTable(exchanging);
    press('a');
    expect(onDealAgain).not.toHaveBeenCalled();
    expect(announce).toHaveBeenLastCalledWith('全員の手が開いてから押せます');
  });

  it('Given 近道が入 / When 手を描く / Then 5 枚に 1〜5 の番号と近道のキーが付き、操作のボタンにもキーが付く', () => {
    renderTable(exchanging);
    const cards = myCards();
    expect(cards.map((b) => b.getAttribute('data-key'))).toEqual(['1', '2', '3', '4', '5']);
    expect(cards.map((b) => b.getAttribute('aria-keyshortcuts'))).toEqual(['1', '2', '3', '4', '5']);
    // 番号は文字として持たない（札のボタンの textContent を番号で汚さない）
    // （札の絵の中の字だけが残る）
    expect(cards.map((b) => b.textContent)).toEqual(['AA', 'KK', 'QQ', 'JJ', '1010']);
    expect(screen.getByRole('button', { name: 'このまま' }).getAttribute('aria-keyshortcuts')).toBe('Enter K');
  });

  it('Given 近道が入で手が開いた / When 「もう一度」を見る / Then 近道のキー A が付き、切では付かない', () => {
    renderTable(shown);
    expect(screen.getByRole('button', { name: 'もう一度' }).getAttribute('aria-keyshortcuts')).toBe('A');
    cleanup();
    renderTable(shown, true, false);
    expect(screen.getByRole('button', { name: 'もう一度' }).hasAttribute('aria-keyshortcuts')).toBe(false);
  });

  it('Given 1 枚選んだ / When チェンジのボタンを見る / Then 近道のキーは Enter だけ（K は選びがあっても働くが、ボタンの字は「このまま」でない）', () => {
    renderTable(exchanging);
    press('1');
    expect(screen.getByRole('button', { name: /^チェンジする/ }).getAttribute('aria-keyshortcuts')).toBe('Enter');
  });

  it('Given 近道が切 / When 手を描いて 1 を押す / Then 番号も近道のキーも無く、何も選ばれない', () => {
    renderTable(exchanging, true, false);
    expect(document.querySelectorAll('[data-key]')).toHaveLength(0);
    press('1');
    expect(myCards()[0]!.getAttribute('aria-pressed')).toBe('false');
  });

  it('Given keyboard を渡さない / When 1 を押す / Then 何もしない', () => {
    renderTable(exchanging, false);
    press('1');
    expect(myCards()[0]!.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelectorAll('[data-key]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'キーボードの近道' })).toBeNull();
  });

  it('Given ボタンにいる / When Enter / Then 近道ではなく、チェンジを送らない', () => {
    const { onExchange } = renderTable(exchanging);
    const back = screen.getByRole('button', { name: '見積もりに戻る' });
    back.focus();
    press('Enter', back);
    expect(onExchange).not.toHaveBeenCalled();
  });

  it('Given 一覧 / When 開く / Then 隠しモードの行が並び、Esc の行は無い', () => {
    renderTable(exchanging);
    fireEvent.click(screen.getByRole('button', { name: 'キーボードの近道' }));
    const terms = screen.getAllByRole('term').map((t) => t.textContent);
    expect(terms).toEqual(['1〜5', 'Enter', 'K', 'A']);
  });
});
