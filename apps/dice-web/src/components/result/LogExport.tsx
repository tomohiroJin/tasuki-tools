/**
 * ログの出力（#725・設計 §12.5）。ログの見出しの行に「Markdown でコピー」「CSV で保存」を置く。
 * 文言と振る舞いは、うちわけ（`apps/track-web/src/components/TakeHome.tsx`）に揃える。
 *
 * - **出す行（`rows`）は呼ぶ側が決める**（ログの行と同じ。止まった行・動きを減らす設定では全部。未公開の伏せた出目は
 *   `exportRowsOf` が本人の端末でも落としている）。出す行が無いときは押せない
 * - 知らせは `role="status"` の 1 か所（最後に押した方の結果）。コピーに失敗したら、同じ文を選べる欄（`<textarea readonly>`）に出す
 * - 時刻と時間帯は、押す操作に使う文を作るとき（出す行が変わったとき）に端末の時計から取る。CSV の名前は押したときに読む。
 *   端末には保存しない（その場でファイルに落とすだけ）
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCopyText } from '@tasuki/invite-ui';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, CSV_BUTTON, CSV_DONE } from '../../copy-result';
import { downloadTextFile } from '../../platform/download';
import { localTzOffsetMin } from '../../platform/timezone';
import type { ExportRow } from '../../result/export-rows';
import { csvFileName, logCsv } from '../../result/log-csv';
import { logMarkdown } from '../../result/log-markdown';

/** 出す行の中身の識別（行が変わったら、見出しの時刻を取り直す） */
function signatureOf(rows: readonly ExportRow[]): string {
  return JSON.stringify(rows);
}

/** 文の見出しの時刻（出す行の識別つき）。 */
export interface ExportStamp {
  readonly signature: string;
  readonly wallMs: number;
  readonly tzOffsetMin: number;
}
/** 見出しの時刻の置き場（`{ current }` の入れ物）。幅が替わってログが作り直されても、同じ行なら時刻を引き継ぐために、作り直されない親が持つ。 */
export interface ExportStampStore {
  current: ExportStamp | null;
}

export function LogExport({
  rows,
  takeaway,
  takeawaySlot,
  exportStamp,
}: {
  /** 見出しの時刻の置き場。**無ければ、このログの作り直しごとに取り直す**（作り直されない親が渡す） */
  exportStamp?: ExportStampStore | undefined;
  rows: readonly ExportRow[];
  takeaway?: TakeawayPort | undefined;
  /** 持ち帰りの帯を描く置き場（一覧の領域の末尾。#766 と #769 の合わせ方）。無い間（最初の描画）は帯を描かない */
  takeawaySlot?: HTMLElement | null | undefined;
}) {
  const signature = signatureOf(rows);
  // 見出しの時刻は、出す行が変わったときだけ取り直す（描き直しでは取り直さない）。置き場は親が持つので、広い幅のタブと積む幅のシートの間で
  // ログが作り直されても、同じ行なら同じ文になる（作り直しで時刻が替わると、入れた文と違う文になり、入れた後の一言が消える・#766）
  const [ownStore] = useState<ExportStampStore>(() => ({ current: null }));
  const store = exportStamp ?? ownStore;
  if (store.current === null || store.current.signature !== signature) store.current = { signature, wallMs: Date.now(), tzOffsetMin: localTzOffsetMin() };
  const stamp = store.current;
  const markdown = logMarkdown(rows, stamp);
  const { copy, state } = useCopyText(markdown, { keepFailure: true });
  // 手で選ぶ欄は、失敗した試みで開き、成功した試みで閉じる。行が変わって state が idle に戻っても開いたまま残す
  const [manualKept, setManualKept] = useState(false);
  useEffect(() => {
    if (state === 'failed') setManualKept(true);
    else if (state === 'done') setManualKept(false);
  }, [state]);
  const manualOpen = state === 'failed' || (manualKept && state === 'idle');
  // 知らせの欄に出す結果の持ち主（最後に押した方）
  const [last, setLast] = useState<'copy' | 'csv'>('copy');
  const [csvDone, setCsvDone] = useState(false);
  const empty = rows.length === 0;
  // 押した回数。押した後の知らせが、送る領域（広い幅のログのタブの中ほど）の見える範囲の外に出ないよう、知らせの位置まで送る（#769 レビュー 5 回目 2）
  const [pressed, setPressed] = useState(0);
  const statusRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const status = statusRef.current;
    if (pressed === 0 || status === null || status.textContent === '') return;
    // 見える範囲の外にあるときだけ、最小の量で送る。動きは足さない（アニメーションを付けず、即座に送る。動きを減らす設定でも変わらない）
    if (typeof status.scrollIntoView === 'function') status.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pressed, state, csvDone]);

  return (
    <div className="dice-log-export">
      {/* 持ち帰りに入れる（#741）。帯は破線の縁で 1 行を丸ごと取り（#766）、脇の幅（279px）で約 190px になる。見出しの行に置くと、見出しの行の 44px のボタンの約束と
          一覧の行数（#769）が崩れるので、一覧の領域の末尾（`takeawaySlot`）へ描く。押す文字列は上のコピーと同じ `markdown`（置き場だけ別）。「CSV」の次の Tab はログの領域（既存の約束）のまま */}
      {takeaway && takeawaySlot && createPortal(<TakeawayPutButton port={takeaway} slot="log" markdown={markdown} disabled={empty} />, takeawaySlot)}
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={empty}
        onClick={() => {
          setLast('copy');
          setPressed((n) => n + 1);
          void copy();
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
          setCsvDone(true);
          setPressed((n) => n + 1);
        }}
      >
        {CSV_BUTTON}
      </button>
      <p ref={statusRef} role="status" className="ui-note dice-log-export-status">
        {last === 'copy' ? (state === 'done' ? COPY_DONE : state === 'failed' ? COPY_FAILED : '') : csvDone ? CSV_DONE : ''}
      </p>
      {manualOpen && (
        <textarea
          aria-label={COPY_MANUAL_FIELD}
          className="ui-input dice-log-export-manual"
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
