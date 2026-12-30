import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RollView } from '@tasuki/dice-core';
import { RollLog } from '../src/components/RollLog';
import { COLOR_NAMES } from '../src/copy';
import {
  CUTIN_ALL_MAX,
  CUTIN_ALL_MIN,
  CUTIN_DOUBLES,
  LOG_EMPTY,
  LOG_HEADING,
  LOG_SCROLL_LABEL,
  REVEAL_BUTTON,
  REVEAL_CONFIRM_NO,
  REVEAL_CONFIRM_YES,
  SECRET_ROLL_TEXT,
  TOTAL_LABEL,
} from '../src/copy-result';
import { hiddenRoll, rollView } from './support/dice-states';

function renderLog(
  rolls: RollView[],
  over: Partial<{ since: number; reducedMotion: boolean; you: string; canOperate: boolean; onReveal: (rollId: string) => void }> = {},
) {
  return render(
    <RollLog
      rolls={rolls}
      you={over.you ?? 'p1'}
      sinceReceivedMs={over.since ?? 0}
      reducedMotion={over.reducedMotion ?? false}
      canOperate={over.canOperate ?? true}
      scope="all"
      onScopeChange={() => undefined}
      onReveal={over.onReveal ?? (() => undefined)}
      onClear={() => undefined}
      cleared={0}
    />,
  );
}

/**
 * @requirements #725 設計 §4.3・§4.6（ログ。行は止まってから出す・伏せた他人の振りは式だけ）
 */
/** @requirements #769 レビュー 1 回目 1・8（書き出しは一覧の領域の外・修正値は出目の札の行の中） */
describe('RollLog の組み（#769 レビュー 1）', () => {
  it('Given 止まった振り / When 見る / Then 書き出しは一覧のスクロール領域の外（領域の上の見出しの行）にある', () => {
    const { container } = renderLog([rollView({ elapsedMs: 1000 })]);
    expect(container.querySelector('.dice-log-scroll .dice-log-export')).toBeNull();
    // 見出しの行の中に置く（#763・利用者の決め 2026-12-12。行の中の順は #910）
    expect(container.querySelector('.dice-log > .dice-log-head > .dice-log-export')).not.toBeNull();
    expect(container.querySelector('.dice-log-head > h2')).toHaveTextContent('ログ');
  });

  it('Given 修正値のある振り / When 見る / Then 修正値は出目の札の行の中にあり、合計の要素の中には無い', () => {
    const { container } = renderLog([rollView({ elapsedMs: 1000, modifier: 2, total: 9, expr: '2D6+2' })]);
    expect(container.querySelector('.dice-entry-row .dice-entry-mod')).toHaveTextContent('+2');
    expect(container.querySelector('.dice-entry-total .dice-entry-mod')).toBeNull();
  });

  it('Given 他人の伏せた未公開の振り / When 見る / Then 「伏せて振った」は名前と式の行にある', () => {
    const { container } = renderLog([hiddenRoll({ elapsedMs: 1000 })]);
    expect(container.querySelector('.dice-entry-head .dice-entry-secret')).toHaveTextContent(SECRET_ROLL_TEXT);
  });
});

