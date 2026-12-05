/**
 * テキストをファイルとして保存する（端末 I/O。#725）。`apps/track-web/src/platform/download.ts` の写し（`docs/adr/0007` 決定 2）。
 * Blob のリンクを 1 度だけ押し、少し待ってから解放する。CSV の中身と名前は `result/log-csv.ts` が作る（ここは渡されたものを保存するだけ）。
 * 端末には残さない（`localStorage` を使わない。その場でファイルに落とすだけ）。
 */
export const REVOKE_DELAY_MS = 1000;

export function downloadTextFile(fileName: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // ダウンロードが URL を読み終える前に手放すと、ブラウザによっては空のファイルになる。少し待ってから手放す
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
