import { readdirSync, readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { foundBody, rulesOf } from '@tasuki/test-css/css-rules';
import { DiceRail } from '../src/components/DiceRail';
import { DICE_COLORS_KEY } from '../src/storage/dice-colors';
import {
  AUTO_COLOR_LABEL,
  BUILD_BUTTON,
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
  patternRollLabel,
} from '../src/copy-input';
import { COLOR_NAMES } from '../src/copy';
import { MAX_PHYSICAL_DICE } from '@tasuki/dice-core';

/** 画面ごとに端末の保存を空に戻す（振ると色の並びを覚えるため、試験の間で持ち越さない） */
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

function setup(props: Partial<{ canOperate: boolean; rolling: boolean }> = {}) {
  const onRoll = vi.fn();
  render(
    <DiceRail
      canOperate={props.canOperate ?? true}
      rolling={props.rolling ?? false}
      onRoll={onRoll}
      rolls={[]}
      you="p1"
      sinceReceivedMs={0}
      reducedMotion={false}
      canReveal
      onReveal={vi.fn()}
      onClear={vi.fn()}
      cleared={0}
      onQualitySlot={vi.fn()}
    />,
  );
  // 面・修正値・これから振るダイスは「式を組む・保存する」の枠の中。開いて使う（jsdom の既定は積む幅の「式を組む」）
  fireEvent.click(screen.getByRole('button', { name: BUILD_BUTTON }));
  const input = screen.getByLabelText(NOTATION_LABEL);
  const button = screen.getByRole('button', { name: ROLL_BUTTON });
  return { onRoll, input, button };
}

/**
 * @requirements #725 設計 §4.6（式を打って振る・伏せて振る）
 */
describe('DiceRail', () => {
  it('Given 読める式 / When 振る / Then 項と修正値を secret: false で渡す', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '2d6+3' } });
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledTimes(1);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 3 }, false);
  });

  it('Given 伏せて振るにチェック / When 振る / Then secret: true で渡す', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '1D20' } });
    fireEvent.click(screen.getByLabelText(SECRET_LABEL));
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 20, color: 'auto' }], modifier: 0 }, true);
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

/** 押せない姿か（`disabled` でなく `aria-disabled="true"`。フォーカスを保つため） */
function isBlocked(button: HTMLElement): boolean {
  expect(button).toBeEnabled(); // `disabled` 属性は付けない
  return button.getAttribute('aria-disabled') === 'true';
}

/** 押せないボタンの理由（aria-describedby の先の文言）。指していなければ null */
function reasonOf(button: HTMLElement): string | null {
  const id = button.getAttribute('aria-describedby');
  if (id === null) return null;
  return document.getElementById(id)?.textContent ?? '';
}

