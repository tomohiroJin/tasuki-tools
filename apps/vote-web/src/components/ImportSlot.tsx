/**
 * 「お題の一覧を候補にする」の置き場（#423）。
 *
 * - **置き場は件数に関わらず同じ大きさで取る**（見えない写しを重ねる）。ほかの人が一覧を足して入口が現れても、
 *   下の切り替え・ひな形の札・「始める」・脇が動かない。押すと全員の投票が始まる札なので、フォーカスの有無に依らない
 * - 一覧が 2 件に足りなくなって入口や確かめが消えるときは、そうと言う。中にいた人は、始め方の切り替え（選ばれている方）へ移す
 */
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { MAX_DOT_OPTIONS } from '@tasuki/vote-core';
import { InlineConfirm } from '@tasuki/web-kit/room';
import { IMPORT_CONFIRM_NO, IMPORT_CONFIRM_TEXT, IMPORT_CONFIRM_YES, IMPORT_GONE, importButton } from '../copy';

interface Props {
  /** 入口を出す件数があるか */
  offered: boolean;
  count: number;
  /** 置き換えると消える字があるか（確かめを挟む） */
  confirm: boolean;
  onImport: () => void;
  /** 始め方の切り替え（中にいた人の移り先） */
  modes: RefObject<HTMLFieldSetElement | null>;
}

export function ImportSlot({ offered, count, confirm, onImport, modes }: Props) {
  const slotRef = useRef<HTMLDivElement>(null);
  const seen = useRef(offered);
  const [gone, setGone] = useState(false);
  // 描き替える直前（入口がまだある）に、中にいたか・確かめが開いていたかを読む
  const slot = seen.current && !offered ? slotRef.current : null;
  const focused = slot?.contains(document.activeElement) === true;
  const confirming = slot?.querySelector('.vote-import-confirm') != null;
  useLayoutEffect(() => {
    if (seen.current === offered) return;
    seen.current = offered;
    setGone(!offered && (focused || confirming));
    if (focused) modes.current?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
  }, [offered, focused, confirming, modes]);

  return (
    <div ref={slotRef} className="vote-import">
      <span className="ui-button ui-button--secondary vote-import-sizer" aria-hidden="true">
        {importButton(MAX_DOT_OPTIONS)}
      </span>
      {offered &&
        (confirm ? (
          <InlineConfirm
            openLabel={importButton(count)}
            text={IMPORT_CONFIRM_TEXT}
            noLabel={IMPORT_CONFIRM_NO}
            yesLabel={IMPORT_CONFIRM_YES}
            afterYes="close"
            classNames={{
              open: 'ui-button ui-button--secondary',
              group: 'vote-import-confirm',
              text: 'vote-hint',
              actions: 'ui-actions',
              yes: 'ui-button ui-button--sm',
            }}
            onConfirm={onImport}
          />
        ) : (
          <button type="button" className="ui-button ui-button--secondary" onClick={onImport}>
            {importButton(count)}
          </button>
        ))}
      <p aria-live="polite" className="vote-hint vote-import-gone">
        {gone && !offered ? IMPORT_GONE : ''}
      </p>
    </div>
  );
}
