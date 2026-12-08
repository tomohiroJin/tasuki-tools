/**
 * 結果の持ち出し（#735・設計 §4.6）。「持ち帰りに入れる」「Markdown でコピー」「CSV で保存」。文言と振る舞いはダイスのログの出力に揃える。
 *
 * - 中身は amida-core の `toMarkdown`・`toCsv`（行は `resultRows`）。手直しの印は両方に残る
 * - **演出が終わるまで押せない**（`ready` が偽の間は 3 つとも押せない）
 * - CSV は BOM 付き UTF-8・名前は `amida-YYYYMMDD-HHMM.csv`（`result/csv-file.ts`）
 * - 知らせは `role="status"` の 1 か所（最後に押した方の結果）。コピーに失敗したら、同じ文を選べる欄に出す
 */
import { useEffect, useState } from 'react';
import { toCsv, toMarkdown, type ResultRow } from '@tasuki/amida-core';
import { useCopyText } from '@tasuki/invite-ui';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, CSV_BUTTON, CSV_DONE, EXPORT_WAIT } from '../copy';
import { downloadTextFile } from '../platform/download';
import { localTzOffsetMin } from '../platform/timezone';
import { csvFileName, withBom } from '../result/csv-file';

/** 持ち帰りの枠（`takeaway.put` の slot。サーバーは意味を解釈しない） */
export const TAKEAWAY_SLOT = 'result';

export interface ResultExportProps {
  readonly rows: readonly ResultRow[];
  readonly seq: number;
  /** 演出が終わった（押してよい） */
  readonly ready: boolean;
  readonly takeaway?: TakeawayPort | undefined;
}

export function ResultExport({ rows, seq, ready, takeaway }: ResultExportProps) {
  const markdown = toMarkdown(rows, seq);
  const { copy, state } = useCopyText(markdown, { keepFailure: true });
  const [manualKept, setManualKept] = useState(false);
  useEffect(() => {
    if (state === 'failed') setManualKept(true);
    else if (state === 'done') setManualKept(false);
  }, [state]);
  const manualOpen = state === 'failed' || (manualKept && state === 'idle');
  const [last, setLast] = useState<'copy' | 'csv'>('copy');
  const [csvDone, setCsvDone] = useState(false);
  const disabled = !ready || rows.length === 0;

  return (
    <div className="ui-stack ui-stack--tight amida-export">
      <div className="amida-export-actions">
        {takeaway && <TakeawayPutButton port={takeaway} slot={TAKEAWAY_SLOT} markdown={markdown} disabled={disabled} />}
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          disabled={disabled}
          onClick={() => {
            setLast('copy');
            void copy();
          }}
        >
          {COPY_BUTTON}
        </button>
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          disabled={disabled}
          onClick={() => {
            setLast('csv');
            downloadTextFile(csvFileName(Date.now(), localTzOffsetMin()), withBom(toCsv(rows)));
            setCsvDone(true);
          }}
        >
          {CSV_BUTTON}
        </button>
      </div>
      <p role="status" className="ui-note amida-notice">
        {!ready ? EXPORT_WAIT : last === 'copy' ? (state === 'done' ? COPY_DONE : state === 'failed' ? COPY_FAILED : '') : csvDone ? CSV_DONE : ''}
      </p>
      {manualOpen && (
        <textarea
          aria-label={COPY_MANUAL_FIELD}
          className="ui-input amida-export-manual"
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
    </div>
  );
}
