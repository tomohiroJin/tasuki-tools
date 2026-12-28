/**
 * 終了の一覧を Markdown でコピーする操作（#676）。終了の一覧と一緒に、会が終わった後だけ描かれる。
 *
 * 文は `summaryMarkdown`（純関数）。見出しの日時 `at` は「この端末が会の終了を最初に受け取った時刻」で、呼ぶ側（`RunScreen`）が持つ
 * （映す表示の出入りで、この部品が作り直されても変わらない。agenda の状態は壁時計の終了時刻を持たないので、本当の終了時刻は作れない）。
 * コピーに失敗したら、同じ文を選べる欄（`<textarea readonly>`）に出す（poker の記録 #653・うちわけの持ち帰りと同じ作法。
 * 失敗の表示は 2 秒で消さない）。映す表示の出入りで、開いていた欄は閉じる（受容）。
 */
import { useMemo } from 'react';
import { useManualCopy, ManualCopyField } from '@tasuki/invite-ui';
import type { AgendaView } from '@tasuki/agenda-core';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { SUMMARY_COPY_BUTTON, SUMMARY_COPY_DONE, SUMMARY_COPY_FAILED, SUMMARY_COPY_MANUAL_FIELD } from '../copy';
import { summaryMarkdown, type SummaryMoment } from '../summary-markdown';

interface Props {
  view: AgendaView;
  /** 見出しに書く日時（この端末が会の終了を最初に受け取った時刻） */
  at: SummaryMoment;
  /** 持ち帰りに入れる口（#741）。渡さなければ「持ち帰りに入れる」は出さない */
  takeaway?: TakeawayPort | undefined;
}

export function SummaryCopy({ view, at, takeaway }: Props) {
  const markdown = useMemo(() => summaryMarkdown(view, at), [view, at]);
  const { copy, state, manualOpen } = useManualCopy(markdown);

  return (
    <div className="summary-copy">
      <div className="summary-copy-actions">
        <button type="button" className="ui-button ui-button--secondary" onClick={() => void copy()}>
          {SUMMARY_COPY_BUTTON}
        </button>
        <p role="status" className="summary-copy-status">
          {state === 'done' ? SUMMARY_COPY_DONE : state === 'failed' ? SUMMARY_COPY_FAILED : ''}
        </p>
        {takeaway && <TakeawayPutButton port={takeaway} slot="summary" markdown={markdown} />}
      </div>
      {manualOpen && (
        <ManualCopyField label={SUMMARY_COPY_MANUAL_FIELD} className="ui-input summary-copy-manual" rows={8} value={markdown} />
      )}
    </div>
  );
}
