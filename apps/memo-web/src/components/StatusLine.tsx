/**
 * 状態の行（#956・設計 §5）。自分の操作の返事と接続の状態を、入力欄の一番上の 1 行に出す。
 *
 * 出すのは 1 つだけで、上が先: 欄の字の理由 → 接続の状態 → 呼び出し側が選んだ一言（{@link StatusNotice}）。
 * 行は中身が無くても 1 行分の高さを持ち（`index.css`）、出入りで欄を動かさない。
 * 読み上げの領域は常に置いて文だけを差し替える。送る前の理由は alert、ほかは status。
 *
 * 右端には「このメモを消す」（直している間）か「ぶら下げる」の切り替え（足している間）を置ける（文とは役割が違う操作なので、離す）。
 * 行のボタンにフォーカスがある時にそのボタンが消えたら、body へ落とさず {@link Props.onLostFocus} へ渡す。
 */
import type { Ref } from 'react';
import { useHeldFocus } from '../hooks/use-held-focus';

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
  /** `text` の中の長くなりうる名前。1 行に収める時は、ここだけを縮める */
  readonly clip?: { readonly open: string; readonly name: string; readonly close: string; readonly tail: string };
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
  /** 右端の切り替え（足している間の「ぶら下げる」） */
  readonly child: { readonly label: string; readonly pressed: boolean; readonly run: () => void } | null;
  /** 行のボタンがフォーカスを持ったまま消えた */
  readonly onLostFocus: () => void;
}

export function StatusLine({ ref, problem, connection, presses, notice, remove, child, onLostFocus }: Props) {
  const shown = problem === null && connection === null ? notice : null;
  const alert = problem?.alert === true ? problem : null;
  const note = problem === null ? (connection ?? shown?.text ?? '') : problem.alert ? '' : problem.text;
  const action = shown?.action;

  // どのボタンも、フォーカスを持ったまま消えうる
  const focusProps = useHeldFocus<string>(onLostFocus);

  return (
    <div ref={ref} className="memo-status">
      <p className="ui-note ui-note--error" role="alert">
        {alert !== null && <span key={alert.n}>{alert.text}</span>}
      </p>
      <p
        className={`${problem === null ? 'ui-note' : 'ui-note ui-note--error'}${shown?.clip !== undefined ? ' memo-oneline' : ''}`}
        role="status"
      >
        {note !== '' &&
          (shown?.clip === undefined ? (
            <span key={problem?.n ?? `press-${presses}`}>{note}</span>
          ) : (
            <>
              <span className="memo-quoted">
                {shown.clip.open}
                <span className="memo-clip">{shown.clip.name}</span>
                {shown.clip.close}
              </span>
              <span>{shown.clip.tail}</span>
            </>
          ))}
      </p>
      {action !== undefined && (
        <button
          key={action.label}
          type="button"
          className="ui-button ui-button--quiet ui-button--sm memo-see"
          onClick={(e) => action.run(e.currentTarget)}
          {...focusProps('action')}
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
          {...focusProps('remove')}
        >
          {remove.label}
        </button>
      )}
      {child !== null && (
        <button
          type="button"
          className="ui-button ui-button--quiet ui-button--sm memo-child"
          aria-pressed={child.pressed}
          onMouseDown={(e) => e.preventDefault()}
          onClick={child.run}
          {...focusProps('child')}
        >
          <span className="memo-check" aria-hidden="true" />
          {child.label}
        </button>
      )}
    </div>
  );
}
