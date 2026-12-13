/**
 * 選択画面の小道具「卓の上のダイス」（#725）。
 *
 * 札の一覧（`TOOLS`）には入れず、札の並び（`.hand`）の外に置く。押すと同じルームのダイスへ入る。
 * 置き場（扇の右下・狭い幅は札の下）の見た目は E2E（`e2e/specs/dice-hub.spec.ts`）が測る。
 *
 * @requirements #725
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RoomChoice } from '../src/screens/RoomChoice.js';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools.js';

afterEach(cleanup);

function showChoice(code = 'ABC-123') {
  return render(
    <RoomChoice
      code={code}
      inviteUrl="https://example.test/?room=ab12"
      roster={null}
      connection="online"
      topicTitle={null}
      passphraseProtected={false}
      onSetPassphrase={() => undefined}
    />,
  );
}

describe('玄関の小道具', () => {
  it('Given ルーム ABC-123 の選択画面 / When 小道具を見る / Then 名前「Dice」のリンクで、行き先は /dice/?room=ABC-123', () => {
    showChoice('ABC-123');

    const prop = screen.getByRole('link', { name: /^Dice/ });
    expect(prop).toHaveAttribute('href', '/dice/?room=ABC-123');
    expect(prop).toHaveClass('hub-prop');
  });

  it('Given ルームコードに記号 / When 小道具を見る / Then encodeURIComponent で付く（URL の値でなく、渡されたコードから作る）', () => {
    showChoice('朝会 a&b=1');

    expect(screen.getByRole('link', { name: /^Dice/ })).toHaveAttribute('href', `/dice/?room=${encodeURIComponent('朝会 a&b=1')}`);
  });

  it('Given 小道具 / When 見える字を読む / Then 名前と一行説明で、別名（aria-label）を付けない', () => {
    showChoice();

    const prop = screen.getByRole('link', { name: /^Dice/ });
    const dice = OFF_HAND_TOOLS[0];
    expect(prop).not.toHaveAttribute('aria-label');
    expect(prop.textContent).toBe(`${dice.name}${dice.summary}`);
  });

  it('Given 選択画面 / When 札を数える / Then 札は区画の中の札の一覧の項目の合計（9・#573 で投票を、#735 であみだくじを足した）で、小道具はどの札の一覧の中にも無く、「決める」の札の一覧の直後にある', () => {
    showChoice();

    const outer = screen.getByRole('list', { name: 'ツール' });
    const hands = [...outer.querySelectorAll<HTMLElement>('ul.hand')];
    const cards = hands.flatMap((hand) => [...hand.querySelectorAll(':scope > li')]);
    expect(cards).toHaveLength(TOOLS.length);
    expect(TOOLS).toHaveLength(9);
    const prop = screen.getByRole('link', { name: /^Dice/ });
    for (const hand of hands) expect(hand).not.toContainElement(prop);
    // 小道具は「決める」の札の一覧の直後（同じ区画の中）にある
    const decide = screen.getByRole('list', { name: '決める' });
    // 小道具は動かない包み（`.hub-prop-slot`・#766 の 13 回目）の中。包みが札の一覧の直後にある
    expect(decide.nextElementSibling).toBe(prop.parentElement);
    expect(prop.parentElement).toHaveClass('hub-prop-slot');
    expect(decide.closest('section')).toContainElement(prop);
  });

  it('Given 小道具 / When 中の絵を見る / Then aria-hidden の svg で、img も外の資材も読まない', () => {
    showChoice();

    const prop = screen.getByRole('link', { name: /^Dice/ });
    const svg = prop.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(prop.querySelector('img, image, use, canvas')).toBeNull();
    expect(prop.innerHTML).not.toMatch(/https?:|url\(|href=/);
  });
});

describe('小道具の CSS', () => {
  const css = readFileSync(path.resolve(__dirname, '../src/index.css'), 'utf8');
  /** コメントを除いた CSS から、セレクタに `.hub-prop`・`.dice-prop` を含む規則の本体を取り出す。 */
  const bodies = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*\.(?:hub-prop|dice-prop)[^{}]*)\{([^{}]*)\}/g)].map((m) => m[2] ?? '');

  it('Given index.css / When 小道具の規則を見る / Then 規則がある', () => {
    expect(bodies.length).toBeGreaterThan(3);
  });

  it('Given 小道具の規則 / When 色・余白を見る / Then 生の色も生の余白も無く、トークンだけを読む', () => {
    const declarations = bodies.flatMap((body) => body.split(';').map((d) => d.trim()).filter((d) => d !== ''));
    expect(declarations.length).toBeGreaterThan(10);
    for (const declaration of declarations) {
      const [property = '', ...rest] = declaration.split(':');
      const value = rest.join(':').trim();
      expect(declaration, '生の色').not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\(/i);
      if (/^(?:color|background(?:-color)?|border(?:-[a-z]+)?-color|fill|stroke|outline-color)$/.test(property.trim())) {
        expect(value, `${property} はトークンか、色を持たない語`).toMatch(/^(?:var\(--[a-z0-9-]+\)|currentColor|none|transparent|inherit)$/);
      }
      if (/^(?:margin|padding|gap|row-gap|column-gap)(?:-[a-z]+)*$/.test(property.trim())) {
        // 数値の余白は 0 と auto と var() だけ（`calc` の中の数値もトークン経由）
        const rest = value
          .replace(/var\(--[a-z0-9-]+\)/g, '')
          .replace(/\b(?:auto|0|calc)\b/g, '')
          .replace(/[\s*+\-()]/g, '');
        expect(rest, `${property} の生の値`).toBe('');
      }
    }
  });
});
