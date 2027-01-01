// @vitest-environment jsdom
/**
 * 画面 1 枚分が収まるかの印（#956・設計 §11）。画面 1 枚分とフッターの、どちらの大きさが替わっても測り直す。
 */
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePageFlow } from '../src/hooks/use-page-flow';

const heights = new Map<Element, number>();
/** 見ている要素の大きさが替わったら知らせる */
const watched = new Map<Element, () => void>();

function element(className: string, height: number): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  heights.set(el, height);
  el.getBoundingClientRect = () => new DOMRect(0, 0, 320, heights.get(el));
  document.body.append(el);
  return el;
}

const resize = (el: Element, height: number): void => {
  heights.set(el, height);
  watched.get(el)?.();
};

function attach(): { page: HTMLElement; footer: HTMLElement } {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe(target: Element): void {
        watched.set(target, this.callback);
      }
      disconnect(): void {
        watched.clear();
      }
    },
  );
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  const footer = element('ui-site-footer', 112);
  const page = element('memo-page', 688);
  const { result } = renderHook(usePageFlow);
  result.current(page);
  return { page, footer };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  heights.clear();
  watched.clear();
});

describe('usePageFlow', () => {
  it('Given 収まる画面 / When 画面 1 枚分が高くなる / Then 印を付ける', () => {
    const { page } = attach();
    expect(page.hasAttribute('data-flow')).toBe(false);
    resize(page, 900);
    expect(page.hasAttribute('data-flow')).toBe(true);
  });

  it('Given 収まる画面 / When フッターが高くなる / Then 印を付ける', () => {
    const { page, footer } = attach();
    resize(footer, 160);
    expect(page.hasAttribute('data-flow')).toBe(true);
  });
});
