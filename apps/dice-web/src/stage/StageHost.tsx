/**
 * 舞台の差し込み口（#725）。`DiceRoom.tsx` は舞台としてこれだけを描き、`NumbersStage` を直接読まない（外の署名は変えない）。
 *
 * 3D（`DiceStage3D`）か、数字だけの盤（`NumbersStage`）かを出し分ける。判断は純粋関数（`fallbackReasonOf`）が持ち、ここは入力を集めて描くだけ。
 * 次のどれかなら数字の盤（**出目が数字の盤で読める。空の盤・壊れた表示にしない**）:
 * - 動きを減らす設定（途中で切り替えたときも、3D を外して片付け、数字の盤に戻る）
 * - WebGL2 が取れない・文脈を失った・3D の塊の読み込みに失敗した（配り直しで古い塊が消えた）・描画で例外が出た・面への割り付けに失敗した
 *
 * **3D の塊は `React.lazy` の動的 import の先にだけ置く**。動きを減らす設定と、`WebGL2RenderingContext` の型が無い端末では塊を読みに行かない。
 * 型はあるが文脈が作れない端末（ソフトウェア描画ではない無効の GPU など）は、塊を読み、3D の舞台が文脈を作れなかったと分かってから数字の盤へ戻る
 * （下調べで文脈を作ると、ソフトウェア描画で数秒止まるため。`use-stage-mode.ts`）。
 * この中では three・cannon-es を読まない（`tests/stage-lazy-boundary.test.ts` が見る）。
 * 数字の盤へ戻した理由は、動きを減らす設定も含めて知らせる（`FALLBACK_NOTES`。#898）。閉じられる（閉じた記録は `use-note-dismissals.ts`）。
 * 3D を描いている間と、3D の塊を読んでいる間の数字の盤には出さない。
 * 見た目と目の表記の選択は 3D を描いているときだけ出し、選びを端末に覚える（`src/storage/stage-quality.ts`・`stage-numerals.ts`）。出す場所は盤の下か、渡された差し込み先（`qualityTarget`）。
 * 区画（`layout`・`slot`）は決めない（受けた札と `layout` をそのまま渡す）。経過（`elapsedMs`）も進めない。
 */
import { Component, Suspense, lazy, useCallback, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePrefersReducedMotion } from '@tasuki/web-kit/room';
import { FALLBACK_NOTES } from '../copy-stage';
import { loadStageNumerals, saveStageNumerals } from '../storage/stage-numerals';
import { loadStageQuality, saveStageQuality } from '../storage/stage-quality';
import { NumeralsSelect } from './NumeralsSelect';
import { NumbersStage } from './NumbersStage';
import { QualityToggle } from './QualityToggle';
import { fallbackReasonOf } from './stage-mode';
import type { DiceNumerals, StageLayout, StageQuality, StageTray } from './types';
import { useNoteDismissals } from './use-note-dismissals';
import { useWebgl2Support } from './use-stage-mode';

export interface StageHostProps {
  readonly trays: readonly StageTray[];
  readonly layout: StageLayout;
  /**
   * 「ダイスの見た目」の選択の差し込み先（#769。「式を組む・保存する」の枠の中）。渡すと、選択は盤の下でなくこの要素の中に出す
   * （要素が無い間は出さない）。渡さなければ、これまでどおり盤の下に出す
   */
  readonly qualityTarget?: HTMLElement | null;
}

/** 3D の塊。ここが唯一の入口（動的 import）。 */
const DiceStage3D = lazy(() => import('./DiceStage3D'));

/** 子（3D の塊）の読み込み・描画の例外を受けて、親へ知らせる。知らせたあとは何も描かない（親が数字の盤へ替える） */
class StageBoundary extends Component<{ readonly onError: () => void; readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.props.onError();
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export function StageHost({ trays, layout, qualityTarget }: StageHostProps): ReactNode {
  const { dismissed, dismiss } = useNoteDismissals();
  const reducedMotion = usePrefersReducedMotion();
  const webgl2 = useWebgl2Support();
  const [contextLost, setContextLost] = useState(false);
  const [rendererUnavailable, setRendererUnavailable] = useState(false);
  const [importFailed, setImportFailed] = useState(false);
  const [labelFailed, setLabelFailed] = useState(false);
  const [quality, setQuality] = useState<StageQuality>(() => loadStageQuality());
  const [numerals, setNumerals] = useState<DiceNumerals>(() => loadStageNumerals());

  // 失敗は、同じページの中では 3D に戻さない（行き来で見た目が揺れない）
  const onContextLost = useCallback(() => setContextLost(true), []);
  const onLabelFailed = useCallback(() => setLabelFailed(true), []);
  const onRenderFailed = useCallback(() => setImportFailed(true), []);
  // 3D の舞台が自分の文脈を作れなかった（下調べは文脈を作らないので、ここで初めて分かる）。数字の盤と同じ `webgl2` の理由
  const onRendererUnavailable = useCallback(() => setRendererUnavailable(true), []);
  const changeQuality = useCallback((next: StageQuality) => {
    setQuality(next);
    saveStageQuality(next);
  }, []);
  const changeNumerals = useCallback((next: DiceNumerals) => {
    setNumerals(next);
    saveStageNumerals(next);
  }, []);

  const reason = fallbackReasonOf({ reducedMotion, webgl2: webgl2 && !rendererUnavailable, contextLost, importFailed, labelFailed });
  if (reason !== null) {
    // 知らせは盤の中に置く（盤の外に足すと盤の区画を分け合って、知らせが遅れて出たとき盤の箱が縮む。#785）
    const note = dismissed.has(reason) ? undefined : { text: FALLBACK_NOTES[reason], onClose: () => dismiss(reason) };
    return <NumbersStage trays={trays} layout={layout} note={note} />;
  }
  const choices = (
    <>
      <QualityToggle quality={quality} onChange={changeQuality} />
      <NumeralsSelect numerals={numerals} onChange={changeNumerals} />
    </>
  );
  return (
    <>
      <StageBoundary onError={onRenderFailed}>
        <Suspense fallback={<NumbersStage trays={trays} layout={layout} />}>
          <DiceStage3D
            trays={trays}
            layout={layout}
            quality={quality}
            numerals={numerals}
            onContextLost={onContextLost}
            onLabelFailed={onLabelFailed}
            onRenderFailed={onRenderFailed}
            onRendererUnavailable={onRendererUnavailable}
          />
        </Suspense>
      </StageBoundary>
      {qualityTarget === undefined ? choices : qualityTarget !== null && createPortal(choices, qualityTarget)}
    </>
  );
}
