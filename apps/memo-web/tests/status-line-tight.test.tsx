/**
 * 狭くて区切りの名前が読めない時は、見た目から名前と括弧と助詞を外す（#956・設計 §11）。読み上げには全文を渡す。
 */
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatusLine } from '../src/components/StatusLine';

const NOTICE = {
  text: '「認証」を並べ直しました',
  clip: { open: '「', name: '認証', close: '」', particle: 'を', tail: '並べ直しました' },
};

function draw(width: number, needed: number): HTMLElement {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('memo-clip') ? width : 300;
  });
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('memo-clip') ? needed : 300;
  });
  render(<StatusLine ref={null} problem={null} connection={null} presses={0} notice={NOTICE} remove={null} child={null} onLostFocus={() => {}} />);
  return screen.getByRole('status');
}

afterEach(() => vi.restoreAllMocks());

describe('状態の行の区切りの名前', () => {
  it.each([
    ['名前が潰れる', 4, 200, true],
    ['2 字と省略記号が入る', 60, 200, false],
    ['短い名前が全部入る', 26, 26, false],
  ])('Given %s / Then 全文は残し、見た目から外すかを切り替える', (_, width, needed, tight) => {
    const line = draw(width, needed);
    expect(line).toHaveTextContent(NOTICE.text);
    expect(line.hasAttribute('data-tight')).toBe(tight);
  });
});

describe('幅が替わった時', () => {
  it.each([
    ['狭くなる', 200, 4, true],
    ['広くなる', 4, 200, false],
  ])('Given 行の幅が%s / Then 測り直して付け外しする', (_, before, after, tight) => {
    let width = before;
    let resized = (): void => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private callback = (): void => {};
        constructor(callback: () => void) {
          this.callback = callback;
        }
        // 行の文（<p>）は中身の幅なので、広がっても大きさが替わらない。幅いっぱいを取る親を見る
        observe(target: Element): void {
          if (target.classList.contains('memo-status')) resized = this.callback;
        }
        disconnect(): void {}
      },
    );
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('memo-clip') ? width : 300;
    });
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('memo-clip') ? 100 : 300;
    });
    render(<StatusLine ref={null} problem={null} connection={null} presses={0} notice={NOTICE} remove={null} child={null} onLostFocus={() => {}} />);
    width = after;
    resized();
    expect(screen.getByRole('status').hasAttribute('data-tight')).toBe(tight);
    vi.unstubAllGlobals();
  });
});
