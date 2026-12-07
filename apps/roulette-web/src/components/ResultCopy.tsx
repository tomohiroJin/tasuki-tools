import { useEffect, useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { localTzOffsetMin } from '../platform/timezone';
import { resultMarkdown, type RouletteResult } from '../result-markdown';
import { recordOf } from '../result-record';
import { useSaveRecord } from '../hooks/use-records';
import { historyPathFor } from '../router';
import { defaultNewId } from '../storage/list-store';
import { HISTORY_LINK, HISTORY_UNAVAILABLE, RESULT_COPY_BUTTON, RESULT_COPY_DONE, RESULT_COPY_FAILED, RESULT_COPY_MANUAL_FIELD } from '../copy';

/**
 * 結果の Markdown をコピーする（#676）。**結果の札が出ているときだけ描く**（描くかは画面が `resultOf` で決める）。
 * 呼ぶ側は結果ごとに `key`（回転の番号と決まった人数）を替える。結果が替わったとき、前の失敗の欄・知らせが残らず、見出しの時刻も取り直す。
 *
 * コピーに失敗したら、コピーするはずだった同じ文を選べる欄（`<textarea readonly>`）に出す
 * （poker の記録 #653・うちわけ #476 と同じ作法。失敗の表示は 2 秒で消さない）。
 */
export function ResultCopy({ result, roomCode, recordable, takeaway }: { result: RouletteResult; roomCode: string; recordable: boolean; takeaway?: TakeawayPort | undefined }) {
  // 時刻は部品を作ったとき（この端末でこの結果を最初に出したとき）に 1 度だけ取る。描き直しでは取り直さない
  const [stamp] = useState(() => ({ wallMs: Date.now(), tzOffsetMin: localTzOffsetMin() }));
  const markdown = resultMarkdown(result, stamp.wallMs, stamp.tzOffsetMin);
  // 残してよい結果が出たら、この端末に記録を残す（#671）。中身は「結果をコピー」と同じ文字列。残すのは 1 度だけ
  // （順番に回すは、一巡が開き終わったときの 1 件だけ。途中の列は残さない）
  const [recordId] = useState(defaultNewId);
  const saveFailed = useSaveRecord(recordOf(result, markdown, stamp.wallMs, recordId), recordable);
  const { copy, state } = useCopyText(markdown, { keepFailure: true });
  // 手で選ぶ欄は、失敗した試みで開き、成功した試みで閉じる。文が変わって state が idle に戻っても開いたまま残す
  const [manualKept, setManualKept] = useState(false);
  useEffect(() => {
    if (state === 'failed') setManualKept(true);
    else if (state === 'done') setManualKept(false);
  }, [state]);
  const manualOpen = state === 'failed' || (manualKept && state === 'idle');

  return (
    <section className="roulette-result-copy ui-stack ui-stack--tight">
      <button type="button" className="ui-button ui-button--secondary" onClick={() => void copy()}>
        {RESULT_COPY_BUTTON}
      </button>
      <p role="status" className="ui-note roulette-result-copy-status">
        {state === 'done' ? RESULT_COPY_DONE : state === 'failed' ? RESULT_COPY_FAILED : ''}
      </p>
      {takeaway && <TakeawayPutButton port={takeaway} slot="result" markdown={markdown} />}
      {manualOpen && (
        <textarea
          aria-label={RESULT_COPY_MANUAL_FIELD}
          className="ui-input roulette-result-copy-manual"
          readOnly
          rows={6}
          value={markdown}
          onFocus={(event) => {
            // iOS Safari は readOnly の欄で select() だけでは全文が選ばれないことがあるので、範囲も指す
            event.currentTarget.select();
            event.currentTarget.setSelectionRange(0, event.currentTarget.value.length);
          }}
        />
      )}
      <a className="ui-button ui-button--quiet roulette-result-history" href={historyPathFor(roomCode)} target="_blank" rel="noopener">
        {HISTORY_LINK}
      </a>
      {saveFailed && (
        <p role="status" className="ui-note roulette-result-copy-status">
          {HISTORY_UNAVAILABLE}
        </p>
      )}
    </section>
  );
}
