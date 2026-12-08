/**
 * 玄関の「記録を見る」が開く一覧（`.hub-records-list`）の CSS（#763）。jsdom は寸法を測れないので、書いてある宣言そのものを見る。
 * 一覧はボタンの下に浮かぶ（ボタンを動かさないため。`landing-arrangement.spec.ts`）ので、開いている間は下のフッターを隠さないと、フッターのリンクに被る。
 * 見え方（幅 320〜1280・文字 200% で、ほかの要素と重ならない）は E2E（`block-gaps.spec.ts`）が見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { rules } from '@tasuki/test-css';

const css = readFileSync(path.resolve(__dirname, '../src/index.css'), 'utf8');

describe('.hub-records-list', () => {
  it('Given index.css / When 一覧を開いている間のフッターの規則を読む / Then フッターを visibility: hidden にする（場所は空けたまま・Tab も届かない）', () => {
    const bodies = rules(css)
      .filter((r) => r.selector === '.site-shell:has(.hub-records-list) > .ui-site-footer')
      .map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/visibility:\s*hidden;/);
  });
});

describe('.site-shell（一覧を開いている間の下の余白）', () => {
  it('Given index.css / When 一覧を開いている間の背景の枠の規則を読む / Then --hub-records-reach を下の余白に使い、content-box にして中身の行を縮めない（#763）', () => {
    const bodies = rules(css)
      .filter((r) => r.selector === '.site-shell:has(.hub-records-list)')
      .map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/padding-block-end:\s*var\(--hub-records-reach,\s*0px\);/);
    expect(bodies[0]).toMatch(/box-sizing:\s*content-box;/);
  });
});
