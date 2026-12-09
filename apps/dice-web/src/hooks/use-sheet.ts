/**
 * 下からのシート（`<dialog class="ui-drawer">`）の開閉とフォーカスの戻し（#769）。
 *
 * `@tasuki/web-kit/reader` の `useReaderDrawer` と同じ経路（閉じるボタンも Esc も `close` イベントを通り、フォーカスを開いたボタンへ戻す）に、
 * 中身を開いている間だけ描くための `open` の状態を足したもの（ログの行や枠の部品を、閉じている間は DOM に持たない）。
 * jsdom は `showModal` / `close` を持たないので、無いときは `open` 属性と `close` の処理だけを模す。
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface Sheet {
  readonly dialogRef: RefObject<HTMLDialogElement | null>;
  /** 開くボタンに付ける。閉じたらここへフォーカスを戻す */
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
  /** 開いているか（中身はこの間だけ描く） */
  readonly open: boolean;
  readonly show: () => void;
  /** 閉じるボタンの `onClick` */
  readonly hide: () => void;
  /** `<dialog>` の `onClose`（Esc も通る） */
  readonly onClose: () => void;
  /** ダイアログごと外されたとき（幅が変わって別の作りになった）に、開いた状態を閉じに戻す。フォーカスは動かさない */
  readonly reset: () => void;
}

export function useSheet(): Sheet {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  // 中身を描いた同じ描画の中で、ダイアログを開く（モーダル。後ろは操作できない）
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || dialog === null || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [open]);

  const onClose = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (typeof dialog.close === 'function') {
      dialog.close();
      return;
    }
    dialog.removeAttribute('open');
    onClose();
  }, [onClose]);

  const reset = useCallback(() => setOpen(false), []);

  return { dialogRef, triggerRef, open, show, hide, onClose, reset };
}
