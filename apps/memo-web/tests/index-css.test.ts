/**
 * 画面の CSS の契約（ADR 0035・設計 §5）。配置の結果は E2E が見る。
 */
import { describe, expect, it } from 'vitest';
import { collectRules, foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/index.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('余白の持ち主の約束', () => {
  it('Given メモの CSS / When 規則を読む / Then 子に縦の外側の余白を持たせない', () => {
    const rules = collectRules(code);
    expect(rules.filter((rule) => /margin-(block|top|bottom)/.test(rule.body))).toEqual([]);
    const shorthand = rules.flatMap((rule) => [...rule.body.matchAll(/(?:^|[;\s])margin:\s*([^;]+);/g)].map((m) => m[1]));
    expect(shorthand.filter((value) => value !== '0')).toEqual([]);
    expect(rules.length).toBeGreaterThan(8);
  });

  it('Given 色と字の大きさ / When 探す / Then 生の色と 5 段のほかの字の大きさを書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    const fontSizes = [...code.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fontSizes.length).toBeGreaterThan(0);
    expect(fontSizes.filter((value) => !/^var\(--font-size-(xs|sm|base|lg|xl)\)$/.test(value ?? ''))).toEqual([]);
  });
});

describe('入力欄の位置を動かさない組み方', () => {
  it('Given 一覧の面 / When 規則を読む / Then 大きさを中身から決めず（件数や残った 1 件で入力欄を押し下げない）、下限だけを持つ', () => {
    const stage = foundBody(rulesOf(code, '.memo-stage'), '.memo-stage');
    expect(stage).toMatch(/contain:\s*size;/);
    expect(stage).toMatch(/flex:\s*1 1 0;/);
    expect(stage).toMatch(/min-block-size:\s*var\(--memo-stage-min\);/);
  });

  it('Given 入力欄 / When 規則を読む / Then 固定や張り付きで一覧に重ねない（足りない画面では流れる）', () => {
    expect(code).not.toMatch(/position:\s*(fixed|sticky)/);
    expect(foundBody(rulesOf(code, '.memo-scroll'), '.memo-scroll')).toMatch(/overflow-y:\s*auto;/);
  });
});
