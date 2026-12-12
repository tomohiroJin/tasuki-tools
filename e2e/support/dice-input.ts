/**
 * ダイスの入力の補助（#725 の入力の PR）。凍結した `support/dice.ts` は変えず、ボタンで式を組む手順だけをここに足す。
 * 文言は `apps/dice-web/src/copy-input.ts` の現物（既存の spec と同じく、画面の字を直接書く）。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { measureDock } from './buttons';
import { openPanel, showPatterns } from './dice';

/** 面ごとの「足す」ボタン（読み上げの名前は「D6 を 1 個足す」）。 */
export function addDieButton(page: Page, sides: number): Locator {
  return page.getByRole('button', { name: `D${sides} を 1 個足す`, exact: true });
}

/** 項の「色ちがいで足す」ボタン（読み上げの名前は「色ちがいで足す（1 番目の 2D6）」。項の番目は 1 始まりで、同じ式の項が並んでも 1 つに決まる）。 */
export function variantButton(page: Page, nth: number, expr: string): Locator {
  return page.getByRole('button', { name: `色ちがいで足す（${nth} 番目の ${expr}）`, exact: true });
}

/** 項の色の選択（ラベルは「1 番目の 2D6 の色」の形。項の番目は 1 始まりで、同じ式の項が並んでも 1 つに決まる）。 */
export function termColorSelect(page: Page, nth: number, expr: string): Locator {
  return page.getByLabel(`${nth} 番目の ${expr} の色`, { exact: true });
}

/** 修正値の「+1」ボタン。 */
export function modifierUpButton(page: Page): Locator {
  return page.getByRole('button', { name: '+1', exact: true });
}

/** 保存したパターンの札（広い幅。脇のタブ「パターン」の中。名前の読み上げは「式」だけ（初めの 6 つは名前が無い））。 */
export function presetButton(page: Page, expr: string): Locator {
  return page.getByRole('list', { name: '保存したパターン' }).getByRole('button', { name: expr, exact: true });
}

/** 保存したパターンを選ぶ（広い幅は札を押す・積む幅は選ぶ欄で選ぶ。どちらでも式の欄が書き換わる。#769）。 */
export async function pickPattern(page: Page, expr: string): Promise<void> {
  await showPatterns(page);
  if ((await page.getByRole('tab', { name: 'パターン', exact: true }).count()) > 0) {
    await presetButton(page, expr).click();
    return;
  }
  await page.getByRole('combobox', { name: '保存したパターン' }).selectOption({ label: expr });
}

/** 式の欄と「振る」の区画（積む幅は下端に留めた帯・広い幅は脇の下端。#769）。 */
export function inputDock(page: Page): Locator {
  return page.locator('.dice-form');
}

/** 面の「足す」を押す（押すたびに個数の表示が増えるのを待たず、続けて押せる）。 */
export async function addDice(page: Page, sides: number, times: number): Promise<void> {
  await openPanel(page);
  for (let i = 0; i < times; i += 1) await addDieButton(page, sides).click();
}

/**
 * 先頭から Tab で `target` まで進み、帯に隠れないことを見る（WCAG 2.4.11）。
 * `buttons.ts` の `expectFocusNotHiddenByDock` は押した先の字で探すので、字を持たない入力（チェック）には使えない。
 */
export async function expectTabTargetClearOfDock(page: Page, dock: Locator, target: Locator, label: string): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('body').focus();
  const handle = await target.elementHandle();
  if (handle === null) throw new Error(`${label}: Tab の行き先が見つからない`);
  let reached = false;
  for (let i = 0; i < 80 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate((el) => document.activeElement === el, handle);
  }
  expect(reached, `${label}: Tab で行き先に届かない`).toBe(true);
  const bottom = await target.evaluate((el) => el.getBoundingClientRect().bottom);
  const { top } = await measureDock(dock);
  expect(bottom, `${label}: Tab で辿った先が帯の下に隠れる`).toBeLessThanOrEqual(top + 0.5);
}
