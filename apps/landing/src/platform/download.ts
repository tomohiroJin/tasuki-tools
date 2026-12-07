/**
 * テキストをファイルとして保存する（端末 I/O。#741）。`apps/dice-web/src/platform/download.ts` の写し（20 行未満なので共有へ寄せない。
 * `docs/adr/0015` の追記（#723）決定 3）。Blob のリンクを 1 度だけ押し、少し待ってから解放する。
 * 中身と名前は `hub/takeaway-markdown.ts` が作る（ここは渡されたものを保存するだけ）。端末には残さない。
 */
export const REVOKE_DELAY_MS = 1000;

export function downloadTextFile(fileName: string, text: string, mime = 'text/markdown;charset=utf-8'): void {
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
