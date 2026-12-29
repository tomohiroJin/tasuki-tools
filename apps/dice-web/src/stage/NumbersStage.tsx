/**
 * 数字だけの盤（#725）。`StageProps` を受け、盤ごとに名前と、ダイス 1 個ずつの札（面の数・色の名前・数字）を出す。
 *
 * **動きを減らす設定・WebGL なしのときの表示として、3D の部品が入った後も残る。**
 * - 札の数字は止まる（`elapsedMs` が `durationMs` に届く）まで待ちの表示にし、止まると数字になる。
 *   止まった後に見た目は変えない（光らせない・動かさない）
 * - `value` が `null`（他人が伏せて振った振り。公開の後も盤では `null` のまま。設計 §4.4・判定は `isHiddenOnStage`）は「？」
 * - `quality` は 3D の部品のための引数で、この部品の見た目は変えない
 */
import { CLOSE_BUTTON, COLOR_NAMES, dieLabel } from '../copy';
import { HIDDEN_VALUE, PENDING_VALUE, STAGE_EMPTY, STAGE_LABEL } from '../copy-result';
import { STAGE_NOTE_CLOSE_LABEL } from '../copy-stage';
import type { StageDie, StageProps, StageTray } from './types';

function valueText(die: StageDie, isSettled: boolean): string {
  if (die.value === null) return HIDDEN_VALUE;
  return isSettled ? String(die.value) : PENDING_VALUE;
}

function Tray({ tray }: { tray: StageTray }) {
  const isSettled = tray.elapsedMs >= tray.durationMs;
  return (
    <div role="group" aria-label={tray.owner} className="dice-tray" data-slot={tray.slot}>
      <p className="dice-tray-owner">{tray.owner}</p>
      <ul className="dice-cards">
        {tray.dice.map((die, index) => (
          // 1 つの振りの中のダイスは並びが変わらないので、位置を鍵にしてよい
          <li key={index} className="dice-card" data-color={die.color}>
            <span className="dice-card-kind">{dieLabel(die.sides, COLOR_NAMES[die.color])}</span>
            <span className="dice-card-value">{valueText(die, isSettled)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// `quality` はこの部品では使わない（3D の部品が受け取る引数で、数字の盤の見た目は変えない）
// `layout` は根の `data-layout` に出すだけ（位置は `result.css` が `data-layout`・`data-slot` から格子で決める）
/** 数字の盤の知らせ（#785・#898）。`text` は理由の一言、`onClose` は閉じる操作 */
export interface StageNote {
  readonly text: string;
  readonly onClose: () => void;
}

/**
 * 閉じるとボタンが消えるので、フォーカスを盤へ移す（迷子にしない）。
 * `tabindex` は移す間だけ付ける。付けたままにすると、盤（スクロールする箱）がキーの順から外れる
 */
function focusBoard(board: HTMLElement): void {
  board.setAttribute('tabindex', '-1');
  board.focus({ preventScroll: true });
  board.addEventListener('blur', () => board.removeAttribute('tabindex'), { once: true });
}

function Note({ note, onClose }: { note: string; onClose: (board: HTMLElement | null) => void }) {
  return (
    <div className="dice-stage-note">
      <p className="dice-stage-note-text ui-note" role="status">
        {note}
      </p>
      <button type="button" className="ui-button ui-button--quiet" aria-label={STAGE_NOTE_CLOSE_LABEL} onClick={(event) => onClose(event.currentTarget.closest('section'))}>
        {CLOSE_BUTTON}
      </button>
    </div>
  );
}

// `quality` はこの部品では使わない（3D の部品が受け取る引数で、数字の盤の見た目は変えない）
// `layout` は根の `data-layout` に出すだけ（位置は `result.css` が `data-layout`・`data-slot` から格子で決める）
// `note` は数字の盤へ戻した理由の知らせ（#785）。**盤の中の最初の行（札の上・全幅）に置く**（盤の外に兄弟として足すと、盤の区画の残りの高さを分け合って盤の箱が縮む。
// 知らせは 3D の舞台が文脈を作れなかったと分かった後に出るので、出る前後で盤の箱が動かないことが要る。最後の行だと、札が盤の高さを超えたときスクロールの下に隠れる。
// 盤のスクロールが上端のとき（開いた時など）は、最初の行なら見える。利用者が盤を下へ送ったあとに振り直すと上に隠れたままで、スクロールを戻す処理は無い）。空の盤の文（`.dice-hint`）とは別のクラス
export function NumbersStage({ trays, layout, note }: StageProps & { readonly note?: StageNote | undefined }) {
  return (
    <section className="dice-stage" aria-label={STAGE_LABEL} data-layout={layout}>
      {note !== undefined && (
        <Note
          note={note.text}
          onClose={(board) => {
            if (board !== null) focusBoard(board);
            note.onClose();
          }}
        />
      )}
      {trays.length === 0 ? <p className="dice-hint ui-note">{STAGE_EMPTY}</p> : trays.map((tray) => <Tray key={tray.key} tray={tray} />)}
    </section>
  );
}