/** @requirements #725 設計 §4.2・§12.2（ボタンが主役で、記法は近道） */
describe('DiceRail（ボタンで式を組む）', () => {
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
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 0 }, false);
  });

  it('Given 10D6 / When 見る / Then D6 の足すは disabled で、aria-describedby の先に個数の上限が出ている', () => {
    setup();
    addDice(6, MAX_PHYSICAL_DICE);
    const add = screen.getByRole('button', { name: addLabel(6) });
    expect(isBlocked(add)).toBe(true);
    expect(reasonOf(add)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
  });

  it('Given 4D100+1D6 / When 見る / Then D100 は押せず、D6 は押せる（10 個ちょうど）', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '4D100+1D6' } });
    expect(isBlocked(screen.getByRole('button', { name: addLabel(100) }))).toBe(true);
    expect(isBlocked(screen.getByRole('button', { name: addLabel(6) }))).toBe(false);
  });

  it('Given 4D100+1D6（D100 だけが押せず、先頭の D4 は押せる） / When 見る / Then 面の一覧の下の 1 つの理由は、押せない面（D100）の理由で、D100 の足すがそれを指し、D4 の足すは何も指さない', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '4D100+1D6' } });
    const d100 = screen.getByRole('button', { name: addLabel(100) });
    expect(isBlocked(screen.getByRole('button', { name: addLabel(4) }))).toBe(false);
    expect(reasonOf(screen.getByRole('button', { name: addLabel(4) }))).toBeNull();
    expect(reasonOf(d100)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
    // 理由は面の行の中でなく一覧の下に 1 つだけ（面ごとに出すと、入力の列の高さに収まらない）
    expect(document.querySelectorAll('[data-slot="dice-faces"] .dice-reason')).toHaveLength(1);
    expect(document.querySelector('.dice-face-row .dice-reason')).toBeNull();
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
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '2D6')), { target: { value: 'sapphire' } });
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'sapphire' }], modifier: 0 }, false);
    expect(screen.getAllByText(COLOR_NAMES.sapphire).length).toBeGreaterThan(0);
  });

  it('Given 3D6 を選んだだけ / When 振る前の「これから振るダイス」を見る / Then 色は「色はおまかせ」で、札は 1 個ずつ違う色', () => {
    setup();
    addDice(6, 3);
    const select = screen.getByLabelText(termColorLabel(1, '3D6')) as HTMLSelectElement;
    expect(select.value).toBe('auto');
    expect(screen.getByRole('option', { name: AUTO_COLOR_LABEL })).toBeInTheDocument();
    const tiles = [...document.querySelectorAll('.dice-tile')].map((tile) => tile.getAttribute('data-color'));
    expect(tiles).toEqual(['ruby', 'sapphire', 'emerald']);
  });

  it('Given おまかせの 2D6 と 1D4 / When 振る前の「これから振るダイス」を見る / Then 札の色は式の通し番号で続く（2 つ目の項は 3 番目の色から）', () => {
    setup();
    addDice(6, 2);
    addDice(4, 1);
    const tiles = [...document.querySelectorAll('.dice-tile')].map((tile) => tile.getAttribute('data-color'));
    expect(tiles).toEqual(['ruby', 'sapphire', 'emerald']);
  });

  it('Given 3D6 の 1 個目の項をエメラルドにした / When 見る / Then 札は全部エメラルド（選んだ色は全部その色）', () => {
    setup();
    addDice(6, 3);
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '3D6')), { target: { value: 'emerald' } });
    const tiles = [...document.querySelectorAll('.dice-tile')].map((tile) => tile.getAttribute('data-color'));
    expect(tiles).toEqual(['emerald', 'emerald', 'emerald']);
  });

  it('Given D6 を 2 回 / When 2D6 の行の「色ちがいで足す」→ D6 を 1 回 → 振る / Then おまかせの 2D6 とエメラルドの 2D6 で、式の欄は "2D6+2D6"', () => {
    const { onRoll, input, button } = setup();
    addDice(6, 2);
    fireEvent.click(screen.getByRole('button', { name: variantLabel(1, '2D6') }));
    addDice(6, 1);
    expect(input).toHaveValue('2D6+2D6');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith(
      {
        terms: [
          { count: 2, sides: 6, color: 'auto' },
          { count: 2, sides: 6, color: 'emerald' },
        ],
        modifier: 0,
      },
      false,
    );
  });

  it('Given 色ちがいで足した / When 見る / Then フォーカスは新しい項の色の選択へ移る', () => {
    setup();
    addDice(6, 1);
    fireEvent.click(screen.getByRole('button', { name: variantLabel(1, '1D6') }));
    expect(screen.getByLabelText(termColorLabel(1, '1D6'))).toBeInTheDocument();
    expect(screen.getByLabelText(termColorLabel(2, '1D6'))).toHaveFocus();
  });

  it('Given 同じ式の項が並ぶ（2D6+2D6） / When 色の選択と「色ちがいで足す」を名前で引く / Then どちらも項ごとに 1 つだけ（名前が重ならず、見える字を含む）', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '2D6+2D6' } });
    for (const nth of [1, 2]) {
      expect(screen.getAllByLabelText(termColorLabel(nth, '2D6'))).toHaveLength(1);
      const variant = screen.getAllByRole('button', { name: variantLabel(nth, '2D6') });
      expect(variant).toHaveLength(1);
      // 見える字を、読み上げの名前が含む（WCAG 2.5.3）
      expect(variant[0]?.getAttribute('aria-label')).toContain(VARIANT_BUTTON);
      expect(variant[0]).toHaveTextContent(VARIANT_BUTTON);
    }
    expect(termColorLabel(1, '2D6')).not.toBe(termColorLabel(2, '2D6'));
    expect(variantLabel(1, '2D6')).not.toBe(variantLabel(2, '2D6'));
  });

  it('Given 10D6 / When 見る / Then 「色ちがいで足す」は aria-disabled で、aria-describedby の先に個数の上限の一言', () => {
    setup();
    addDice(6, MAX_PHYSICAL_DICE);
    const variant = screen.getByRole('button', { name: variantLabel(1, '10D6') });
    expect(variant).toHaveTextContent(VARIANT_BUTTON);
    expect(isBlocked(variant)).toBe(true);
    expect(reasonOf(variant)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
  });

  it('Given 開いた直後（項が無い） / When 見る / Then 修正値の +1・-1 は aria-disabled で、aria-describedby の先に「先にダイスを選んでください」', () => {
    setup();
    const up = screen.getByRole('button', { name: MODIFIER_UP_TEXT });
    expect(isBlocked(up)).toBe(true);
    expect(reasonOf(up)).toBe(MODIFIER_NO_DICE);
    expect(reasonOf(screen.getByRole('button', { name: '-1' }))).toBe(MODIFIER_NO_DICE);
  });

  it('Given 1D6 / When 修正値を +1 する / Then 欄は "1D6+1" で、振ると modifier 1 を渡す', () => {
    const { onRoll, input, button } = setup();
    addDice(6, 1);
    fireEvent.click(screen.getByRole('button', { name: MODIFIER_UP_TEXT }));
    expect(input).toHaveValue('1D6+1');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 1 }, false);
  });

  it('Given 修正値 999 / When 見る / Then +1 は押せず、理由が出る', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '1D6+999' } });
    const up = screen.getByRole('button', { name: MODIFIER_UP_TEXT });
    expect(isBlocked(up)).toBe(true);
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
    expect(isBlocked(screen.getByRole('button', { name: removeLabel(6) }))).toBe(true);
  });

  it('Given 保存したパターン / When 2D6 の札を押す / Then 式を置き換えて、そのまま振る（「振る」は押さない）', () => {
    // Given
    const { onRoll, input } = setup();
    fireEvent.change(input, { target: { value: '1D20+4' } });
    // When
    fireEvent.click(screen.getByRole('button', { name: patternRollLabel('2D6') }));
    // Then
    expect(input).toHaveValue('2D6');
    expect(onRoll).toHaveBeenCalledTimes(1);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 0 }, false);
  });

  it('Given 自分の振りが転がっている / When 保存したパターンを押す / Then 式は変わらず、振らない。ボタンで組んでも「振る」は押せない', () => {
    // Given
    const { onRoll, input, button } = setup({ rolling: true });
    // When
    fireEvent.click(screen.getByRole('button', { name: patternRollLabel('3D6') }));
    // Then
    expect(input).toHaveValue('');
    addDice(4, 1);
    expect(input).toHaveValue('1D4');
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

  it('Given 式の欄と「振る」 / When 見る / Then 「振る」は入力の行の最後の子で、入力の行は式の欄の部品の中・フォームは 1 つだけ', () => {
    const { button, input } = setup();
    const row = button.parentElement as HTMLElement;
    expect(row).toHaveClass('dice-field-row');
    expect(row.lastElementChild).toBe(button);
    expect(row.firstElementChild).toBe(input);
    expect(document.querySelectorAll('form')).toHaveLength(1);
    expect(button.closest('form')).toHaveClass('dice-form');
  });
});

