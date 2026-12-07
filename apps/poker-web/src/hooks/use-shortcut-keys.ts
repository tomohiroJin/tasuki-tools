/**
 * キーボードの近道（#743）。判定は `shortcut-keys.ts`（純粋）。ここは `document` に聞き手を付ける同期フック。
 *
 * 聞き手は 1 つだけ付け、最新の操作は ref から読む（描き直すたびに付け外ししない）。
 * 開いた `<dialog>`（下からのシート・人を外す確認）がある間は拾わない。招待の QR は `<dialog>` ではないので、開いたままでも近道は働く。`onKey` が真を返したら（操作した・拒んで読み上げた）既定の動きを止める。
 */
import { useEffect, useRef } from 'react';
import { activatesOnEnter, isEditableTarget, shortcutKeyOf, type ShortcutKey } from '../shortcut-keys';

export interface ShortcutKeyOptions {
  /** 近道が入か */
  readonly enabled: boolean;
  /** 近道が届いたとき。扱ったら（操作した・拒んで読み上げた）true を返す */
  readonly onKey: (key: ShortcutKey) => boolean;
}

export function useShortcutKeys(options: ShortcutKeyOptions): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const current = latest.current;
      if (!current.enabled) return;
      const target = event.target instanceof Element ? event.target : document.body;
      const key = shortcutKeyOf(event, {
        editable: isEditableTarget(target),
        dialogOpen: document.querySelector('dialog[open]') !== null,
        onActivator: activatesOnEnter(target),
      });
      if (key === null) return;
      if (current.onKey(key)) event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
