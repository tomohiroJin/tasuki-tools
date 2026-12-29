/**
 * @requirements #769 レビュー 5 回目 1・3・4（広い幅のログのタブは、送る場所を中ほどの 1 つにする。送る中ほどがキーボードで入れ、続きの印が付く）
 */
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RollLog } from '../src/components/RollLog';
import { rollView } from './support/dice-states';

const rolls = [rollView({ elapsedMs: 1000 })];

function renderInPanel(shownRolls = rolls) {
  const ui = () => (
    <div className="dice-rail-panel" role="tabpanel">
      <RollLog rolls={shownRolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} />
    </div>
  );
  const view = render(ui());
  const panel = view.container.querySelector<HTMLElement>('.dice-rail-panel')!;
  const list = view.container.querySelector<HTMLElement>('.dice-log-scroll')!;
  const exportBox = view.container.querySelector<HTMLElement>('.dice-log-head')!;
  const define = (el: HTMLElement, values: Record<string, number>): void => {
    for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { configurable: true, writable: true, value });
  };
  /** 測った値を与えて、描き直す（描き直すたびに送る場所を決め直す） */
  const measure = (panelBox: { clientHeight: number; scrollHeight: number; scrollTop?: number }, exportHeight: number, noticeHeight?: number): void => {
    define(panel, { scrollTop: 0, ...panelBox });
    // 判断に使う書き出しの高さは、ボタンの最下端（上端 0 からの距離）。知らせの高さ（offsetHeight）は使わない
    exportBox.getBoundingClientRect = () => ({ top: 0, bottom: noticeHeight ?? exportHeight, left: 0, right: 0, width: 0, height: noticeHeight ?? exportHeight, x: 0, y: 0, toJSON: () => ({}) });
    for (const button of exportBox.querySelectorAll<HTMLElement>('.dice-log-export > .ui-button')) {
      button.getBoundingClientRect = () => ({ top: 0, bottom: exportHeight, left: 0, right: 0, width: 0, height: exportHeight, x: 0, y: 0, toJSON: () => ({}) });
    }
    define(exportBox, { offsetHeight: noticeHeight ?? exportHeight });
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

  it('Given ボタンが 2 段に折り返して高くなった（字が大きくなった）ことで一覧の下限が入らなくなった / When 描き直す / Then 送る形へ移る', () => {
    const { panel, measure } = renderInPanel();
    measure({ clientHeight: 240, scrollHeight: 240 }, 98);
    expect(panel.dataset.logScroll).toBeUndefined();
    measure({ clientHeight: 240, scrollHeight: 400 }, 150);
    expect(panel.dataset.logScroll).toBe('mid');
  });

  /** @requirements #896（件数の知らせは一覧の上に場所を取るので、送る場所の判断に数える） */
  it('Given 件数の知らせが無ければ入る高さ / When 知らせ（高さ 40）がある件数を描く / Then 知らせの分が入らないので送る形', () => {
    const many = Array.from({ length: 200 }, (_, i) => rollView({ id: `r${i + 1}`, elapsedMs: 1000 }));
    const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('dice-log-limit') ? 40 : 0;
      },
    });
    try {
      const { panel, measure } = renderInPanel(many);
      // 一覧の下限 120 ＋ 書き出し 98 = 218 は入るが、知らせの 40 を足すと入らない
      measure({ clientHeight: 240, scrollHeight: 835 }, 98);
      expect(panel.dataset.logScroll).toBe('mid');
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight);
    }
  });

  /** @requirements #769 レビュー 6 回目 1（知らせが出る・消えることで、送る形を変えない） */
  it('Given 送る形でない境目の高さ / When 知らせが出て書き出しの全体が高くなる（ボタンの高さは同じ） / Then 送る形は変わらず、消えても同じ', () => {
    const { panel, measure } = renderInPanel();
    measure({ clientHeight: 240, scrollHeight: 240 }, 98);
    expect(panel.dataset.logScroll).toBeUndefined();
    measure({ clientHeight: 240, scrollHeight: 300 }, 98, 164);
    expect(panel.dataset.logScroll).toBeUndefined();
    measure({ clientHeight: 240, scrollHeight: 240 }, 98);
    expect(panel.dataset.logScroll).toBeUndefined();
  });

  it('Given 送る形の高さ / When 知らせが出る・消える / Then 送る形のまま', () => {
    const { panel, measure } = renderInPanel();
    measure({ clientHeight: 197, scrollHeight: 835 }, 98);
    expect(panel.dataset.logScroll).toBe('mid');
    measure({ clientHeight: 197, scrollHeight: 900 }, 98, 164);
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

  /** @requirements #769 レビュー 8 回目 3（文字 200% では見出しの行が中ほどをほぼ埋めるので、送る形になった時に先頭の行が見える位置まで送る） */
  describe('送る形になった時の先頭の行', () => {
    const boxOf = (top: number, bottom: number): DOMRect => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) });

    it('Given 先頭の行が見える範囲の下に外れる / When 送る形に変わる / Then 先頭の行の上端が見える位置まで中ほどを送る', () => {
      const { panel, container, measure } = renderInPanel();
      panel.getBoundingClientRect = () => boxOf(100, 297);
      container.querySelector<HTMLElement>('[data-roll]')!.getBoundingClientRect = () => boxOf(480, 640);
      measure({ clientHeight: 800, scrollHeight: 800 }, 98);
      measure({ clientHeight: 197, scrollHeight: 835 }, 98);
      expect(panel.dataset.logScroll).toBe('mid');
      // 行の上端（480）は見える範囲の上端（100）から 380 下。余白 4px を残して 376
      expect(panel.scrollTop).toBe(376);
      // 上に隠れた中身がある印（上端が薄く消える）。送りが先頭に戻ったら消える（#769 レビュー 9 回目 3）
      expect(panel.dataset.moreAbove).toBe('true');
      panel.scrollTop = 0;
      fireEvent.scroll(panel);
      expect(panel.dataset.moreAbove).toBe('false');
    });

    it('Given 先頭の行が見える範囲に全体が入る / When 送る形に変わる / Then 送らない', () => {
      const { panel, container, measure } = renderInPanel();
      panel.getBoundingClientRect = () => boxOf(100, 300);
      container.querySelector<HTMLElement>('[data-roll]')!.getBoundingClientRect = () => boxOf(120, 280);
      measure({ clientHeight: 800, scrollHeight: 800 }, 98);
      measure({ clientHeight: 200, scrollHeight: 835 }, 98);
      expect(panel.dataset.logScroll).toBe('mid');
      expect(panel.scrollTop).toBe(0);
      expect(panel.dataset.moreAbove).toBe('false');
    });

    it('Given 人が送った後（scrollTop が 0 でない） / When 描き直す / Then 動かさない', () => {
      const { panel, container, measure } = renderInPanel();
      panel.getBoundingClientRect = () => boxOf(100, 297);
      container.querySelector<HTMLElement>('[data-roll]')!.getBoundingClientRect = () => boxOf(480, 640);
      measure({ clientHeight: 800, scrollHeight: 800 }, 98);
      measure({ clientHeight: 197, scrollHeight: 835, scrollTop: 50 }, 98);
      expect(panel.scrollTop).toBe(50);
    });
  });
});
