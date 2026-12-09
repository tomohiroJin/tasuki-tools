/**
 * お問い合わせのコピーの知らせ（`role="status"`）の CSS（#767 の 2 回目の直し）。jsdom は読み上げの木を引けないので、書いてある宣言を見る。
 * 読み上げの木に残ること自体は E2E（`site-pages.spec.ts` の CDP の木）が見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { rules } from '@tasuki/test-css';

const css = readFileSync(path.resolve(__dirname, '../../src/site/site.css'), 'utf8');

describe('.site-copy-notice:empty', () => {
  it('Given site.css / When 空の知らせの宣言を読む / Then display: none にせず（木から消える）、流れから外して幅・高さを 0 にする', () => {
    const bodies = rules(css).filter((r) => r.selector === '.site-copy-notice:empty').map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toMatch(/display:\s*none/);
    expect(bodies[0]).toMatch(/position:\s*absolute;/);
    expect(bodies[0]).toMatch(/inline-size:\s*0;/);
    expect(bodies[0]).toMatch(/block-size:\s*0;/);
  });
});