/** @requirements #725 設計 §4.9（面ごとに最後に使った色の並びを端末に覚える） */
describe('DiceRail（色の並びを覚える）', () => {
  /** 画面を閉じて開き直す（端末の保存は残る） */
  const reopen = () => {
    cleanup();
    return setup();
  };

  it('Given D6 をサファイアにして振る / When 開き直す / Then D6 を足すとサファイア', () => {
    const { button } = setup();
    addDice(6, 1);
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '1D6')), { target: { value: 'sapphire' } });
    fireEvent.click(button);
    const again = reopen();
    addDice(6, 1);
    fireEvent.click(again.button);
    expect(again.onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 6, color: 'sapphire' }], modifier: 0 }, false);
  });

  it('Given 2D6 amber + 2D6 emerald を振った / When 開き直して D6 を 2 回・色ちがいで足す・D6 を 1 回 / Then terms は amber の 2D6 と emerald の 2D6', () => {
    const { onRoll, button } = setup();
    addDice(6, 2);
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '2D6')), { target: { value: 'amber' } });
    fireEvent.click(screen.getByRole('button', { name: variantLabel(1, '2D6') }));
    fireEvent.change(screen.getByLabelText(termColorLabel(2, '1D6')), { target: { value: 'emerald' } });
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
    fireEvent.click(screen.getByRole('button', { name: variantLabel(1, '2D6') }));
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
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '1D6')), { target: { value: 'sapphire' } });
    expect(localStorage.getItem(DICE_COLORS_KEY)).toBeNull();
    const again = reopen();
    addDice(6, 1);
    fireEvent.click(again.button);
    expect(again.onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 }, false);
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
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '1D6')), { target: { value: 'amber' } });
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

