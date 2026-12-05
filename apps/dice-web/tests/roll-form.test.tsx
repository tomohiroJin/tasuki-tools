import { readdirSync, readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RollForm } from '../src/components/RollForm';
import { DICE_COLORS_KEY } from '../src/storage/dice-colors';
import {
  CLEAR_BUTTON_INPUT,
  MODIFIER_NO_DICE,
  MODIFIER_UP_TEXT,
  NOTATION_LABEL,
  PREVIEW_EMPTY,
  ROLL_BUTTON,
  ROLLING_HINT,
  SECRET_LABEL,
  VARIANT_BUTTON,
  addLabel,
  removeLabel,
  termColorLabel,
  tooManyDiceText,
  variantLabel,
} from '../src/copy-input';
import { COLOR_NAMES } from '../src/copy';
import { MAX_PHYSICAL_DICE } from '@tasuki/dice-core';

/** 画面ごとに端末の保存を空に戻す（振ると色の並びを覚えるため、試験の間で持ち越さない） */
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

function setup(props: Partial<{ canOperate: boolean; rolling: boolean }> = {}) {
  const onRoll = vi.fn();
  render(<RollForm canOperate={props.canOperate ?? true} rolling={props.rolling ?? false} onRoll={onRoll} />);
  const input = screen.getByLabelText(NOTATION_LABEL);
  const button = screen.getByRole('button', { name: ROLL_BUTTON });
  return { onRoll, input, button };
}

/**
 * @requirements #725 設計 §4.6（式を打って振る・伏せて振る）
 */
