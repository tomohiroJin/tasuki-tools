/**
 * ログのリセット（#909）。見出し「ログ」の行の右端に置き、押すとその場で確かめる（`@tasuki/web-kit/room` の `InlineConfirm`）。
 *
 * - 消えるのは全員分で、絞り（全員 / 自分）に依らない。消すのは止まった振りだけなので、止まった振りが無ければ押せない
 *   （出し入れでなく `disabled` にして、行の高さと位置を動かさない）
 * - 確かめは見出しの行の上に重ねる（`result.css`）。行の流れに置くと一覧が下へ跳ねる
 * - 「はい」の後は「リセット」が押せなくなり、フォーカスが body へ落ちる。選んでいる側の切り替えへ移す
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { InlineConfirm } from '@tasuki/web-kit/room';
import { LOG_CLEAR_BUTTON, LOG_CLEAR_CONFIRM_TEXT, LOG_CLEAR_NO, LOG_CLEAR_YES } from '../../copy-result';

export function LogClear({
  canOperate,
  settledIds,
  onClear,
}: {
  canOperate: boolean;
  /** 消える振り（止まった振り）の id */
  settledIds: readonly string[];
  onClear: (ids: readonly string[]) => void;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const [clicks, setClicks] = useState(0);
  const disabled = !canOperate || settledIds.length === 0;
  // 確かめを開いている間にほかの人が消す・接続が切れると、フォーカスのある「リセットする」が押せなくなり、ブラウザは body へ落とす。
  // 落ちる前（描き替えの直後）に「やめる」へ移す
  useLayoutEffect(() => {
    if (!disabled) return;
    const yes = slotRef.current?.querySelector('.dice-log-clear-actions .ui-button--danger');
    if (yes && document.activeElement === yes) (yes.previousElementSibling as HTMLElement | null)?.focus();
  }, [disabled]);

  // 確かめの中のフォーカスの移り（部品の effect）が先に走るので、ここで body にあれば行き先が無かったと分かる
  useEffect(() => {
    if (clicks === 0 || document.activeElement !== document.body) return;
    slotRef.current?.closest('.dice-log-head')?.querySelector<HTMLElement>('.dice-log-scope [aria-pressed="true"]')?.focus();
  }, [clicks]);

  return (
    <div ref={slotRef} className="dice-log-clear-slot" onClick={() => setClicks((n) => n + 1)}>
      <InlineConfirm
        openLabel={LOG_CLEAR_BUTTON}
        text={LOG_CLEAR_CONFIRM_TEXT}
        noLabel={LOG_CLEAR_NO}
        yesLabel={LOG_CLEAR_YES}
        disabled={disabled}
        afterYes="close"
        classNames={{
          open: 'ui-button ui-button--quiet dice-log-clear',
          group: 'dice-log-clear-confirm',
          text: 'dice-hint',
          actions: 'dice-log-clear-actions',
          yes: 'ui-button ui-button--danger ui-button--sm',
        }}
        onConfirm={() => onClear(settledIds)}
      />
    </div>
  );
}
