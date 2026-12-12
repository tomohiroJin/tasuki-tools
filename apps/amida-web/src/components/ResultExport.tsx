/**
 * 結果の持ち出し（#735・設計 §4.6）。「持ち帰りに入れる」「Markdown でコピー」「CSV で保存」。文言と振る舞いはダイスのログの出力に揃える。
 *
 * - 中身は amida-core の `toMarkdown`・`toCsv`（行は `resultRows`）。手直しの印は両方に残る
 * - **演出が終わるまで押せない**（`ready` が偽の間は 3 つとも押せない）
 * - CSV は BOM 付き UTF-8・名前は `amida-YYYYMMDD-HHMM.csv`（`result/csv-file.ts`）
 * - 知らせは枠の知らせ（`AmidaFrame` の `role="status"`）へ `onStatus` で渡す（最後に押した方の結果）。コピーに失敗したら、同じ文を選べる欄に出す
 *   （枠の高さを動かさないよう、欄は画面の下端に浮かせる）
 * - 帯の中に置く（`ui-actions--dock` の子として並ぶ）
 */
import { useEffect, useRef, useState } from 'react';
import { toCsv, toMarkdown, type ResultRow } from '@tasuki/amida-core';
import { useCopyText } from '@tasuki/invite-ui';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, CSV_BUTTON, CSV_DONE } from '../copy';
import { downloadTextFile } from '../platform/download';
import { localTzOffsetMin } from '../platform/timezone';
import { csvFileName, withBom } from '../result/csv-file';

/** 持ち帰りの枠（`takeaway.put` の slot。サーバーは意味を解釈しない） */
export const TAKEAWAY_SLOT = 'result';

/** 見えない写しの「持ち帰りに入れる」が使う、何も送らない口（状態は元の字） */
const IDLE_PORT: TakeawayPort = { put: () => undefined, statusOf: () => 'idle' };

/**
 * 結果の持ち出し（3 つのボタン）の見えない写し。選ぶ・たどる・結果のどの段でも、帯の同じ場所に重ねて、操作の数が段で変わっても
 * 帯の高さが同じになるようにする（`AmidaFrame` の `actionsGhost`）。持ち帰りのボタンは本物と同じ部品なので、字の幅（いちばん長い状態の字）も同じ。
 * 写しは `AmidaFrame` が `aria-hidden`・`visibility: hidden` で包むので、読み上げにも操作にも出ない。
 */
export function ResultActionsGhost() {
  return (
    <>
      <TakeawayPutButton port={IDLE_PORT} slot={TAKEAWAY_SLOT} markdown="" disabled />
      <span className="ui-button ui-button--secondary" data-t={COPY_BUTTON} />
      <span className="ui-button ui-button--secondary" data-t={CSV_BUTTON} />
    </>
  );
}

export interface ResultExportProps {
  readonly rows: readonly ResultRow[];
  readonly seq: number;
  /** 演出が終わった（押してよい） */
  readonly ready: boolean;
  readonly takeaway?: TakeawayPort | undefined;
  /** 知らせの字（空なら知らせ無し） */
  onStatus(text: string): void;
}

export function ResultExport({ rows, seq, ready, takeaway, onStatus }: ResultExportProps) {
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

  const statusText = !ready ? '' : last === 'copy' ? (state === 'done' ? COPY_DONE : state === 'failed' ? COPY_FAILED : '') : csvDone ? CSV_DONE : '';
  // 押した回数も依存に入れる（同じ文が続くとき、間に知らせが消えていても、押すたびに知らせ直す）
  const [presses, setPresses] = useState(0);
  /** コピーを押した回の通し番号（最後に押した回だけが知らせを切り替える） */
  const copyPress = useRef(0);
  useEffect(() => {
    if (statusText !== '') onStatus(statusText);
  }, [statusText, presses, onStatus]);

  return (
    <>
      {takeaway && <TakeawayPutButton port={takeaway} slot={TAKEAWAY_SLOT} markdown={markdown} disabled={disabled} />}
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={disabled}
        onClick={() => {
          // 結果が出る前に切り替えない（`state` は前の回の字のままなので、待つ間に前の回の知らせが読み上げられる）。終わった時に切り替えて数える。
          // 続けて押すと `copy` は追い越された回で何もせず戻る（`.then` は走る）ので、最後に押した回だけが切り替える
          const mine = ++copyPress.current;
          void copy().then(() => {
            if (mine !== copyPress.current) return;
            setLast('copy');
            setPresses((n) => n + 1);
          });
        }}
      >
        {COPY_BUTTON}
      </button>
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={disabled}
        onClick={() => {
          copyPress.current += 1; // 保留中のコピーが、後から終わって知らせを奪わない（最後に押した方の結果）
          setLast('csv');
          setPresses((n) => n + 1);
          downloadTextFile(csvFileName(Date.now(), localTzOffsetMin()), withBom(toCsv(rows)));
          setCsvDone(true);
        }}
      >
        {CSV_BUTTON}
      </button>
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
    </>
  );
}