describe('RollForm', () => {
  it('Given 読める式 / When 振る / Then 項と修正値を secret: false で渡す', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '2d6+3' } });
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledTimes(1);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 3 }, false);
  });

  it('Given 伏せて振るにチェック / When 振る / Then secret: true で渡す', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '1D20' } });
    fireEvent.click(screen.getByLabelText(SECRET_LABEL));
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 20, color: 'ruby' }], modifier: 0 }, true);
  });

  it('Given 読めない式 / When 振る / Then 文言を出し、送らない', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('ダイスの式が読めません');
  });

  it('Given 空の式 / When 振る / Then 文言を出し、送らない', () => {
    const { onRoll, button } = setup();
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('Given 読めない式で出た文言 / When 式を直して振る / Then 文言が消えて送られる', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    fireEvent.change(input, { target: { value: '1d4' } });
    fireEvent.click(button);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onRoll).toHaveBeenCalledTimes(1);
  });

  it('Given 自分の振りが転がっている / When 見る / Then 「振る」は押せない', () => {
    const { onRoll, input, button } = setup({ rolling: true });
    fireEvent.change(input, { target: { value: '1d6' } });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 自分の振りが転がっている / When 式を打って Enter で送る / Then 送らない（ボタンを押さない送信も止める）', () => {
    const { onRoll, input } = setup({ rolling: true });
    fireEvent.change(input, { target: { value: '1d6' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 伏せて振るのラベル / When ラベルの字を押す / Then 同じ label の中のチェックが切り替わる', () => {
    setup();
    const check = screen.getByLabelText(SECRET_LABEL) as HTMLInputElement;
    expect(check.closest('label')).toHaveTextContent(SECRET_LABEL);
    expect(check.checked).toBe(false);
    fireEvent.click(screen.getByText(SECRET_LABEL));
    expect(check.checked).toBe(true);
  });

  it('Given 知らせの置き場 / When 文言が出ても消えても / Then 同じ要素が DOM にあり、文言だけが入れ替わる', () => {
    const { input, button } = setup();
    const slot = document.querySelector('[data-slot="dice-notice"]');
    expect(slot).not.toBeNull();
    expect(slot).toBeEmptyDOMElement();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    expect(document.querySelector('[data-slot="dice-notice"]')).toBe(slot);
    expect(slot).toContainElement(screen.getByRole('alert'));
    fireEvent.change(input, { target: { value: '1d4' } });
    expect(document.querySelector('[data-slot="dice-notice"]')).toBe(slot);
    expect(slot).toBeEmptyDOMElement();
  });

  it('Given 自分の振りが転がっている / When 見る / Then 「転がっている」の一言は知らせの置き場に出る', () => {
    setup({ rolling: true });
    const slot = document.querySelector('[data-slot="dice-notice"]');
    expect(slot).toContainElement(screen.getByText(ROLLING_HINT));
  });

  it('Given 切断中 / When 見る / Then 「振る」は押せない', () => {
    const { button } = setup({ canOperate: false });
    expect(button).toBeDisabled();
  });
});

/** 面の行の「足す」を n 回押す */
function addDice(sides: number, times: number): void {
  for (let i = 0; i < times; i += 1) fireEvent.click(screen.getByRole('button', { name: addLabel(sides) }));
}

/** 押せないボタンの理由（aria-describedby の先の文言）。指していなければ null */
function reasonOf(button: HTMLElement): string | null {
  const id = button.getAttribute('aria-describedby');
  if (id === null) return null;
  return document.getElementById(id)?.textContent ?? '';
}

/** @requirements #725 設計 §4.2・§12.2（ボタンが主役で、記法は近道） */
describe('RollForm（ボタンで式を組む）', () => {
  it('Given 開いた直後 / When 見る / Then 式の欄は空で、これから振るダイスは空のときの一言', () => {
    setup();
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveValue('');
    expect(screen.getByText(PREVIEW_EMPTY)).toBeInTheDocument();
  });

  it('Given 空の式 / When D6 の足すを 2 回押す / Then 式の欄は "2D6" で、振ると terms [{ count: 2, sides: 6, color: ruby }] を渡す', () => {
    const { onRoll, input, button } = setup();
    addDice(6, 2);
    expect(input).toHaveValue('2D6');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 0 }, false);
  });

  it('Given 10D6 / When 見る / Then D6 の足すは disabled で、aria-describedby の先に個数の上限が出ている', () => {
    setup();
    addDice(6, MAX_PHYSICAL_DICE);
    const add = screen.getByRole('button', { name: addLabel(6) });
    expect(add).toBeDisabled();
    expect(reasonOf(add)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
  });

  it('Given 4D100+1D6 / When 見る / Then D100 は押せず、D6 は押せる（10 個ちょうど）', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '4D100+1D6' } });
    expect(screen.getByRole('button', { name: addLabel(100) })).toBeDisabled();
    expect(screen.getByRole('button', { name: addLabel(6) })).toBeEnabled();
  });

  it('Given 2D6 / When 欄を "2D6+1D4" に書き換える / Then D4 の個数は 1 になり、これから振るダイスに D4 の札が 1 枚増える', () => {
    const { input } = setup();
    addDice(6, 2);
    expect(document.querySelectorAll('.dice-tile')).toHaveLength(2);
    fireEvent.change(input, { target: { value: '2D6+1D4' } });
    const row = document.querySelector('[data-sides="4"].dice-face-row');
    expect(row?.querySelector('.dice-face-count')).toHaveTextContent('1');
    expect(document.querySelectorAll('.dice-tile')).toHaveLength(3);
    expect(document.querySelectorAll('.dice-tile[data-sides="4"]')).toHaveLength(1);
  });

  it('Given 欄が "2D" / When D6 の足すを押す / Then 欄は最後に読めた式に 1 個足した記法に書き直される', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '2D6' } });
    fireEvent.change(input, { target: { value: '2D' } });
    addDice(6, 1);
    expect(input).toHaveValue('3D6');
  });

  it('Given 読めない式を打ち始めた / When 欄から離れる / Then その時にエラーの文言を出す（打っている間は出さない）', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '2D' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toHaveTextContent('ダイスの式が読めません');
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('Given 2D6 の項の色の選択 / When サファイアを選んで振る / Then terms の color は sapphire', () => {
    const { onRoll, button } = setup();
    addDice(6, 2);
    fireEvent.change(screen.getByLabelText(termColorLabel('2D6')), { target: { value: 'sapphire' } });
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'sapphire' }], modifier: 0 }, false);
    expect(screen.getAllByText(COLOR_NAMES.sapphire).length).toBeGreaterThan(0);
  });

  it('Given D6 を 2 回 / When 2D6 の行の「色ちがいで足す」→ D6 を 1 回 → 振る / Then 赤の 2D6 と青の 2D6 で、式の欄は "2D6+2D6"', () => {
    const { onRoll, input, button } = setup();
    addDice(6, 2);
    fireEvent.click(screen.getByRole('button', { name: variantLabel(6) }));
    addDice(6, 1);
    expect(input).toHaveValue('2D6+2D6');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith(
      {
        terms: [
          { count: 2, sides: 6, color: 'ruby' },
          { count: 2, sides: 6, color: 'sapphire' },
        ],
        modifier: 0,
      },
      false,
    );
  });

  it('Given 色ちがいで足した / When 見る / Then フォーカスは新しい項の色の選択へ移る', () => {
    setup();
    addDice(6, 1);
    fireEvent.click(screen.getByRole('button', { name: variantLabel(6) }));
    const selects = screen.getAllByLabelText(termColorLabel('1D6'));
    expect(selects).toHaveLength(2);
    expect(selects[1]).toHaveFocus();
  });

  it('Given 10D6 / When 見る / Then 「色ちがいで足す」は disabled で、aria-describedby の先に個数の上限の一言', () => {
    setup();
    addDice(6, MAX_PHYSICAL_DICE);
    const variant = screen.getByRole('button', { name: variantLabel(6) });
    expect(variant).toHaveTextContent(VARIANT_BUTTON);
    expect(variant).toBeDisabled();
    expect(reasonOf(variant)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
  });

  it('Given 開いた直後（項が無い） / When 見る / Then 修正値の +1・-1 は disabled で、aria-describedby の先に「先にダイスを選んでください」', () => {
    setup();
    const up = screen.getByRole('button', { name: MODIFIER_UP_TEXT });
    expect(up).toBeDisabled();
    expect(reasonOf(up)).toBe(MODIFIER_NO_DICE);
    expect(reasonOf(screen.getByRole('button', { name: '-1' }))).toBe(MODIFIER_NO_DICE);
  });

  it('Given 1D6 / When 修正値を +1 する / Then 欄は "1D6+1" で、振ると modifier 1 を渡す', () => {
    const { onRoll, input, button } = setup();
    addDice(6, 1);
    fireEvent.click(screen.getByRole('button', { name: MODIFIER_UP_TEXT }));
    expect(input).toHaveValue('1D6+1');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 6, color: 'ruby' }], modifier: 1 }, false);
  });

  it('Given 修正値 999 / When 見る / Then +1 は押せず、理由が出る', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '1D6+999' } });
    const up = screen.getByRole('button', { name: MODIFIER_UP_TEXT });
    expect(up).toBeDisabled();
    expect(reasonOf(up)).toContain('999');
  });

  it('Given 2D6+1 / When やり直す / Then 式の欄は空・修正値は 0', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '2D6+1' } });
    fireEvent.click(screen.getByRole('button', { name: CLEAR_BUTTON_INPUT }));
    expect(input).toHaveValue('');
    expect(screen.getByText(PREVIEW_EMPTY)).toBeInTheDocument();
    expect(document.querySelector('[data-slot="dice-modifier-value"]')).toHaveTextContent('0');
  });

  it('Given 2D6 / When D6 をへらす / Then 1D6、もう一度で式は空', () => {
    const { input } = setup();
    addDice(6, 2);
    fireEvent.click(screen.getByRole('button', { name: removeLabel(6) }));
    expect(input).toHaveValue('1D6');
    fireEvent.click(screen.getByRole('button', { name: removeLabel(6) }));
    expect(input).toHaveValue('');
    expect(screen.getByRole('button', { name: removeLabel(6) })).toBeDisabled();
  });

  it('Given よく使う式 / When 2D6 を押してそのまま振る / Then 式を置き換えて振る', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '1D20+4' } });
    fireEvent.click(screen.getByRole('button', { name: '2D6' }));
    expect(input).toHaveValue('2D6');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 0 }, false);
  });

  it('Given 自分の振りが転がっている / When よく使う式を押す / Then 式は変わるが「振る」は押せない', () => {
    const { onRoll, input, button } = setup({ rolling: true });
    fireEvent.click(screen.getByRole('button', { name: '3D6' }));
    expect(input).toHaveValue('3D6');
    addDice(4, 1);
    expect(input).toHaveValue('3D6+1D4');
    expect(button).toBeDisabled();
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When ボタンで式を組む / Then 式は組めるが「振る」は押せない', () => {
    const { input, button } = setup({ canOperate: false });
    addDice(6, 1);
    expect(input).toHaveValue('1D6');
    expect(button).toBeDisabled();
  });

  it('Given 赤の 2D6 を振った / When 続けて振る / Then 同じ式が残っていて、そのまま振り直せる', () => {
    const { onRoll, button } = setup();
    addDice(6, 2);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledTimes(2);
    expect(onRoll.mock.calls[1]?.[0]).toEqual(onRoll.mock.calls[0]?.[0]);
  });

  it('Given 帯 / When 見る / Then 「振る」は ui-actions--dock の最後の子で、フォームの最後の子が帯', () => {
    const { button } = setup();
    const dock = button.parentElement as HTMLElement;
    expect(dock).toHaveClass('ui-actions', 'ui-actions--dock');
    expect(dock.lastElementChild).toBe(button);
    expect(dock.closest('form')?.lastElementChild).toBe(dock);
  });
});