/** @requirements #725 設計 §12.2（欄を打ち直す途中で、色ちがいの組の色が失われない） */
describe('DiceRail（欄を 1 字ずつ打ち直す）', () => {
  const typeInto = typeNotation;
  const colorOf = (nth: number, expr: string): string => (screen.getByLabelText(termColorLabel(nth, expr)) as HTMLSelectElement).value;

  it('Given ルビーの 2D6 とエメラルドに変えた 2D6 / When 欄を後ろから 1 字ずつ消して 2D6+2 を通り、1 字ずつ打って 2D6+2D6 に戻す / Then 色はルビーとエメラルドのまま', () => {
    const { onRoll, input, button } = setup();
    typeInto(input, '2D6+2D6');
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '2D6')), { target: { value: 'ruby' } });
    fireEvent.change(screen.getByLabelText(termColorLabel(2, '2D6')), { target: { value: 'emerald' } });
    expect(input).toHaveValue('2D6+2D6');
    for (const step of ['2D6+2D', '2D6+2', '2D6+', '2D6+2']) typeInto(input, step);
    // 2D6+2 は「2D6 に修正値 +2」と読める（エメラルドの項は式から消える）
    expect(screen.queryByLabelText(termColorLabel(2, '2D6'))).not.toBeInTheDocument();
    expect(colorOf(1, '2D6')).toBe('ruby');
    for (const step of ['2D6+2D', '2D6+2D6']) typeInto(input, step);
    expect(colorOf(1, '2D6')).toBe('ruby');
    expect(colorOf(2, '2D6')).toBe('emerald');
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith(
      {
        terms: [
          { count: 2, sides: 6, color: 'ruby' },
          { count: 2, sides: 6, color: 'emerald' },
        ],
        modifier: 0,
      },
      false,
    );
  });

  it('Given 2D6 を組んでいる / When 欄を 2D にして振る / Then onRoll は呼ばれず、古い式（2D6）も送らず、理由が出る', () => {
    const { onRoll, input, button } = setup();
    addDice(6, 2);
    typeInto(input, '2D');
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('ダイスの式が読めません');
    expect(localStorage.getItem(DICE_COLORS_KEY)).toBeNull();
  });
});

