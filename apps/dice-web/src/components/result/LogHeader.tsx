/**
 * ログの見出しの行（#725・#763・#769・#910）。外側の区画の名前は見出し（`id`）が決める。
 * 1 行目は見出し「ログ」・全員 / 自分の切り替え・右端の「リセット」、2 行目は書き出し（コピー・CSV）で、知らせは下へ全幅で落ちる。
 * 行の中の並びは部品（`.ui-section-head`）が持ち、操作は見出しの隣に寄せる（`--beside`）。
 */
import type { ReactNode } from 'react';
import { LOG_HEADING } from '../../copy-result';

/** 区画の名前になる見出しの id */
export const LOG_HEADING_ID = 'dice-log-heading';

export function LogHeader({ children }: { children?: ReactNode }) {
  return (
    <div className="ui-section-head ui-section-head--beside dice-log-head">
      <h2 id={LOG_HEADING_ID}>{LOG_HEADING}</h2>
      {children}
    </div>
  );
}