/** @requirements #725 設計 §4.9（面ごとに最後に使った色の並びを端末に覚える） */
describe('RollForm（色の並びを覚える）', () => {
  /** 画面を閉じて開き直す（端末の保存は残る） */
  const reopen = () => {
    cleanup();
    return setup();
  };

  it('Given D6 をサファイアにして振る / When 開き直す / Then D6 を足すとサファイア', () => {
    const { button } = setup();
    addDice(6, 1);
    fireEvent.change(screen.getByLabelText(termColorLabel('1D6')), { target: { value: 'sapphire' } });
    fireEvent.click(button);
    const again = reopen();
    addDice(6, 1);
    fireEvent.click(again.button);
    expect(again.onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 6, color: 'sapphire' }], modifier: 0 }, false);
  });

  it('Given 2D6 amber + 2D6 emerald を振った / When 開き直して D6 を 2 回・色ちがいで足す・D6 を 1 回 / Then terms は amber の 2D6 と emerald の 2D6', () => {
    const { onRoll, button } = setup();
    addDice(6, 2);
    fireEvent.change(screen.getByLabelText(termColorLabel('2D6')), { target: { value: 'amber' } });
    fireEvent.click(screen.getByRole('button', { name: variantLabel(6) }));
    fireEvent.change(screen.getAllByLabelText(termColorLabel('1D6'))[0] as HTMLElement, { target: { value: 'emerald' } });
    addDice(6, 1);
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith(
      {
        terms: [
          { count: 2, sides: 6, color: 'amber' },
          { count: 2, sides: 6, color: 'emerald' },
        ],
        modifier: 0,
      },
      false,
    );
    const again = reopen();
    addDice(6, 2);
    fireEvent.click(screen.getByRole('button', { name: variantLabel(6) }));
    addDice(6, 1);
    fireEvent.click(again.button);
    expect(again.onRoll).toHaveBeenCalledWith(
      {
        terms: [
          { count: 2, sides: 6, color: 'amber' },
          { count: 2, sides: 6, color: 'emerald' },
        ],
        modifier: 0,
      },
      false,
    );
  });

  it('Given 並びで色を変えただけ / When 開き直す / Then 覚えていない', () => {
    setup();
    addDice(6, 1);
    fireEvent.change(screen.getByLabelText(termColorLabel('1D6')), { target: { value: 'sapphire' } });
    expect(localStorage.getItem(DICE_COLORS_KEY)).toBeNull();
    const again = reopen();
    addDice(6, 1);
    fireEvent.click(again.button);
    expect(again.onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 6, color: 'ruby' }], modifier: 0 }, false);
  });

  it('Given 読めない保存 / When 振る / Then 振りは送られ、保存は上書きされない', () => {
    localStorage.setItem(DICE_COLORS_KEY, '{broken');
    const { onRoll, button } = setup();
    addDice(6, 2);
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(DICE_COLORS_KEY)).toBe('{broken');
  });

  it('Given 保存が書けない端末 / When 同じタブで振った後に続けて足す / Then 振っても例外を出さず、そのタブの中では覚える', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const { onRoll, button } = setup();
    addDice(6, 1);
    fireEvent.change(screen.getByLabelText(termColorLabel('1D6')), { target: { value: 'amber' } });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: CLEAR_BUTTON_INPUT }));
    addDice(6, 1);
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledTimes(2);
    expect(onRoll.mock.calls[1]?.[0]).toEqual({ terms: [{ count: 1, sides: 6, color: 'amber' }], modifier: 0 });
  });

  it('Given 読めない式のまま / When 振ろうとする / Then 送らず、覚えもしない', () => {
    const { input, button } = setup();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    expect(localStorage.getItem(DICE_COLORS_KEY)).toBeNull();
  });
});

