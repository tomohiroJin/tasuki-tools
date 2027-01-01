/**
 * 一覧の先頭の見出しの行（#956・PR 3・設計 §9）。一覧と一緒に送る。2 件より少なければ何も出さない。
 * 「直前の並びに戻す」は末尾に置く（出入りで、ほかのボタンの場所が動かない）。
 * 戻して消えるボタンのフォーカスは、呼び出し側へ返す（隣の並べ直すボタンへ移すと、続けた Enter でまた並べ直す）。
 *
 * 区切りがある時は、区切りの見出しに置く（PR 4）。「並べ直す」の字は省き、読み上げ名にどの区切りかを含める。
 */
import { inSection, SORT_KEYWORD, SORT_LABEL, SORT_TIME, UNSORT_BUTTON } from '../copy';
import { useHeldFocus } from '../hooks/use-held-focus';
import type { SortAction } from '../move';

interface Props {
  /** 区切りの名前。区切りが無ければ省く */
  readonly section?: string;
  /** 2 件以上ある */
  readonly visible: boolean;
  readonly canUnsort: boolean;
  readonly disabled: boolean;
  readonly onSort: (action: SortAction) => void;
  readonly onLostFocus: () => void;
}

export function SortBar({ section, visible, canUnsort, disabled, onSort, onLostFocus }: Props) {
  const focusProps = useHeldFocus<SortAction>(onLostFocus);
  const button = (action: SortAction, label: string) => (
    <button
      type="button"
      className="ui-button ui-button--quiet ui-button--sm"
      aria-disabled={disabled}
      aria-label={section === undefined ? undefined : inSection(label, section)}
      onClick={() => onSort(action)}
      {...focusProps(action)}
    >
      {label}
    </button>
  );

  if (!visible) return null;
  return (
    <div className="memo-sortbar">
      {section === undefined && <span className="memo-sort-label">{SORT_LABEL}</span>}
      {button('time', SORT_TIME)}
      {button('keyword', SORT_KEYWORD)}
      {canUnsort && button('unsort', UNSORT_BUTTON)}
    </div>
  );
}
