import type { MouseEvent } from 'react';
import { takeawayPathFor } from '@tasuki/web-kit/room';

/** 受け皿の文言。書体の常用の層に収める（`tests/takeaway-copy-fits-font-base.test.ts`）。 */
export const TAKEAWAY_TRAY_TEXT = {
  name: '持ち帰り',
  summary: 'このルームの結果をまとめてコピー・保存',
  unit: '件',
  open: '開く',
  held: (n: number): string => `${n} 件入っています。`,
} as const;

export interface TakeawayTrayProps {
  readonly code: string;
  /** 箱に入っている節の数。 */
  readonly count: number;
  /** 持ち帰りのページを開く（履歴へ積んで画面を替える。接続は切らない）。 */
  onOpen(): void;
}

/**
 * 持ち帰りの入口（#766）。玄関の「記録する」の区画の末尾に置く、卓に彫った受け皿（沈んだ地・破線の真鍮の縁・件数の札）。
 * 札（道具）とは別のものに見せる。中身（節の一覧・コピー・保存）は別のページ（`TakeawayPage`）が持つ。
 *
 * ふつうのリンク（`href` は持ち帰りのページの経路）で、修飾キー・中ボタンは新しいタブへ任せる。
 * 件数と「開く」の見える字は読み上げから隠し、読み上げは「持ち帰り このルームの結果をまとめてコピー・保存 N 件入っています。」で 1 つにまとめる。
 */
export function TakeawayTray({ code, count, onOpen }: TakeawayTrayProps) {
  const open = (e: MouseEvent<HTMLAnchorElement>): void => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen();
  };
  return (
    <a className="tray" href={takeawayPathFor(code)} onClick={open}>
      <svg viewBox="0 0 48 48" className="tray-mark" aria-hidden="true" focusable="false">
        <rect x="10" y="12" width="26" height="30" rx="2" fill="none" strokeWidth="2.4" />
        <rect x="14" y="8" width="26" height="30" rx="2" fill="none" strokeWidth="2.4" />
        <path d="M19 17h16M19 23h16M19 29h10" fill="none" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M27 3v9" fill="none" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
      <span className="tray-text">
        <span className="tray-name">{TAKEAWAY_TRAY_TEXT.name}</span>
        <span className="tray-summary">{TAKEAWAY_TRAY_TEXT.summary}</span>
      </span>
      <span className="tray-count" aria-hidden="true">
        <b>{count}</b>
        <small>{TAKEAWAY_TRAY_TEXT.unit}</small>
      </span>
      <span className="ui-visually-hidden">{TAKEAWAY_TRAY_TEXT.held(count)}</span>
      <span className="tray-open" aria-hidden="true">{TAKEAWAY_TRAY_TEXT.open}</span>
    </a>
  );
}
