/**
 * 玄関を包む `.site-shell`（#738）の CSS。jsdom は寸法を測れないので、書いてある宣言そのものを見る。
 * 見え方（320px で横にはみ出さない）は E2E（`landing.spec.ts` の 100 文字の名前の札）が見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { rules } from '@tasuki/test-css';

const css = readFileSync(path.resolve(__dirname, '../../src/site/site.css'), 'utf8');

describe('.site-shell', () => {
  it('Given site.css / When 列の指定を読む / Then 列は minmax(0, 1fr)（auto だと長い名前の札の幅まで広がって横にはみ出す）', () => {
    const bodies = rules(css).filter((r) => r.selector === '.site-shell').map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  });
});
