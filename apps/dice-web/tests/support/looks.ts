/** 試験で使う見た目の組（材質 × 軽い表示）。`lite` は前の「軽い」（ふつう＋軽い表示） */
import type { StageQuality } from '../../src/stage/types';

export const LOOKS = {
  standard: { material: 'standard', lite: false },
  crystal: { material: 'crystal', lite: false },
  lite: { material: 'standard', lite: true },
  crystalLite: { material: 'crystal', lite: true },
  gem: { material: 'gem', lite: false },
  gemLite: { material: 'gem', lite: true },
  metal: { material: 'metal', lite: false },
  metalLite: { material: 'metal', lite: true },
  stone: { material: 'stone', lite: false },
  stoneLite: { material: 'stone', lite: true },
  wood: { material: 'wood', lite: false },
  woodLite: { material: 'wood', lite: true },
  bone: { material: 'bone', lite: false },
  boneLite: { material: 'bone', lite: true },
} as const satisfies Record<string, StageQuality>;

export type LookName = keyof typeof LOOKS;
