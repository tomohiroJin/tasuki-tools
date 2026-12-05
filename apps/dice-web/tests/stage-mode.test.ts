/**
 * 舞台の出し分け（#725 3D の Task 4）。3D を出すか、数字の盤へ戻すか。
 */
import { describe, expect, it } from 'vitest';
import { fallbackReasonOf, stageModeOf, type StageModeInput } from '../src/stage/stage-mode';

const OK: StageModeInput = { reducedMotion: false, webgl2: true, contextLost: false, importFailed: false, labelFailed: false };

describe('stageModeOf', () => {
  it('Given どれも無い / When stageModeOf / Then 3d', () => {
    expect(stageModeOf(OK)).toBe('3d');
    expect(fallbackReasonOf(OK)).toBeNull();
  });

  it.each([
    ['動きを減らす設定', { reducedMotion: true }, 'reducedMotion'],
    ['WebGL2 なし', { webgl2: false }, 'webgl2'],
    ['文脈の喪失', { contextLost: true }, 'contextLost'],
    ['読み込みの失敗', { importFailed: true }, 'importFailed'],
    ['割り付けの失敗', { labelFailed: true }, 'labelFailed'],
  ] as const)('Given %s / When stageModeOf / Then numbers で、理由は %s の名前', (_label, over, reason) => {
    expect(stageModeOf({ ...OK, ...over })).toBe('numbers');
    expect(fallbackReasonOf({ ...OK, ...over })).toBe(reason);
  });

  it('Given 理由が重なる / When 理由を引く / Then 利用者の選び（動きを減らす）を先にする', () => {
    expect(fallbackReasonOf({ reducedMotion: true, webgl2: false, contextLost: true, importFailed: true, labelFailed: true })).toBe('reducedMotion');
  });
});
