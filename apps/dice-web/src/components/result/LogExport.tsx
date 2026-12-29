/**
 * ログの出力（#725・設計 §12.5）。ログの見出しの行の 2 行目に「Markdown でコピー」「CSV で保存」を置く。
 * 文言と振る舞いは、うちわけ（`apps/track-web/src/components/TakeHome.tsx`）に揃える。
 *
 * - **出す行（`rows`）は呼ぶ側が決める**（ログの行と同じ。止まった行・動きを減らす設定では全部。未公開の伏せた出目は
 *   `exportRowsOf` が本人の端末でも落としている）。出す行が無いときは押せない
 * - 2 つのボタンは 1 つの行の箱（`.dice-log-take`）にまとめ、見出し・切り替えの行から分ける（#910）
 * - 知らせは `role="status"` の 1 か所（最後に押した方の結果。リセットの成功もここ・#909）。コピーに失敗したら、同じ文を選べる欄（`<textarea readonly>`）に出す
 * - 知らせの行は、結果の知らせが無い間、呼ぶ側の一言（`idleNote`。件数の上限・#896）を出す。同じ 1 行に重ねるので、一覧の高さは変わらない。
 *   一言は `role="status"` の外に置く（読み上げを増やさない）
 * - 時刻と時間帯は、押す操作に使う文を作るとき（出す行が変わったとき）に端末の時計から取る。CSV の名前は押したときに読む。
 *   端末には保存しない（その場でファイルに落とすだけ）
 */
import { useEffect, useRef, useState } from 'react';
import { useManualCopy, ManualCopyField } from '@tasuki/invite-ui';
import { COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, CSV_BUTTON, CSV_DONE, LOG_CLEARED } from '../../copy-result';
import { downloadTextFile } from '../../platform/download';
import { localTzOffsetMin } from '../../platform/timezone';
import type { ExportRow } from '../../result/export-rows';
import { csvFileName, logCsv } from '../../result/log-csv';
import { useLogMarkdown, type ExportStampStore } from './use-log-markdown';

/** 「保存しました」「リセットしました」を、行が変わっても残す長さ（ms）。「コピーしました」が消えるまでと同じ */
const DONE_HOLD_MS = 2000;

export function LogExport({
  rows,
  exportStamp,
  idleNote,
  cleared,
  logEmpty,
}: {
  rows: readonly ExportRow[];
  /** 見出しの時刻の置き場。**無ければ、このログの作り直しごとに取り直す**（作り直されない親が渡す） */
  exportStamp?: ExportStampStore | undefined;
  /** 結果の知らせが無い間に、知らせの行へ出す一言。無ければ null */
  idleNote: string | null;
  /** 自分のリセットが通った回数 */
  cleared: number;
  /** 絞る前のログに行が無いか。`rows` は「自分」で絞った後なので、リセットの知らせを下ろす判断には使えない */
  logEmpty: boolean;
}) {
  const markdown = useLogMarkdown(rows, exportStamp);
  const { copy, state, manualOpen } = useManualCopy(markdown);
  // 知らせの欄に出す結果の持ち主（最後に押した方）
  const [last, setLast] = useState<'copy' | 'csv' | 'clear'>('copy');
  // 今の文を CSV で保存したか。出す行が変わったら「保存しました」を消す（残すと、次の振りの後も今の行を保存したように読め、`idleNote` も出ない）。
  // 文を覚えて比べると、絞りを切り替えて同じ文に戻った時にまた出て、消えない（#899）。
  // ただし押してから `DONE_HOLD_MS` は残す（何人かで振っていると、押した直後に行が変わり、読む前に消える）
  const [csvSaved, setCsvSaved] = useState(false);
  const [csvHeld, setCsvHeld] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(holdTimer.current), []);
  useEffect(() => () => setCsvSaved(false), [markdown]);
  const csvDone = csvHeld || csvSaved;
  const empty = rows.length === 0;
  // 「リセットしました」は、増えた時だけ出し、行がまた出たら下ろす（転がっていた振りがすぐ止まっても、読める長さは残す）。
  // 開き直したログには出さない
  const clearedSeen = useRef(cleared);
  const [clearShown, setClearShown] = useState(false);
  const [clearHeld, setClearHeld] = useState(false);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clearTimer.current), []);
  useEffect(() => {
    if (cleared === clearedSeen.current) return;
    clearedSeen.current = cleared;
    setLast('clear');
    setClearShown(true);
    setClearHeld(true);
    clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => setClearHeld(false), DONE_HOLD_MS);
    setPressed((n) => n + 1);
  }, [cleared]);
  useEffect(() => {
    if (!clearHeld && !logEmpty) setClearShown(false);
  }, [clearHeld, logEmpty]);
  const result =
    last === 'copy' ? (state === 'done' ? COPY_DONE : state === 'failed' ? COPY_FAILED : '')
    : last === 'csv' ? (csvDone ? CSV_DONE : '')
    : clearShown ? LOG_CLEARED
    : '';
  // 押した回数。押した後の知らせが、送る領域（広い幅のログのタブの中ほど）の見える範囲の外に出ないよう、知らせの位置まで送る（#769 レビュー 5 回目 2）
  const [pressed, setPressed] = useState(0);
  const statusRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const status = statusRef.current;
    if (pressed === 0 || status === null || status.textContent === '') return;
    // 見える範囲の外にあるときだけ、最小の量で送る。動きは足さない（アニメーションを付けず、即座に送る。動きを減らす設定でも変わらない）
    if (typeof status.scrollIntoView === 'function') status.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // 出ている文で見る（`csvDone` で見ると、CSV の後にコピーを押した人を、CSV の時計が切れた時に送り直す）
  }, [pressed, result]);

  return (
    <div className="dice-log-export">
      <div className="dice-log-take">
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={empty}
        onClick={() => {
          setLast('copy');
          setPressed((n) => n + 1);
          // 書き込みが終わった後にも、もう一度知らせへ送る。古い経路（legacyCopy）は終わりに押したボタンへフォーカスを戻し、
          // 送り先の領域がそのボタンの位置へ戻って知らせが見える範囲の外に残る。前のコピーの done が 2 秒残っていると state が変わらず、
          // 下の effect が再び走らない（記録: 押した 14ms 後に focus で panel の scrollTop が 163 → 0）
          void copy().then(() => setPressed((n) => n + 1));
        }}
      >
        {COPY_BUTTON}
      </button>
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={empty}
        onClick={() => {
          setLast('csv');
          downloadTextFile(csvFileName(Date.now(), localTzOffsetMin()), logCsv(rows));
          setCsvSaved(true);
          setCsvHeld(true);
          clearTimeout(holdTimer.current);
          holdTimer.current = setTimeout(() => setCsvHeld(false), DONE_HOLD_MS);
          setPressed((n) => n + 1);
        }}
      >
        {CSV_BUTTON}
      </button>
      </div>
      <div className="dice-log-status-line">
        <p ref={statusRef} role="status" className="ui-note dice-log-export-status">
          {result}
        </p>
        {result === '' && idleNote !== null && <p className="ui-note dice-log-limit">{idleNote}</p>}
      </div>
      {manualOpen && (
        <ManualCopyField label={COPY_MANUAL_FIELD} className="ui-input dice-log-export-manual" rows={6} value={markdown} />
      )}
    </div>
  );
}
