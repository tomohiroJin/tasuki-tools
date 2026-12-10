/**
 * @requirements #769 レビュー 5 回目 1・3・4（広い幅のログのタブは、送る場所を中ほどの 1 つにする。送る中ほどがキーボードで入れ、続きの印が付く）
 */
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RollLog } from '../src/components/RollLog';
import { rollView } from './support/dice-states';

const rolls = [rollView({ elapsedMs: 1000 })];

function renderInPanel() {
  const ui = () => (
    <div className="dice-rail-panel" role="tabpanel">
      <RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} />
    </div>
  );
  const view = render(ui());
  const panel = view.container.querySelector<HTMLElement>('.dice-rail-panel')!;
  const list = view.container.querySelector<HTMLElement>('.dice-log-scroll')!;
  const exportBox = view.container.querySelector<HTMLElement>('.dice-log-export')!;
  const define = (el: HTMLElement, values: Record<string, number>): void => {
    for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { configurable: true, writable: true, value });
  };
  /** 測った値を与えて、描き直す（描き直すたびに送る場所を決め直す） */
  const measure = (panelBox: { clientHeight: number; scrollHeight: number; scrollTop?: number }, exportHeight: number): void => {
    define(panel, { scrollTop: 0, ...panelBox });
    define(exportBox, { offsetHeight: exportHeight });
    view.rerender(ui());
  };
  return { ...view, panel, list, exportBox, define, measure };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RollLog が中ほどに置かれたときの、送る場所', () => {
  it('Given 中ほどが「一覧の下限 120＋書き出し 98」より低い / When 描く / Then 中ほどが送る形（data-log-scroll=mid）で、一覧はキーの停止点にならず、中ほどが入れる', () => {
    const { panel, list, measure } = renderInPanel();
    measure({ clientHeight: 197, scrollHeight: 835 }, 98);
    expect(panel.dataset.logScroll).toBe('mid');
    expect(list).not.toHaveAttribute('tabindex');
    expect(panel).toHaveAttribute('tabindex', '0');
  });

  it('Given 中ほどが十分に高い（文字 100%） / When 描く / Then 何も書かない。一覧が自分で送り、キーで入れる', () => {
    const { panel, list, measure } = renderInPanel();
    measure({ clientHeight: 436, scrollHeight: 436 }, 98);
    expect(panel.dataset.logScroll).toBeUndefined();
    expect(panel.dataset.moreBelow).toBeUndefined();
    expect(panel).not.toHaveAttribute('tabindex');
    expect(list).toHaveAttribute('tabindex', '0');
  });

  it('Given 中ほどが送る形だが溢れていない / When 描く / Then 中ほどはキーの停止点にしない（送れないものに止まらない）', () => {
    const { panel, measure } = renderInPanel();
    measure({ clientHeight: 197, scrollHeight: 197 }, 98);
    expect(panel.dataset.logScroll).toBe('mid');
    expect(panel).not.toHaveAttribute('tabindex');
    expect(panel.dataset.moreBelow).toBe('false');
  });

  it('Given 送る中ほど / When 先頭・末尾へ送る / Then 続きの印（data-more-below）が true から false になる', () => {
    const { panel, measure, define } = renderInPanel();
    measure({ clientHeight: 197, scrollHeight: 835 }, 98);
    expect(panel.dataset.moreBelow).toBe('true');
    define(panel, { scrollTop: 638 });
    fireEvent.scroll(panel);
    expect(panel.dataset.moreBelow).toBe('false');
    define(panel, { scrollTop: 100 });
    fireEvent.scroll(panel);
    expect(panel.dataset.moreBelow).toBe('true');
  });

  it('Given 書き出しが高くなった（手で選ぶ欄）で一覧の下限が入らなくなった / When 描き直す / Then 送る形へ移る', () => {
    const { panel, measure } = renderInPanel();
    measure({ clientHeight: 240, scrollHeight: 240 }, 98);
    expect(panel.dataset.logScroll).toBeUndefined();
    measure({ clientHeight: 240, scrollHeight: 400 }, 150);
    expect(panel.dataset.logScroll).toBe('mid');
  });

  it('Given 送る形になった中ほど / When ログが外れる（別のタブへ切り替える） / Then 中ほどに書いた印を消す', () => {
    const { panel, measure, unmount } = renderInPanel();
    measure({ clientHeight: 197, scrollHeight: 835 }, 98);
    expect(panel.dataset.logScroll).toBe('mid');
    act(() => unmount());
    expect(panel.dataset.logScroll).toBeUndefined();
    expect(panel.dataset.moreBelow).toBeUndefined();
    expect(panel).not.toHaveAttribute('tabindex');
  });

  it('Given 中ほどに置かれない（シート・積む幅） / When 描く / Then 何も書かず、一覧はキーで入れる', () => {
    const view = render(<RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} />);
    const list = view.container.querySelector<HTMLElement>('.dice-log-scroll')!;
    expect(list).toHaveAttribute('tabindex', '0');
    expect(view.container.querySelector('[data-log-scroll]')).toBeNull();
  });
});
