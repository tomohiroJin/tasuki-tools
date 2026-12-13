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

  /**
   * @requirements #766 と #769 の合わせ方（レビュー 3 回目）。持ち帰りの帯は送る形に関わらず一覧の領域の末尾にいつも 1 つ置き、送る形の判定は帯の高さを使わない。
   * 判定に使う値が判定の結果で変わらない（置き場・幅が形で替わって帯の高さが変わり、判定が行き来する道が作りの上で無い）
   */
  describe('持ち帰りの帯の置き場', () => {
    const port = { put: vi.fn(), statusOf: () => 'idle' as const };
    const put = (view: { container: HTMLElement }): HTMLElement => view.container.querySelector<HTMLElement>('[data-takeaway-put]')!;
    const ui = (ref?: (el: HTMLDivElement | null) => void) => (
      <div className="dice-rail-panel" role="tabpanel" ref={ref}>
        <RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate onReveal={() => undefined} takeaway={port} />
      </div>
    );

    /** 帯の高さ（置き場ごとに違う値を返せる）を持たせて描く。中ほどの高さを渡す */
    function renderWithBand(panelHeight: number, bandHeightOf: (el: HTMLElement) => number) {
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('dice-log-takeaway') ? bandHeightOf(this) : 0;
      });
      const view = render(ui());
      const panel = view.container.querySelector<HTMLElement>('.dice-rail-panel')!;
      Object.defineProperty(panel, 'clientHeight', { configurable: true, value: panelHeight });
      Object.defineProperty(panel, 'scrollHeight', { configurable: true, value: panelHeight });
      view.rerender(ui());
      return { view, panel };
    }

    const afterList = (view: { container: HTMLElement }): boolean =>
      !!(view.container.querySelector('.dice-entries')!.compareDocumentPosition(put(view)) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      view.container.querySelector('.dice-log-scroll')!.contains(put(view));

    it('Given 中ほどが十分に高い / When 描く / Then 一覧が自分で送り、帯は一覧の領域の末尾に 1 つ', () => {
      const { view, panel } = renderWithBand(600, () => 226);
      expect(panel.dataset.logScroll).toBeUndefined();
      expect(afterList(view)).toBe(true);
      expect(view.container.querySelectorAll('[data-takeaway-put]')).toHaveLength(1);
    });

    it('Given 中ほどが低く送る形になる / When 描く / Then 帯は同じ一覧の領域の末尾に 1 つ（置き場は送る形で替わらない）', () => {
      const { view, panel } = renderWithBand(100, () => 226);
      expect(panel.dataset.logScroll).toBe('mid');
      expect(afterList(view)).toBe(true);
      expect(view.container.querySelectorAll('[data-takeaway-put]')).toHaveLength(1);
    });

    it('Given 帯が一覧の下限（120）よりずっと高い / When 描く / Then 送る形の判定は帯の高さを使わない（帯が無いときと同じ答え）', () => {
      expect(renderWithBand(200, () => 1000).panel.dataset.logScroll).toBeUndefined();
    });

    /** 置き場・幅で帯の高さが違っても（実際は作りの上で違わないが、違うと仮定して）、判定は変わらず、描き直しで行き来しない */
    it('Given 帯の高さが描くたびに大きく違う（0〜1000） / When 境目の高さで描き直しを重ねる / Then 送る形は変わらない', () => {
      let h = 0;
      const { view, panel } = renderWithBand(120, () => h);
      const forms = new Set<string>();
      for (const next of [226, 1000, 50, 400, 0, 226, 999]) {
        h = next;
        view.rerender(ui());
        forms.add(panel.dataset.logScroll ?? 'self');
      }
      expect([...forms]).toHaveLength(1);
    });

    /** @requirements #766 と #769 の合わせ方（送る形になったら、先頭の行が見える位置まで送る。帯があっても同じ） */
    it('Given 帯つきで、先頭の行が見える範囲の外になる / When 送る形に変わる / Then 先頭の行まで中ほどを送る', () => {
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('dice-log-takeaway') ? 226 : 0;
      });
      const box = (top: number, bottom: number): DOMRect => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) });
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('dice-rail-panel')) return box(100, 297);
        if (this.hasAttribute('data-roll')) return box(480, 640);
        return box(0, 0);
      });
      // 最初の描画の直後から寸法と送る位置を持たせる（jsdom の scrollTop は書いても保たれない）
      let ch = 800;
      const own = (el: HTMLDivElement | null): void => {
        if (el === null) return;
        Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => ch });
        Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 900 });
        Object.defineProperty(el, 'scrollTop', { configurable: true, writable: true, value: 0 });
      };
      const view = render(ui(own));
      const panel = view.container.querySelector<HTMLElement>('.dice-rail-panel')!;
      view.rerender(ui(own));
      expect(panel.dataset.logScroll).toBeUndefined();
      ch = 100;
      view.rerender(ui(own));
      view.rerender(ui(own));
      expect(panel.dataset.logScroll).toBe('mid');
      // 行の上端（480）は見える範囲の上端（100）から 380 下。余白 4px を残して 376
      expect(panel.scrollTop).toBe(376);
    });
  });
});
