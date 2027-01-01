/**
 * 状態の行（#956・設計 §5）。自分の操作の返事と接続の状態を、入力欄の一番上の 1 行に出す。
 *
 * 出すのは 1 つだけで、上が先: 欄の字の理由 → 接続の状態 → 呼び出し側が選んだ一言（{@link StatusNotice}）。
 * 行は中身が無くても 1 行分の高さを持ち（`index.css`）、出入りで欄を動かさない。
 * 読み上げの領域は常に置いて文だけを差し替える。送る前の理由は alert、ほかは status。
 *
 * 右端には「このメモを消す」を置ける（文とは役割が違う操作なので、離す）。
 * 行のボタンにフォーカスがある時にそのボタンが消えたら、body へ落とさず {@link Props.onLostFocus} へ渡す。
 */
import { useLayoutEffect, useRef, type Ref } from 'react';
import { ignoreRepeatedEnter } from '../press-events';

/** 欄の字の理由。`alert` は送る前の判定、そうでなければ断られて欄へ戻した理由 */
export interface Problem {
  /** 同じ文が続いても読み上げるための通し番号 */
  readonly n: number;
  readonly text: string;
  readonly alert: boolean;
}

/** 理由と接続の状態が無い時に出す一言と、その操作 */
export interface StatusNotice {
  readonly text: string;
  readonly action?: { readonly label: string; readonly run: (from: Element) => void };
}

interface Props {
  readonly ref: Ref<HTMLDivElement>;
  readonly problem: Problem | null;
  readonly connection: string | null;
  /** 切れている間に操作を押した回数（同じ文でも、押すたびに読み上げる） */
  readonly presses: number;
  readonly notice: StatusNotice | null;
  /** 右端の危ない操作（直している間の「このメモを消す」） */
  readonly remove: { readonly label: string; readonly disabled: boolean; readonly run: (from: Element) => void } | null;
  /** 行のボタンがフォーカスを持ったまま消えた */
  readonly onLostFocus: () => void;
}

export function StatusLine({ ref, problem, connection, presses, notice, remove, onLostFocus }: Props) {
  const shown = problem === null && connection === null ? notice : null;
  const alert = problem?.alert === true ? problem : null;
  const note = problem === null ? (connection ?? shown?.text ?? '') : problem.alert ? '' : problem.text;
  const action = shown?.action;

  // ボタンが持っていたフォーカス。取り外しの時の blur は React に届かないので、残っていれば「持ったまま消えた」
  const held = useRef(false);
  useLayoutEffect(() => {
    if (!held.current || document.activeElement !== document.body) return;
    held.current = false;
    onLostFocus();
  });

  // どちらのボタンも、フォーカスを持ったまま消えうる
  const focusProps = {
    onKeyDown: ignoreRepeatedEnter,
    onFocus: () => {
      held.current = true;
    },
    onBlur: () => {
      held.current = false;
    },
  };

  return (
    <div ref={ref} className="memo-status">
      <p className="ui-note ui-note--error" role="alert">
        {alert !== null && <span key={alert.n}>{alert.text}</span>}
      </p>
      <p className={problem === null ? 'ui-note' : 'ui-note ui-note--error'} role="status">
        {note !== '' && <span key={problem?.n ?? `press-${presses}`}>{note}</span>}
      </p>
      {action !== undefined && (
        <button
          key={action.label}
          type="button"
          className="ui-button ui-button--quiet ui-button--sm memo-see"
          onClick={(e) => action.run(e.currentTarget)}
          {...focusProps}
        >
          {action.label}
        </button>
      )}
      {remove !== null && (
        <button
          type="button"
          className="ui-button ui-button--danger ui-button--sm memo-remove"
          aria-disabled={remove.disabled}
          onClick={(e) => remove.run(e.currentTarget)}
          {...focusProps}
        >
          {remove.label}
        </button>
      )}
    </div>
  );
}