/** @requirements #769 レビュー 2 回目 4・5（面の種類の字は札の枠の外に・同じ種類が続くときは先頭だけ。続きがあるとき下端の手がかり） */
describe('RollLog の面の種類の字と続きの手がかり（#769 レビュー 2）', () => {
  it('Given 2D6+1D8 / When 見る / Then 面の種類の字は札の枠の外にあり、同じ種類が続くときは先頭の札の前にだけ出る（D6・D8 の 2 つ）', () => {
    const { container } = renderLog([
      rollView({
        elapsedMs: 1000,
        expr: '2D6+1D8',
        dice: [
          { sides: 6, color: 'ruby', value: 4 },
          { sides: 6, color: 'ruby', value: 3 },
          { sides: 8, color: 'sapphire', value: 5 },
        ],
        modifier: 0,
        total: 12,
      }),
    ]);
    const kinds = [...container.querySelectorAll('.dice-entry-kind')].map((el) => el.textContent);
    expect(kinds).toEqual(['D6', 'D8']);
    expect(container.querySelector('.dice-entry-tile .dice-entry-kind')).toBeNull();
    expect(container.querySelector('.dice-entry-kind')).toHaveAttribute('aria-hidden', 'true');
  });

  it('Given 領域の下に隠れた行がある / When 描く・スクロールする / Then data-more-below が true から、末尾で false になる', () => {
    const define = (el: HTMLElement, values: { scrollTop: number; clientHeight: number; scrollHeight: number }): void => {
      for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { configurable: true, writable: true, value });
    };
    const { container, rerender } = renderLog([rollView({ elapsedMs: 1000 })]);
    const region = container.querySelector<HTMLElement>('.dice-log-scroll')!;
    define(region, { scrollTop: 0, clientHeight: 200, scrollHeight: 500 });
    // 描き直すたびに取り直す
    rerender(<RollLog rolls={[rollView({ elapsedMs: 1000 })]} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />);
    expect(region.dataset.moreBelow).toBe('true');
    define(region, { scrollTop: 300, clientHeight: 200, scrollHeight: 500 });
    fireEvent.scroll(region);
    expect(region.dataset.moreBelow).toBe('false');
    define(region, { scrollTop: 100, clientHeight: 200, scrollHeight: 500 });
    fireEvent.scroll(region);
    expect(region.dataset.moreBelow).toBe('true');
  });
});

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

  it('Given 他人の伏せた未公開の振り / When 止まった後に見る / Then 「伏せて振った」と式だけで、出目も合計も DOM に無い', () => {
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

  describe('集計と印（1 回の振りの中。見えている行にだけ）', () => {
    const dice = (sides: 6 | 20, values: number[]) => values.map((value) => ({ sides, color: 'ruby' as const, value }));
    const sixes = (over: Partial<RollView> = {}) =>
      rollView({ id: 's', expr: '2D6', dice: dice(6, [6, 6]), modifier: 0, total: 12, elapsedMs: 1000, ...over });
    const other = { id: 'p2', name: 'ゆう' };

    it('Given 自分の 3D6 の 4・4・5 / When 止まる / Then 行に「D6 3 個: 平均 4.3・中央値 4・最大 5・最小 4」', () => {
      renderLog([rollView({ expr: '3D6', dice: dice(6, [4, 4, 5]), modifier: 0, total: 13, elapsedMs: 0 })], { since: 1000 });
      expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent('D6 3 個: 平均 4.3・中央値 4・最大 5・最小 4');
    });

    it('Given 面が 1 個だけの振り / When 見る / Then 集計は出ない', () => {
      const { container } = renderLog([rollView({ expr: '1D6', dice: dice(6, [4]), modifier: 0, total: 4, elapsedMs: 1000 })]);
      expect(container.querySelector('.dice-entry-stats')).toBeNull();
    });

    it('Given 他人の伏せた未公開の振りに値が載っている / When 止まる / Then 集計も印も DOM に無い', () => {
      const { container } = renderLog([sixes({ by: other, secret: true, revealed: false })]);
      expect(container.querySelector('.dice-entry-stats')).toBeNull();
      expect(container.querySelector('.dice-entry-mark')).toBeNull();
      expect(container.innerHTML).not.toContain(CUTIN_ALL_MAX);
      expect(container.innerHTML).not.toMatch(/平均|最大|data-kind/);
    });

    it('Given 値の無い他人の伏せた振り / When 止まる / Then 集計も印も DOM に無い', () => {
      const { container } = renderLog([hiddenRoll({ elapsedMs: 800 })], { since: 5000 });
      expect(container.querySelector('.dice-entry-stats')).toBeNull();
      expect(container.querySelector('.dice-entry-mark')).toBeNull();
    });

    it('Given 自分の伏せた未公開の 2D6 の 6・6 / When 止まる / Then 行に「全部最大」の印が出る', () => {
      renderLog([sixes({ secret: true, revealed: false })]);
      expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(CUTIN_ALL_MAX);
    });

    it('Given 公開された他人の 2D6 の 3・3 / When 見る / Then 「ゾロ目」の印が出る', () => {
      renderLog([sixes({ by: other, secret: true, revealed: true, dice: dice(6, [3, 3]), total: 6 })]);
      expect(screen.getByRole('listitem', { name: /ゆう/ })).toHaveTextContent(CUTIN_DOUBLES);
    });

    it('Given 2D6 の 1・1 / When 見る / Then 「全部 1」の印が出る', () => {
      renderLog([sixes({ dice: dice(6, [1, 1]), total: 2 })]);
      expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(CUTIN_ALL_MIN);
    });

    it('Given 判定に当たらない振り / When 見る / Then 印は出ない', () => {
      const { container } = renderLog([sixes({ dice: dice(6, [2, 5]), total: 7 })]);
      expect(container.querySelector('.dice-entry-mark')).toBeNull();
    });

    it('Given 集計のある行 / When 見る / Then 出目と合計の要素（.dice-entry-value・.dice-entry-total）は出目ごとの数と合計だけを持つ', () => {
      const { container } = renderLog([rollView({ expr: '3D6', dice: dice(6, [4, 4, 5]), modifier: 0, total: 13, elapsedMs: 1000 })]);
      expect([...container.querySelectorAll('.dice-entry-value')].map((el) => el.textContent)).toEqual(['4', '4', '5']);
      expect(container.querySelector('.dice-entry-total')?.textContent).toBe(`${TOTAL_LABEL} 13`);
    });
  });

  it('Given 修正値が負 / When 見る / Then 符号つきで出る', () => {
    renderLog([rollView({ modifier: -2, total: 5, expr: '2D6-2', elapsedMs: 1000 })]);
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent('-2');
  });

  describe('スクロールする領域', () => {
    it('Given ログ / When 見る / Then 名前がちょうど「ログ」の region は 1 つで、その中に名前「ログの一覧」・tabindex 0 の領域', () => {
      renderLog([rollView({ elapsedMs: 1000 })]);
      const logs = screen.getAllByRole('region', { name: LOG_HEADING });
      expect(logs).toHaveLength(1);
      const scroll = within(logs[0]!).getByRole('region', { name: LOG_SCROLL_LABEL });
      expect(scroll).toHaveAttribute('tabindex', '0');
      expect(within(scroll).getByRole('listitem', { name: /あや/ })).toBeInTheDocument();
    });

    it('Given 振りが無い / When 見る / Then 空の文言も領域の中にあり、領域は残る', () => {
      renderLog([]);
      expect(within(screen.getByRole('region', { name: LOG_SCROLL_LABEL })).getByText(LOG_EMPTY)).toBeInTheDocument();
    });

    describe('読んでいる位置', () => {
      // jsdom は配置を持たない。各行の高さを 100px として、DOM の順に積んだ位置を返す
      const defineLayout = () => {
        Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
          configurable: true,
          get(this: HTMLElement) {
            return this.dataset.roll === undefined ? 0 : [...(this.parentElement?.children ?? [])].indexOf(this) * 100;
          },
        });
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
          configurable: true,
          get(this: HTMLElement) {
            return this.dataset.roll === undefined ? 0 : 100;
          },
        });
      };
      afterEach(() => {
        Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop');
        Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
      });
      const at = (id: string, extra: Partial<RollView> = {}) => rollView({ id, elapsedMs: 1000, ...extra });
      const scrollTo = (region: HTMLElement, scrollTop: number) => {
        Object.defineProperty(region, 'scrollTop', { configurable: true, writable: true, value: scrollTop });
        fireEvent.scroll(region);
      };

      it('Given 2 行目を読んでいる / When 上に新しい行が足される / Then 見えている先頭の行の位置が動かない', () => {
        defineLayout();
        const { rerender } = renderLog([at('a'), at('b'), at('c')]);
        const region = screen.getByRole('region', { name: LOG_SCROLL_LABEL });
        // 新しい順 c・b・a。b は top 100。150 まで読み進めると b が先頭で、上へ 50 はみ出している
        scrollTo(region, 150);
        rerender(
          <RollLog rolls={[at('a'), at('b'), at('c'), at('d')]} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />,
        );
        // d が先頭に入り、b の top は 200。同じ位置（50 はみ出し）に合わせる
        expect(region.scrollTop).toBe(250);
      });

      it('Given いちばん上を見ている / When 新しい行が足される / Then 位置は 0 のまま（新しい行が見える）', () => {
        defineLayout();
        const { rerender } = renderLog([at('a'), at('b')]);
        const region = screen.getByRole('region', { name: LOG_SCROLL_LABEL });
        scrollTo(region, 0);
        rerender(<RollLog rolls={[at('a'), at('b'), at('c')]} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />);
        expect(region.scrollTop).toBe(0);
      });
    });
  });

  describe('みんなに見せる（伏せ振りの公開）', () => {
    const mine = (over: Partial<RollView> = {}) => rollView({ secret: true, revealed: false, elapsedMs: 1000, ...over });

    it('Given 自分の伏せた未公開の止まった振り / When 見せる→見せる / Then その振りの id で onReveal を呼ぶ', () => {
      const onReveal = vi.fn();
      renderLog([mine()], { onReveal });
      fireEvent.click(screen.getByRole('button', { name: REVEAL_BUTTON }));
      expect(onReveal).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: REVEAL_CONFIRM_YES }));
      expect(onReveal).toHaveBeenCalledExactlyOnceWith('r1');
    });

    it('Given 確かめを開く / When やめる / Then 送らず、フォーカスは「みんなに見せる」へ戻る', () => {
      const onReveal = vi.fn();
      renderLog([mine()], { onReveal });
      fireEvent.click(screen.getByRole('button', { name: REVEAL_BUTTON }));
      expect(screen.getByRole('button', { name: REVEAL_CONFIRM_NO })).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: REVEAL_CONFIRM_NO }));
      expect(onReveal).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: REVEAL_BUTTON })).toHaveFocus();
    });

    it('Given 他人の伏せた振り・自分の公開済み・伏せていない振り / When 見る / Then 「みんなに見せる」は無い', () => {
      renderLog([
        hiddenRoll({ id: 'x', elapsedMs: 1000 }),
        mine({ id: 'y', revealed: true }),
        rollView({ id: 'z', elapsedMs: 1000 }),
        mine({ id: 'w', by: { id: 'p2', name: 'ゆう' }, dice: [{ sides: 6, color: 'ruby', value: 3 }] }),
      ]);
      expect(screen.queryByRole('button', { name: REVEAL_BUTTON })).not.toBeInTheDocument();
    });

    it('Given 動きを減らす設定で、自分の伏せた振りが転がっている（行は出ている） / When 見る / Then 「みんなに見せる」は無い。時計が止まる時刻を過ぎると出る', () => {
      const rolling = mine({ elapsedMs: 0 });
      const { rerender } = renderLog([rolling], { reducedMotion: true, since: 500 });
      expect(screen.getByRole('listitem', { name: /あや/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: REVEAL_BUTTON })).not.toBeInTheDocument();
      rerender(<RollLog rolls={[rolling]} you="p1" sinceReceivedMs={1000} reducedMotion canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />);
      expect(screen.getByRole('button', { name: REVEAL_BUTTON })).toBeInTheDocument();
    });

    it('Given 切断中・送信中 / When 見る / Then 「みんなに見せる」は押せない', () => {
      renderLog([mine()], { canOperate: false });
      expect(screen.getByRole('button', { name: REVEAL_BUTTON })).toBeDisabled();
    });
  });
});
