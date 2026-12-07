/**
 * これから振るダイス（#725 設計 §4.9 の振る前の確かめ）。
 *
 * 項ごとに、色・面の札を個数ぶん静止して並べ（色の印と色の名前の両方。D100 は D10 の札 2 個を組で）、
 * 項ごとの色を選ぶ。各項に「色ちがいで足す」を置く。**式（面・個数・色）だけから描き、出目・ログ・盤を読まない**。
 */
import { useEffect, useId, useRef } from 'react';
import { AUTO_COLOR, DICE_COLORS, TERM_COLORS, assignDiceColors, type DiceColor, type DiceSides, type TermColor } from '@tasuki/dice-core';
import { COLOR_NAMES, sidesLabel } from '../../copy';
import { AUTO_COLOR_LABEL, PREVIEW_EMPTY, PREVIEW_HEADING, VARIANT_BUTTON, termColorLabel, variantLabel } from '../../copy-input';
import { variantBlockOf, type Draft } from '../../input/draft';
import { addReasonText } from './reasons';

export interface DicePreviewProps {
  readonly draft: Draft;
  readonly onColor: (termIndex: number, color: TermColor) => void;
  readonly onVariant: (termIndex: number) => void;
}

const isTermColor = (value: string): value is TermColor => (TERM_COLORS as readonly string[]).includes(value);

/** 札 1 個ぶん。色の印は CSS が `data-color` で当て、字は面の表記（色だけに頼らない） */
function Tile({ sides, color }: { sides: DiceSides; color: DiceColor }) {
  return (
    <span className="dice-tile" data-color={color} data-sides={sides}>
      {sidesLabel(sides === 100 ? 10 : sides)}
    </span>
  );
}

export function DicePreview({ draft, onColor, onVariant }: DicePreviewProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const selects = useRef(new Map<number, HTMLSelectElement>());
  const pendingFocus = useRef<number | null>(null);

  // 色ちがいで足した後は、新しい項の色の選択へフォーカスを移す
  useEffect(() => {
    if (pendingFocus.current === null) return;
    selects.current.get(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  });

  const terms = draft.spec.terms;
  // 振る前から、サーバーと同じ割り振りで 1 個ずつの色を見せる（おまかせの項は 1 個ずつ違う色）
  const dieColors = assignDiceColors(terms);
  const firstDieOf = terms.map((_, index) => terms.slice(0, index).reduce((sum, t) => sum + t.count, 0));
  return (
    <section className="dice-preview ui-stack ui-stack--tight" aria-labelledby={headingId}>
      <h2 id={headingId} className="dice-block-heading">
        {PREVIEW_HEADING}
      </h2>
      {terms.length === 0 ? (
        <p className="dice-preview-empty ui-note">{PREVIEW_EMPTY}</p>
      ) : (
        <ul className="dice-preview-terms">
          {terms.map((term, index) => {
            const expr = `${term.count}D${term.sides}`;
            const block = variantBlockOf(draft, index);
            const reasonId = `${baseId}-reason-${index}`;
            return (
              // 項は位置で識別する（同じ面・同じ色の項が並びうる）
              <li key={index} className="dice-preview-term" data-color={term.color}>
                <span className="dice-tiles" aria-hidden="true">
                  {Array.from({ length: term.count }, (_, i) => {
                    const color = dieColors[(firstDieOf[index] ?? 0) + i] ?? 'ruby';
                    return term.sides === 100 ? (
                      <span key={i} className="dice-tile-pair">
                        <Tile sides={100} color={color} />
                        <Tile sides={100} color={color} />
                      </span>
                    ) : (
                      <Tile key={i} sides={term.sides} color={color} />
                    );
                  })}
                </span>
                <span className="dice-preview-expr">{expr}</span>
                <select
                  className="ui-select"
                  aria-label={termColorLabel(index + 1, expr)}
                  value={term.color}
                  ref={(node) => {
                    if (node === null) selects.current.delete(index);
                    else selects.current.set(index, node);
                  }}
                  onChange={(event) => {
                    if (isTermColor(event.target.value)) onColor(index, event.target.value);
                  }}
                >
                  <option value={AUTO_COLOR}>{AUTO_COLOR_LABEL}</option>
                  {DICE_COLORS.map((color) => (
                    <option key={color} value={color}>
                      {COLOR_NAMES[color]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ui-button ui-button--secondary ui-button--sm"
                  aria-label={variantLabel(index + 1, expr)}
                  aria-describedby={block === null ? undefined : reasonId}
                  aria-disabled={block !== null ? 'true' : undefined}
                  onClick={() => {
                    // 押せないときも `disabled` にしない（押した瞬間にフォーカスが落ちて、理由が読まれない）。何もしない
                    if (block !== null) return;
                    pendingFocus.current = index + 1;
                    onVariant(index);
                  }}
                >
                  {VARIANT_BUTTON}
                </button>
                <p id={reasonId} className="dice-reason ui-note">
                  {addReasonText(block)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
