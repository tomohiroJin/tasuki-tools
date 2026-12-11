/**
 * 説明のページの中のリンクの行き先は、`SITE_PAGES` の定数から取る（#767）。経路の文字列を直に書くと、
 * 経路を変えたときに黙って食い違う。`siteHref` の第 1 引数に文字列のリテラルを渡していないことをソースで見る。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(import.meta.dirname, '../../src/site');

describe('説明のページのリンクの行き先', () => {
  it('Given site/ の TSX / When siteHref の呼び出しを探す / Then 経路を文字列で直書きしていない', () => {
    const offenders: string[] = [];
    for (const file of readdirSync(DIR).filter((f) => f.endsWith('.tsx'))) {
      const text = readFileSync(join(DIR, file), 'utf8');
      for (const m of text.matchAll(/siteHref\(\s*(['"`])\//g)) offenders.push(`${file}: ${m[0]}`);
    }
    expect(offenders).toEqual([]);
  });
});
