// @vitest-environment jsdom
/**
 * フッターの高さを CSS の変数へ渡す（#956・設計 §11）。測れない時は変数を置かず、CSS の決まった値で引く。
 */
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSiteFooterHeight } from '../src/hooks/use-site-footer-height';

const variable = (): string => document.documentElement.style.getPropertyValue('--memo-footer');

function addFooter(): void {
  const footer = document.createElement('footer');
  footer.className = 'ui-site-footer';
  footer.getBoundingClientRect = () => new DOMRect(0, 0, 320, 112);
  document.body.append(footer);
}

class StubResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('useSiteFooterHeight', () => {
  it('Given ResizeObserver が無い / Then 投げず、変数を置かない', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    addFooter();
    renderHook(useSiteFooterHeight);
    expect(variable()).toBe('');
  });

  it('Given フッターがまだ無い / Then 投げず、変数を置かない', () => {
    vi.stubGlobal('ResizeObserver', StubResizeObserver);
    renderHook(useSiteFooterHeight);
    expect(variable()).toBe('');
  });

  it('Given 測れる / Then フッターの高さを置き、画面を離れたら外す', () => {
    vi.stubGlobal('ResizeObserver', StubResizeObserver);
    addFooter();
    const { unmount } = renderHook(useSiteFooterHeight);
    expect(variable()).toBe('112px');
    unmount();
    expect(variable()).toBe('');
  });
});
