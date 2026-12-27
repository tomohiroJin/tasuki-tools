// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { activatesOnEnter, isEditableTarget, shortcutKeyOf, type KeyContext, type KeyInput } from '../src/shortcut-keys';

const key = (over: Partial<KeyInput>): KeyInput => ({
  key: '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  isComposing: false,
  keyCode: 0,
  repeat: false,
  defaultPrevented: false,
  ...over,
});
const FREE: KeyContext = { editable: false, dialogOpen: false, onActivator: false };

/**
 * @requirements #743 K-15, K-16
 */
describe('押したキーを近道に直す', () => {
  it('Given 何も押していない / When r・R・V・n を押す / Then 小文字の近道になる', () => {
    // Given / When / Then
    expect(shortcutKeyOf(key({ key: 'r' }), FREE)).toBe('r');
    expect(shortcutKeyOf(key({ key: 'R' }), FREE)).toBe('r');
    expect(shortcutKeyOf(key({ key: 'V' }), FREE)).toBe('v');
    expect(shortcutKeyOf(key({ key: 'n' }), FREE)).toBe('n');
  });

  it.each(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'])('Given 数字 / When %s を押す / Then 同じ数字の近道になる', (k) => {
    expect(shortcutKeyOf(key({ key: k }), FREE)).toBe(k);
  });

  it('Given K・A・Enter / When 押す / Then それぞれの近道になる', () => {
    expect(shortcutKeyOf(key({ key: 'K' }), FREE)).toBe('k');
    expect(shortcutKeyOf(key({ key: 'a' }), FREE)).toBe('a');
    expect(shortcutKeyOf(key({ key: 'Enter' }), FREE)).toBe('enter');
  });

  it('Given Escape と Esc / When 押す / Then 拾わない（全員のゲームを 1 キーで閉じない）', () => {
    expect(shortcutKeyOf(key({ key: 'Escape' }), FREE)).toBeNull();
    expect(shortcutKeyOf(key({ key: 'Esc' }), FREE)).toBeNull();
  });

  it.each([['ctrlKey'], ['metaKey'], ['altKey']] as const)('Given %s を押している / When r を押す / Then 拾わない', (mod) => {
    expect(shortcutKeyOf(key({ key: 'r', [mod]: true }), FREE)).toBeNull();
  });

  it('Given 変換中（isComposing か keyCode 229） / When 1 を押す / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: '1', isComposing: true }), FREE)).toBeNull();
    expect(shortcutKeyOf(key({ key: '1', keyCode: 229 }), FREE)).toBeNull();
  });

  it('Given 押しっぱなし / When r が繰り返し届く / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: 'r', repeat: true }), FREE)).toBeNull();
  });

  it('Given ほかの処理が既定の動きを止めた / When r が届く / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: 'r', defaultPrevented: true }), FREE)).toBeNull();
  });

  it('Given 入力欄にいる / When r を押す / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: 'r' }), { ...FREE, editable: true })).toBeNull();
  });

  it('Given ダイアログが開いている / When r を押す / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: 'r' }), { ...FREE, dialogOpen: true })).toBeNull();
  });

  it('Given ボタンにいる / When Enter を押す / Then 拾わず、r は拾う', () => {
    const onButton = { ...FREE, onActivator: true };
    expect(shortcutKeyOf(key({ key: 'Enter' }), onButton)).toBeNull();
    expect(shortcutKeyOf(key({ key: 'r' }), onButton)).toBe('r');
  });

  it('Given 本文にいる / When Enter を押す / Then 拾う', () => {
    expect(shortcutKeyOf(key({ key: 'Enter' }), FREE)).toBe('enter');
  });

  it('Given Shift と 1 で ! が届く / When 押す / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: '!' }), FREE)).toBeNull();
  });

  it('Given 割り当てのない字 / When x を押す / Then 拾わない', () => {
    expect(shortcutKeyOf(key({ key: 'x' }), FREE)).toBeNull();
  });
});

function el(html: string): Element {
  const host = document.createElement('div');
  host.innerHTML = html;
  const found = host.firstElementChild;
  if (found === null) throw new Error('要素が作れません');
  return found;
}

/**
 * @requirements #743 K-15, K-16
 */
describe('フォーカスのある要素を見分ける', () => {
  it('Given input・select・textarea・contenteditable の中・contenteditable="false" / When 字を入れる要素かを見る / Then 前の 4 つは真・最後は偽', () => {
    expect(isEditableTarget(el('<input />'))).toBe(true);
    expect(isEditableTarget(el('<select></select>'))).toBe(true);
    expect(isEditableTarget(el('<textarea></textarea>'))).toBe(true);
    expect(isEditableTarget(el('<div contenteditable="true"><span>x</span></div>').firstElementChild)).toBe(true);
    expect(isEditableTarget(el('<div contenteditable="false"></div>'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it('Given button・a[href]・summary・role="button"・href の無い a・div / When Enter を譲るかを見る / Then 前の 4 つは真・後の 2 つは偽', () => {
    expect(activatesOnEnter(el('<button></button>'))).toBe(true);
    expect(activatesOnEnter(el('<a href="/x">x</a>'))).toBe(true);
    expect(activatesOnEnter(el('<details><summary>s</summary></details>').firstElementChild)).toBe(true);
    expect(activatesOnEnter(el('<div role="button"></div>'))).toBe(true);
    expect(activatesOnEnter(el('<a>x</a>'))).toBe(false);
    expect(activatesOnEnter(el('<div></div>'))).toBe(false);
    expect(activatesOnEnter(null)).toBe(false);
  });
});
