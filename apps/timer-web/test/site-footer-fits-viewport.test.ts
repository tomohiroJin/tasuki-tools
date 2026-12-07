/**
 * timer の舞台とサイトのフッター（`.ui-site-footer`・#738）の高さの取り合い。jsdom は寸法を測れないので、書いてある宣言そのものを見る。
 * 実際の見え方（まとめの画面の「新しいセッション」の位置がコピーの前後で動かない）は
 * `e2e/specs/timer-markdown.spec.ts` が見る。
 *
 * 舞台が `min-height: 100dvh` を持ち、後ろにフッターが続くと、中身の短い画面でも「100dvh ＋ フッターの高さ」で
 * ページが画面より縦に伸び、スクロールの有無で要素の位置の読みが食い違う（#738 で E2E が 10 回に 1 回落ちた）。
 * 高さの 100dvh は根（`#root`）が持ち、舞台は余りを埋める。
 * @requirements #738 フッターは最初から画面の下端に在り、ページの高さを画面より伸ばさない
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { only, rules } from '@tasuki/test-css';

const base = readFileSync(path.resolve(__dirname, '../src/styles/base.css'), 'utf8');

describe('timer の舞台とサイトのフッターの高さ', () => {
  it('Given base.css / When 根の規則を読む / Then 根が縦の flex で 100dvh を持つ（舞台とフッターを同じ列に並べる）', () => {
    const root = only(rules(base), '#root');
    expect(root).toMatch(/display:\s*flex;/);
    expect(root).toMatch(/flex-direction:\s*column;/);
    expect(root).toMatch(/min-height:\s*100dvh;/);
  });

  it('Given base.css / When 舞台の規則を読む / Then 舞台は余りを埋め、自分では 100dvh を持たない（持つとフッターの分だけページが画面より高くなる）', () => {
    const stage = only(rules(base), '.instrument-stage');
    expect(stage).toMatch(/flex:\s*1 0 auto;/);
    expect(stage).not.toMatch(/min-height/);
  });
});
