import { describe, expect, it } from 'vitest';
import { isComposingEnter } from '../src/room/composing-enter.js';

const event = (isComposing: boolean, keyCode: number) => ({ keyCode, nativeEvent: { isComposing } });

describe('変換の確定の Enter', () => {
  it('Given isComposing の Enter / When 見る / Then 確定の Enter', () => {
    expect(isComposingEnter(event(true, 13))).toBe(true);
  });

  it('Given keyCode 229（Safari は確定の Enter で isComposing が偽） / When 見る / Then 確定の Enter', () => {
    expect(isComposingEnter(event(false, 229))).toBe(true);
  });

  it('Given ふつうの Enter / When 見る / Then 確定ではない', () => {
    expect(isComposingEnter(event(false, 13))).toBe(false);
  });
});
