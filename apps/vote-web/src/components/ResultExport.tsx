/**
 * 開票した結果の持ち出し（#573・設計 §4.5）。「Markdown でコピー」と、持ち帰りの箱（#741）へ入れる口。
 *
 * - 文は vote-core の `resultMarkdown`（開票の写しから組む。匿名なら写しに名前があっても書かない）。コピーと持ち帰りで同じ文字列を渡す
 * - 知らせは `role="status"` の 1 か所。コピーに失敗したら、同じ文を選べる欄（`<textarea readonly>`）に出す（checkin-web と同じ作法）
 * - 開票前には置かない（呼ぶ側が開票後だけ描く。`resultMarkdown` も開票前は null）
 */
import { useEffect, useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import { resultMarkdown, type VoteView } from '@tasuki/vote-core';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { MD_COPY_BUTTON, MD_COPY_DONE, MD_COPY_FAILED, MD_COPY_MANUAL_FIELD } from '../copy';

/** 持ち帰りの枠（道具の画面が選ぶ短い綴り）。投票は結果の 1 枠だけ */
export const TAKEAWAY_SLOT = 'result';

export function ResultExport({ view, takeaway }: { view: VoteView; takeaway?: TakeawayPort | undefined }) {
  const markdown = resultMarkdown(view) ?? '';
  const { copy, state } = useCopyText(markdown, { keepFailure: true });
  // 手で選ぶ欄は、失敗した試みで開き、成功した試みで閉じる
  const [manualKept, setManualKept] = useState(false);
  useEffect(() => {
    if (state === 'failed') setManualKept(true);
    else if (state === 'done') setManualKept(false);
  }, [state]);
  const manualOpen = state === 'failed' || (manualKept && state === 'idle');
  if (markdown === '') return null;

  return (
    <div className="ui-stack ui-stack--tight vote-export">
      <div className="vote-export-actions">
        <button type="button" className="ui-button ui-button--secondary" onClick={() => void copy()}>
          {MD_COPY_BUTTON}
        </button>
        {takeaway && <TakeawayPutButton port={takeaway} slot={TAKEAWAY_SLOT} markdown={markdown} />}
      </div>
      <p role="status" className="vote-export-status">
        {state === 'done' ? MD_COPY_DONE : state === 'failed' ? MD_COPY_FAILED : ''}
      </p>
      {manualOpen && (
        <textarea
          aria-label={MD_COPY_MANUAL_FIELD}
          className="ui-input vote-export-manual"
          readOnly
          rows={8}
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
