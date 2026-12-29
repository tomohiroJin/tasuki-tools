/**
 * ログの Markdown の文（#725・#766）。「Markdown でコピー」（`LogExport`）と「全員のログを持ち帰りに入れる」（`LogTakeaway`）が、
 * **同じ行・同じ見出しの時刻から同じ文**を作るための 1 か所。2 つは画面の離れた場所にあり、文が食い違うと、入れた文とコピーした文が別のものになる。
 */
import { useState } from "react";
import { localTzOffsetMin } from "../../platform/timezone";
import type { ExportRow } from "../../result/export-rows";
import { logMarkdown } from "../../result/log-markdown";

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

/** 出す行から文を作る。見出しの時刻は、出す行が変わったときだけ取り直す（描き直しでは取り直さない）。置き場が無ければ、このログだけの置き場を持つ */
export function useLogMarkdown(
  rows: readonly ExportRow[],
  exportStamp?: ExportStampStore | undefined,
): string {
  const signature = signatureOf(rows);
  const [ownStore] = useState<ExportStampStore>(() => ({ current: null }));
  const store = exportStamp ?? ownStore;
  if (store.current === null || store.current.signature !== signature) store.current = { signature, wallMs: Date.now(), tzOffsetMin: localTzOffsetMin() };
  return logMarkdown(rows, store.current);
}
