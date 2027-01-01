/**
 * 状態の行（#956・設計 §5）。自分の操作の返事と接続の状態を、入力欄の一番上の 1 行に出す。
 *
 * 出すのは 1 つだけで、上が先: 欄の字の理由 → 接続の状態 → 足せていない件数と「見る」。
 * 行は中身が無くても 1 行分の高さを持ち（`index.css`）、出入りで欄を動かさない。
 * 読み上げの領域は常に置いて文だけを差し替える。送る前の理由は alert、ほかは status。
 */
import type { Ref } from 'react';
import { SEE_BUTTON, unsentCount } from '../copy';

/** 欄の字の理由。`alert` は送る前の判定、そうでなければ断られて欄へ戻した理由 */
export interface Problem {
  /** 同じ文が続いても読み上げるための通し番号 */
  readonly n: number;
  readonly text: string;
  readonly alert: boolean;
}

interface Props {
  readonly ref: Ref<HTMLDivElement>;
  readonly problem: Problem | null;
  readonly connection: string | null;
  /** 切れている間に「足す」を押した回数（同じ文でも、押すたびに読み上げる） */
  readonly presses: number;
  /** 足せていない（理由の付いた）件数 */
  readonly failed: number;
  readonly onSee: () => void;
}

export function StatusLine({ ref, problem, connection, presses, failed, onSee }: Props) {
  const count = problem === null && connection === null && failed > 0;
  const alert = problem?.alert === true ? problem : null;
  const note = problem === null ? (connection ?? (count ? unsentCount(failed) : '')) : problem.alert ? '' : problem.text;

  return (
    <div ref={ref} className="memo-status">
      <p className="ui-note ui-note--error" role="alert">
        {alert !== null && <span key={alert.n}>{alert.text}</span>}
      </p>
      <p className={problem === null ? 'ui-note' : 'ui-note ui-note--error'} role="status">
        {note !== '' && <span key={problem?.n ?? `press-${presses}`}>{note}</span>}
      </p>
      {count && (
        <button type="button" className="ui-button ui-button--quiet ui-button--sm memo-see" onClick={onSee}>
          {SEE_BUTTON}
        </button>
      )}
    </div>
  );
}
