/**
 * 玄関の「記録を見る」が開く一覧（`.hub-records-list`）の CSS（#763）。jsdom は寸法を測れないので、書いてある宣言そのものを見る。
 * 一覧を流れの外へ浮かせる（`position: absolute|fixed`）と、下のフッターのリンクを覆って場所が被る。
 * 見え方（幅 320〜1280・文字 200% で、ほかの要素と重ならない）は E2E（`block-gaps.spec.ts`）が見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { rules } from '@tasuki/test-css';

const css = readFileSync(path.resolve(__dirname, '../src/index.css'), 'utf8');

describe('.hub-records-list', () => {
  it('Given index.css / When 一覧の宣言を読む / Then 流れの中に置き、浮かせない（浮かせると下のフッターを覆う）', () => {
    const bodies = rules(css).filter((r) => r.selector === '.hub-records-list').map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toMatch(/position:\s*(absolute|fixed)/);
  });
});