/** @requirements #725 設計 §12.2（押せなくなる瞬間にフォーカスを失わず、理由を読ませる） */
describe('DiceRail（上限で押せなくなってもフォーカスが残る）', () => {
  /** クリックの前にフォーカスを置く（ブラウザでは押すとボタンにフォーカスが移る） */
  const press = (button: HTMLElement): void => {
    button.focus();
    fireEvent.click(button);
  };

  it('Given 9D6 / When 10 個目を足す / Then 「足す」にフォーカスが残り、理由が aria-describedby の先に出て、もう一度押しても 10 個のまま', () => {
    const { input } = setup();
    addDice(6, MAX_PHYSICAL_DICE - 1);
    const add = screen.getByRole('button', { name: addLabel(6) });
    press(add);
    expect(input).toHaveValue(`${MAX_PHYSICAL_DICE}D6`);
    expect(add).toHaveFocus();
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(reasonOf(add)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
    press(add);
    expect(input).toHaveValue(`${MAX_PHYSICAL_DICE}D6`);
    expect(add).toHaveFocus();
  });

  it('Given 1D6 / When D6 を 0 個にする / Then 「へらす」にフォーカスが残り、もう一度押しても式は空のまま', () => {
    const { input } = setup();
    addDice(6, 1);
    const remove = screen.getByRole('button', { name: removeLabel(6) });
    press(remove);
    expect(input).toHaveValue('');
    expect(remove).toHaveFocus();
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    press(remove);
    expect(input).toHaveValue('');
    expect(remove).toHaveFocus();
  });

  it('Given 1D6+998 / When +1 で 999 にする / Then 「+1」にフォーカスが残り、理由が出て、もう一度押しても 999 のまま', () => {
    const { input } = setup();
    typeNotation(input, '1D6+998');
    const up = screen.getByRole('button', { name: MODIFIER_UP_TEXT });
    press(up);
    expect(input).toHaveValue('1D6+999');
    expect(up).toHaveFocus();
    expect(up).toHaveAttribute('aria-disabled', 'true');
    expect(reasonOf(up)).toContain('999');
    press(up);
    expect(input).toHaveValue('1D6+999');
    expect(up).toHaveFocus();
  });

  it('Given 1D6-998 / When -1 で -999 にする / Then 「-1」にフォーカスが残り、もう一度押しても -999 のまま', () => {
    const { input } = setup();
    typeNotation(input, '1D6-998');
    const down = screen.getByRole('button', { name: '-1' });
    press(down);
    expect(input).toHaveValue('1D6-999');
    expect(down).toHaveFocus();
    expect(down).toHaveAttribute('aria-disabled', 'true');
    expect(reasonOf(down)).toContain('999');
    press(down);
    expect(input).toHaveValue('1D6-999');
    expect(down).toHaveFocus();
  });

  it('Given 9D6 / When 「色ちがいで足す」で 10 個目を足す / Then 新しい項の色の選択へフォーカスが移り、上限になった項の「色ちがいで足す」は押しても何も起きない', () => {
    const { input } = setup();
    addDice(6, MAX_PHYSICAL_DICE - 1);
    press(screen.getByRole('button', { name: variantLabel(1, `${MAX_PHYSICAL_DICE - 1}D6`) }));
    expect(input).toHaveValue(`${MAX_PHYSICAL_DICE - 1}D6+1D6`);
    expect(screen.getByLabelText(termColorLabel(2, '1D6'))).toHaveFocus();
    const variant = screen.getByRole('button', { name: variantLabel(2, '1D6') });
    expect(variant).toHaveAttribute('aria-disabled', 'true');
    expect(reasonOf(variant)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
    press(variant);
    expect(input).toHaveValue(`${MAX_PHYSICAL_DICE - 1}D6+1D6`);
    expect(variant).toHaveFocus();
  });

  it('Given 9D6+1D6（上限） / When 1 番の項の押せない「色ちがいで足す」を押す / Then フォーカスはそのまま（2 番の色の選択へ移らない）', () => {
    const { input } = setup();
    typeNotation(input, `${MAX_PHYSICAL_DICE - 1}D6+1D6`);
    const variant = screen.getByRole('button', { name: variantLabel(1, `${MAX_PHYSICAL_DICE - 1}D6`) });
    press(variant);
    expect(variant).toHaveFocus();
    expect(input).toHaveValue(`${MAX_PHYSICAL_DICE - 1}D6+1D6`);
    expect(reasonOf(variant)).toBe(tooManyDiceText(MAX_PHYSICAL_DICE));
  });

  it('Given 欄が読めない途中（2D） / When 押せない「へらす」・「+1」・「-1」を押す / Then 欄の文字は書き直されない', () => {
    const { input } = setup();
    typeNotation(input, '2D');
    press(screen.getByRole('button', { name: removeLabel(6) }));
    expect(input).toHaveValue('2D');
    press(screen.getByRole('button', { name: MODIFIER_UP_TEXT }));
    press(screen.getByRole('button', { name: '-1' }));
    expect(input).toHaveValue('2D');
  });

  it('Given 10D6 のあと欄が読めない途中（10D6+） / When 押せない「足す」を押す / Then 欄の文字は書き直されない', () => {
    const { input } = setup();
    typeNotation(input, `${MAX_PHYSICAL_DICE}D6`);
    typeNotation(input, `${MAX_PHYSICAL_DICE}D6+`);
    press(screen.getByRole('button', { name: addLabel(6) }));
    expect(input).toHaveValue(`${MAX_PHYSICAL_DICE}D6+`);
  });
});

/** 欄へ 1 回の入力として文字列を入れる（読めた式は式に反映される） */
function typeNotation(input: HTMLElement, value: string): void {
  fireEvent.change(input, { target: { value } });
}

/** @requirements #725 設計 §4.9（振る前の確かめは式だけから描き、出目を読まない） */
describe('入力の部品の境', () => {
  const dirs = [`${import.meta.dirname}/../src/components/input`, `${import.meta.dirname}/../src/input`, `${import.meta.dirname}/../src/components`];

  it('Given 入力の部品のファイル / When import を読む / Then DiceView・RollView・盤・ログを読まない', () => {
    const files = [
      ...dirs.slice(0, 2).flatMap((dir) => readdirSync(dir).map((name) => `${dir}/${name}`)),
      ...['NotationForm', 'RollNotice', 'PatternPanel', 'PatternCards', 'RailTabs'].map((name) => `${dirs[2]}/rail/${name}.tsx`),
    ].filter((path) => /\.tsx?$/.test(path));
    expect(files.length).toBeGreaterThan(12);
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

  it('Given input.css / When .dice-faces を見る / Then 面の一覧は幅があれば複数列の格子に並び（広い幅で入力と盤が 1 画面に収まる）、1 面ぶんの幅を下限にして狭い幅では 1 列になる（収まるかは E2E が測る）', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/input.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // 40rem 未満は 1 列に固定（格子は @media の中だけ）。外に書くと 430px 前後で 2 列になる
    const rule = /@media \(width >= 40rem\)\s*\{\s*\.dice-faces\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(12rem,\s*1fr\)\)/);
    // 枠（`.dice-panel`）は広い幅でも 40rem 前後の中央の箱なので、幅の段ごとの詰めは持たない（規則は 1 つ）
    const columns = rulesOf(css, '.dice-faces').flatMap((body) => /grid-template-columns:\s*([^;]+);/.exec(body)?.[1] ?? []);
    expect(columns).toEqual(['repeat(auto-fill, minmax(12rem, 1fr))']);
    // @media の外には列の指定が無い
    expect(/\.dice-faces\s*\{[^}]*grid-template-columns/.exec(css.replace(/@media[^{]*\{[\s\S]*?\n\}/g, ''))).toBeNull();
  });

  it('Given input.css / When .dice-field-row を見る / Then 入力と「振る」は 1 行で、欄が余りを取り、「振る」は右端。狭いとき（字を大きくした）は折り返して横に溢れない', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/input.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const row = foundBody(rulesOf(css, '.dice-field-row'), '.dice-field-row');
    expect(row).toMatch(/display:\s*flex;/);
    expect(row).toMatch(/flex-wrap:\s*wrap;/);
    const input = foundBody(rulesOf(css, '.dice-field-row > .ui-input'), '.dice-field-row > .ui-input');
    // 欄は、打った式（6 文字ぶん）が全部見える幅を下限にする。足りなければ「振る」が次の行へ回る（欄が 55px に潰れて式が途中までしか見えない・#769 レビュー 2 回目 1 の再現を防ぐ）
    expect(input).toMatch(/flex:\s*99 1 calc\(6ch \+ var\(--space-3\) \* 2 \+ 2px\);/);
    expect(input).toMatch(/min-inline-size:\s*calc\(6ch \+ var\(--space-3\) \* 2 \+ 2px\);/);
    const roll = foundBody(rulesOf(css, '.dice-field-row > .dice-roll'), '.dice-field-row > .dice-roll');
    expect(roll).toMatch(/margin-inline-start:\s*auto;/);
  });

  it('Given input.css / When 64rem 未満の .dice-form を見る / Then 画面の下端に留める帯（sticky・bottom 0・不透明の地と上の縁）で、帯の高さぶんフォーカスの送りの余白を取る', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/input.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const form = foundBody(rulesOf(css, '.dice-form').slice(1), '.dice-form');
    expect(form).toMatch(/position:\s*sticky;/);
    expect(form).toMatch(/bottom:\s*0;/);
    expect(form).toMatch(/background:\s*var\(--dock-ground\);/);
    expect(form).toMatch(/border-top:\s*1px solid var\(--dock-edge\);/);
    expect(css).toMatch(/scroll-padding-block-end:\s*calc\(var\(--dock-max-height\)/);
  });

  it('Given input.css / When 面の一覧の理由を見る / Then 理由は一覧の下に 1 つで、幅が狭いときは 2 行ぶん・40rem 以上は 1 行ぶん確保する（出入りで上の面の行も下の部品も動かない）', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/input.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const bodies = rulesOf(css, "[data-slot='dice-faces'] > .dice-reason");
    expect(bodies.map((body) => /min-block-size:\s*(\d)lh;/.exec(body)?.[1])).toEqual(['2', '1']);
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
