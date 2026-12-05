/**
 * 押せない理由の文言（#725）。上限の値は `dice-core` の `limits.ts` が正本で、ここは読むだけで写さない。
 */
import { MAX_MODIFIER_ABS, MAX_PHYSICAL_DICE } from '@tasuki/dice-core';
import { MODIFIER_NO_DICE, modifierLimitText, tooManyDiceText } from '../../copy-input';
import type { AddBlock, ModifierBlock } from '../../input/draft';

export function addReasonText(block: AddBlock | null): string {
  return block === null ? '' : tooManyDiceText(MAX_PHYSICAL_DICE);
}

export function modifierReasonText(block: ModifierBlock | null): string {
  if (block === null) return '';
  if (block === 'no-dice') return MODIFIER_NO_DICE;
  return modifierLimitText(MAX_MODIFIER_ABS);
}
