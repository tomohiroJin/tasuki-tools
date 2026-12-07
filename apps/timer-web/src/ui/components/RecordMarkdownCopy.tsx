import { useCopyText } from "@tasuki/invite-ui";
import type { CompletionRecord } from "@tasuki/timer-core";
import { TakeawayPutButton, type TakeawayPort } from "@tasuki/web-kit/room";
import { formatRecordMarkdown } from "../../records/record-markdown.js";
import "../../styles/record-markdown-copy.css";

const COPY_LABEL = "Markdown をコピー";

interface RecordMarkdownCopyProps {
  record: CompletionRecord;
  recordLabel?: string;
  /** 持ち帰りに入れる口（#741）。渡さなければ置かない（端末の記録の画面はルームに接続しないので渡さない） */
  takeaway?: TakeawayPort | undefined;
}

export function RecordMarkdownCopy({ record, recordLabel, takeaway }: RecordMarkdownCopyProps) {
  const markdown = formatRecordMarkdown(record);
  const { copy, state } = useCopyText(markdown, { keepFailure: true });
  const message = state === "done" ? "コピーしました" : state === "failed" ? "コピーできませんでした" : "";

  return (
    <div className="record-markdown-copy">
      <button
        type="button"
        className="ui-button ui-button--secondary"
        aria-label={recordLabel ? `${COPY_LABEL}（${recordLabel}）` : undefined}
        onClick={() => { void copy(); }}
      >
        {COPY_LABEL}
      </button>
      <p className="ui-note record-markdown-copy-status" aria-live="polite">{message}</p>
      {takeaway && <TakeawayPutButton port={takeaway} slot="session" markdown={markdown} />}
      {state === "failed" && (
        <textarea
          aria-label="手動コピー用の Markdown"
          className="ui-input record-markdown-copy-text"
          readOnly
          rows={5}
          value={markdown}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
