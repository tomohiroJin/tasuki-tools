/**
 * ログの見出しの行（#725）。見出し「ログ」と、その区画に効く操作（出力のボタン。Task 5）を 1 行に組む。
 * 行の中の並びは部品（`.ui-section-head`）が持つ。外側の区画の名前は見出し（`id`）が決める。
 */
import type { ReactNode } from 'react';
import { LOG_HEADING } from '../../copy-result';

export const LOG_HEADING_ID = 'dice-log-heading';

export function LogHeader({ children }: { children?: ReactNode }) {
  return (
    <div className="ui-section-head">
      <h2 id={LOG_HEADING_ID}>{LOG_HEADING}</h2>
      {children}
    </div>
  );
}
