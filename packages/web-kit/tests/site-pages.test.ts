/**
 * 説明のページの一覧と経路の判定（#738）。玄関の `Root` もフッターも `SITE_PAGES` を正本にする。
 */
import { describe, expect, it } from 'vitest';
import { SITE_PAGES, sitePageOf } from '../src/room/index.js';

describe('sitePageOf', () => {
  it.each([
    ['/about', 'about'],
    ['/about/', 'about'],
    ['/guide', 'guide'],
    ['/guide/', 'guide'],
    ['/privacy', 'privacy'],
    ['/privacy/', 'privacy'],
    ['/contact', 'contact'],
    ['/contact/', 'contact'],
  ])('Given %s / When sitePageOf を引く / Then どちらも同じページの ID %s が返る', (pathname, id) => {
    expect(sitePageOf(pathname)).toBe(id);
  });

  it.each(['/', '/timer/', '/About/', '/about/x', '/xabout/', '/about//', '', '/guide/privacy'])(
    'Given 玄関・道具・大文字違い・前後に字のある経路 %j / When sitePageOf を引く / Then null が返る',
    (pathname) => {
      expect(sitePageOf(pathname)).toBeNull();
    },
  );
});

describe('SITE_PAGES', () => {
  it('Given SITE_PAGES / When 並びを見る / Then about・guide・privacy・contact の順で、経路は /<id>/', () => {
    expect(SITE_PAGES.map((p) => p.id)).toEqual(['about', 'guide', 'privacy', 'contact']);
    expect(SITE_PAGES.map((p) => p.href)).toEqual(['/about/', '/guide/', '/privacy/', '/contact/']);
  });

  it('Given SITE_PAGES / When 題を見る / Then 4 つの題が決めどおり', () => {
    expect(SITE_PAGES.map((p) => p.title)).toEqual(['Tasuki について', '使い方', 'データの扱い', 'お問い合わせ']);
  });
});
