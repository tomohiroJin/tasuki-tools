/**
 * 持ち出し（#956・EARS 18・設計 §11）。「Markdown でコピー」「持ち帰りに入れる」と、名前を入れるかの選択。
 *
 * - 中身は保存済みの一覧（`memoMarkdown`）。コピーと持ち帰りは同じ文字列（`docs/adr/0040` 決定 2）。**押されたときだけ入れる**
 * - 名前は既定では入れない。選択はこの画面だけで持ち、端末に残さない
 * - 1 件も無い時は押せない
 * - 入力欄より下に置く（結果の文や手で選ぶ欄が出ても、入力欄と一覧は動かない）
 */
import { useState } from 'react';
import type { MemoItem } from '@tasuki/memo-core';
import { ManualCopyField, useManualCopy } from '@tasuki/invite-ui';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { COPY_BUTTON, COPY_DONE, COPY_FAILED, COPY_MANUAL_FIELD, NAMES_LABEL, TAKEOUT_LABEL } from '../copy';
import { memoMarkdown } from '../memo-markdown';
import type { Topic } from '../sections';

/** 持ち帰りの枠（`takeaway.put` の slot。サーバーは意味を解釈しない） */
const TAKEAWAY_SLOT = 'memo';

interface Props {
  readonly items: readonly MemoItem[];
  readonly topics: readonly Topic[];
  readonly takeaway: TakeawayPort;
}

export function TakeOut({ items, topics, takeaway }: Props) {
  const [names, setNames] = useState(false);
  const markdown = memoMarkdown(items, topics, { names });
  const { copy, state, manualOpen } = useManualCopy(markdown);
  const empty = items.length === 0;

  return (
    <section className="memo-takeout" aria-label={TAKEOUT_LABEL}>
      <div className="memo-takeout-actions">
        <label className="memo-names">
          <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
          {NAMES_LABEL}
        </label>
        <button
          type="button"
          className="ui-button ui-button--secondary"
          aria-disabled={empty}
          onClick={() => {
            if (!empty) void copy();
          }}
        >
          {COPY_BUTTON}
        </button>
        <p role="status" className="ui-note memo-copy-status">
          {state === 'done' ? COPY_DONE : state === 'failed' ? COPY_FAILED : ''}
        </p>
      </div>
      <TakeawayPutButton port={takeaway} slot={TAKEAWAY_SLOT} markdown={markdown} disabled={empty} />
      {manualOpen && <ManualCopyField label={COPY_MANUAL_FIELD} className="ui-input memo-takeout-manual" rows={8} value={markdown} />}
    </section>
  );
}
