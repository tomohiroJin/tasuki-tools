/**
 * 直している 1 件を動かす帯（#956・PR 3・設計 §9）。面の下端に置く（入力欄は動かず、一覧が縮む）。
 * ボタンの場所は動かないので、続けて押せる。
 *
 * - 「ぶら下げる」は親なしの時だけ、「外に出す」は子の時だけ出し、**別の場所に置く**（同じ場所だと二度押しで戻る）。
 *   フォーカスのある方が消えたら、もう一方へ移し、直後のキーの押下は受けない
 * - 帯は、行の「直す」を押した直後に指の下へ出ることがある。出た直後のマウスと指の押下は受けない
 * - 端などで押せない時は、押せない見た目にして理由を添える（押すと、状態の行に理由が出る）
 * - 帯は直していない間も残す（持っていたフォーカスが消えたのを拾うため）
 */
import { useId, useLayoutEffect, useRef, type MouseEvent } from 'react';
import type { MemoItem } from '@tasuki/memo-core';
import { MOVE_BAR_LABEL, MOVE_DOWN, MOVE_UP, NEST, UNNEST } from '../copy';
import { useHeldFocus } from '../hooks/use-held-focus';
import { moveOf, type MoveAction } from '../move';
import { SETTLE_MS } from '../press-guard';

const LABELS: Record<MoveAction, string> = { up: MOVE_UP, down: MOVE_DOWN, nest: NEST, unnest: UNNEST };

interface Props {
  /** 区切りを決めた後の一覧と、見せている区切りの順（端で隣へ移る） */
  readonly items: readonly MemoItem[];
  readonly order: readonly (string | null)[];
  /** 直している 1 件（直していない・消された時は null） */
  readonly id: string | null;
  readonly disabled: boolean;
  readonly onMove: (action: MoveAction) => void;
  /** Esc（欄と同じく、直すのをやめる） */
  readonly onCancel: () => void;
  /** 帯のボタンがフォーカスを持ったまま消えて、移る先が無い */
  readonly onLostFocus: () => void;
}

export function MoveBar({ items, order, id, disabled, onMove, onCancel, onLostFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const reasonId = useId();
  const shownAt = useRef(0);
  /** フォーカスを移した先と時刻 */
  const handed = useRef<{ action: MoveAction; at: number } | null>(null);
  const visible = id !== null && items.some((item) => item.id === id);

  useLayoutEffect(() => {
    if (visible) shownAt.current = Date.now();
  }, [visible]);

  const focusProps = useHeldFocus<MoveAction>((lost) => {
    const other = lost === 'nest' ? 'unnest' : lost === 'unnest' ? 'nest' : null;
    const target = other === null ? null : ref.current?.querySelector<HTMLButtonElement>(`[data-move="${other}"]`);
    if (other !== null && target) {
      handed.current = { action: other, at: Date.now() };
      target.focus({ preventScroll: true });
    } else onLostFocus();
  });

  const press = (action: MoveAction, event: MouseEvent): void => {
    const keyboard = event.detail === 0;
    if (!keyboard && Date.now() - shownAt.current < SETTLE_MS) return;
    if (keyboard && handed.current?.action === action && Date.now() - handed.current.at < SETTLE_MS) return;
    onMove(action);
  };

  if (!visible) return null;
  const child = items.find((item) => item.id === id)!.parentId !== null;

  const blockedOf = (action: MoveAction): string | null => {
    const move = moveOf(items, id, action, order);
    return move !== null && 'blocked' in move ? move.blocked : null;
  };
  const shown: readonly (MoveAction | null)[] = ['up', 'down', child ? null : 'nest', child ? 'unnest' : null];

  /** 升は 4 つで、出さない操作の升は空ける（ボタンの場所を動かさない） */
  const button = (action: MoveAction | null, cell: number) => {
    if (action === null) {
      // 出さない方（ぶら下げる／外に出す）の字で幅を保つ。字は置かない（読み上げと試験の対象にしない）
      const label = LABELS[cell === 2 ? 'nest' : 'unnest'];
      return <span key={cell} className="ui-button ui-button--secondary ui-button--sm memo-move-gap" data-label={label} aria-hidden="true" />;
    }
    const blocked = blockedOf(action);
    return (
      <button
        key={action}
        type="button"
        className="ui-button ui-button--secondary ui-button--sm"
        data-move={action}
        aria-disabled={disabled || blocked !== null}
        aria-describedby={blocked === null ? undefined : `${reasonId}-${action}`}
        title={blocked ?? undefined}
        onClick={(e) => press(action, e)}
        {...focusProps(action)}
      >
        {LABELS[action]}
      </button>
    );
  };

  return (
    <div
      ref={ref}
      className="memo-movebar"
      role="group"
      aria-label={MOVE_BAR_LABEL}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onCancel();
      }}
    >
      <div className="memo-moves">{shown.map(button)}</div>
      {shown.map((action) => {
        const blocked = action === null ? null : blockedOf(action);
        return (
          blocked !== null && (
            <span key={action} id={`${reasonId}-${action}`} className="ui-visually-hidden">
              {blocked}
            </span>
          )
        );
      })}
    </div>
  );
}