/** @requirements #725 設計 §4.9（振る前の確かめは式だけから描き、出目を読まない） */
describe('入力の部品の境', () => {
  const dirs = [`${import.meta.dirname}/../src/components/input`, `${import.meta.dirname}/../src/input`, `${import.meta.dirname}/../src/components`];

  it('Given 入力の部品のファイル / When import を読む / Then DiceView・RollView・盤・ログを読まない', () => {
    const files = [
      ...dirs.slice(0, 2).flatMap((dir) => readdirSync(dir).map((name) => `${dir}/${name}`)),
      `${dirs[2]}/RollForm.tsx`,
    ].filter((path) => /\.tsx?$/.test(path));
    expect(files.length).toBeGreaterThan(8);
    for (const path of files) {
      const imports = readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => /^\s*(import|export)\b.*\bfrom\b|^\s*\} from\b/.test(line))
        .join('\n');
      expect(imports, path).not.toMatch(/DiceView|RollView|dice-view|RollLog|stage\//);
    }
  });

  it('Given input.css / When .dice-form を見る / Then 列は minmax(0, 1fr) で、子の最小幅で広がって帯ごと横に溢れない（幅は E2E が測る）', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/input.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.dice-form\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });

  it('Given input.css / When 色の印の規則を集める / Then [data-color] を含む規則のセレクタはどれも .dice-preview で始まる', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/input.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => (m[1] ?? '').trim()).filter((s) => s.includes('[data-color'));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      for (const part of selector.split(',')) expect(part.trim(), selector).toMatch(/^\.dice-preview\b/);
    }
  });
});
