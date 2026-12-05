/**
 * 舞台の差し込み口（#725）。`DiceRoom.tsx` は舞台としてこれだけを描き、`NumbersStage` を直接読まない。
 *
 * いまは `quality` を `'lite'` にして `NumbersStage` を描くだけ。3D の PR が、この中（`src/stage/**`）で
 * 舞台の遅延読み込み・動きを減らす設定と WebGL なしの退避（`NumbersStage` に戻す）・軽量版の切り替えを入れる。
 * `quality` は `StageHost` が決める（`DiceRoom.tsx` からは渡さない）。
 */
import type { ReactNode } from 'react';
import { NumbersStage } from './NumbersStage';
import type { StageLayout, StageTray } from './types';

export interface StageHostProps {
  readonly trays: readonly StageTray[];
  readonly layout: StageLayout;
}

export function StageHost({ trays, layout }: StageHostProps): ReactNode {
  return <NumbersStage trays={trays} layout={layout} quality="lite" />;
}
