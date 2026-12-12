/**
 * 結果の表（#735・設計 §4.5）。`行き先 | メンバー | 手直し` と、行ごとの「入れ替える」。
 * 列の見出しと「お休み」は amida-core の持ち出しと同じ字（`copy.ts` が amida-core の定数を写す。どれも書体の常用の層に収まる）。
 *
 * - 手直しした行（くじで決まった担当といまの担当が違う行）に印を出す。**印は字（「あり」）でも示す**（色だけに頼らない）
 * - 入れ替えは 3 つの操作で同じ `amida.swap { a, b }` になる:
 *   - マウス: HTML の Drag and Drop API（行をドラッグして別の行に落とす）
 *   - タッチ・キーボード: 各行の「入れ替える」ボタン（1 つ目で選び、2 つ目で入れ替える。**Esc か同じボタンで選択を外す**）
 * - 入れ替えたこと・選んだこと・外したことは `aria-live`（`role="status"`）で読み上げる
 */
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { ADJUSTED_TEXT, type ResultRow } from '@tasuki/amida-core';
import {
  NO_DUTY_LABEL,
  RESULT_TABLE_LABEL,
  SWAP_BUTTON,
  SWAP_CLEARED,
  SWAP_COLUMN,
  SWAP_HINT_MORE,
  TABLE_COLUMNS,
  swapButtonLabel,
  swapDoneText,
  swapPickedText,
} from '../copy';

export interface ResultTableProps {
  readonly rows: readonly ResultRow[];
  readonly canOperate: boolean;
  onSwap(a: number, b: number): void;
  /** 選んだこと・入れ替えたこと・外したことの知らせ（枠の知らせへ出す） */
  onAnnounce(text: string): void;
}

const DRAG_TYPE = 'text/plain';

const destinationOf = (row: ResultRow): string => row.destination ?? NO_DUTY_LABEL;

export function ResultTable({ rows, canOperate, onSwap, onAnnounce }: ResultTableProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const hintId = useId();
  /** ドラッグ中の行（`dataTransfer` を読めない場面でも使えるよう、手元にも持つ） */
  const dragFrom = useRef<number | null>(null);

  const swapRows = (a: number, b: number): void => {
    if (a === b || !canOperate) return;
    onSwap(a, b);
    onAnnounce(swapDoneText(destinationOf(rows[a]!), destinationOf(rows[b]!)));
  };

  const clearSelection = (): void => {
    setSelected(null);
    onAnnounce(SWAP_CLEARED);
  };

  // Esc で選択を外す（フォーカスが表の外にあっても効く。選んでいる間だけ聞く）
  useEffect(() => {
    if (selected === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setSelected(null);
      onAnnounce(SWAP_CLEARED);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selected, onAnnounce]);

  const pressSwap = (slot: number): void => {
    if (selected === null) {
      setSelected(slot);
      onAnnounce(swapPickedText(destinationOf(rows[slot]!)));
      return;
    }
    if (selected === slot) {
      clearSelection();
      return;
    }
    setSelected(null);
    swapRows(selected, slot);
  };

  const onDragStart = (slot: number) => (event: DragEvent<HTMLTableRowElement>) => {
    dragFrom.current = slot;
    event.dataTransfer?.setData(DRAG_TYPE, String(slot));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  };
  const onDragOver = (event: DragEvent<HTMLTableRowElement>): void => {
    if (dragFrom.current === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  };
  const onDrop = (slot: number) => (event: DragEvent<HTMLTableRowElement>) => {
    event.preventDefault();
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null) return;
    setSelected(null);
    swapRows(from, slot);
  };

  return (
    <div className="amida-result">
      <span id={hintId} className="ui-visually-hidden">
        {SWAP_HINT_MORE}
      </span>
      <table className="amida-table" aria-label={RESULT_TABLE_LABEL} aria-describedby={hintId} role="table">
        <thead role="rowgroup">
          <tr role="row">
            {TABLE_COLUMNS.map((column) => (
              <th key={column} scope="col" role="columnheader">
                {column}
              </th>
            ))}
            <th scope="col" role="columnheader" aria-label={SWAP_COLUMN} />
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, slot) => (
            <tr
              key={slot}
              role="row"
              className={row.adjusted ? 'amida-table-row amida-table-row--adjusted' : 'amida-table-row'}
              data-adjusted={row.adjusted ? 'true' : undefined}
              draggable={canOperate}
              onDragStart={onDragStart(slot)}
              onDragOver={onDragOver}
              onDrop={onDrop(slot)}
              onDragEnd={() => {
                dragFrom.current = null;
              }}
            >
              <th scope="row" role="rowheader" className="amida-table-destination">
                {destinationOf(row)}
              </th>
              <td role="cell" className="amida-table-member">
                {row.owner?.name ?? ''}
              </td>
              <td role="cell" className="amida-table-adjusted">
                {row.adjusted && <span className="amida-adjusted-mark">{ADJUSTED_TEXT}</span>}
              </td>
              <td role="cell" className="amida-table-swap">
                <button
                  type="button"
                  className="ui-button ui-button--secondary ui-button--sm"
                  aria-label={swapButtonLabel(destinationOf(row))}
                  aria-pressed={selected === slot}
                  aria-describedby={hintId}
                  disabled={!canOperate}
                  onClick={() => pressSwap(slot)}
                >
                  {SWAP_BUTTON}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
