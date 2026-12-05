/**
 * 「長く続いたら通知する」（#476・FR-6・設計 §4 C6）。端末ごとの設定で、既定は切。
 * 押したときにだけ、ブラウザへ通知の許可を求める。未対応のブラウザには出さない（代わりの道は作らない）。
 *
 * 入・切は**色だけに頼らず**示す（#720）。前に許可した端末では許可の確認が出ないので、押した結果は画面にしか出ない。
 * - ボタンの中の印（切は枠だけ・入は塗る）と「入」「切」の字で目に見せる。読み上げには `aria-pressed` が伝えるので、
 *   印と字は `aria-hidden` にし、ボタンの名前は入・切で変えない（名前と状態が食い違って読まれない）
 * - 入の間だけ、通知が出る条件（何分・タブを見ていないとき）を 1 行添え、ボタンの説明（`aria-describedby`）にする
 */
import { useId } from 'react';
import { LONG_RUNNING_NOTICE_MS } from '@tasuki/track-core';
import { NOTIFY_BUTTON, NOTIFY_DENIED_TEXT, NOTIFY_STATE_OFF, NOTIFY_STATE_ON, NOTIFY_UNAVAILABLE_TEXT, notifyConditionText } from '../copy';
import type { NotifySetting } from '../hooks/use-notify-setting';

const MS_PER_MIN = 60_000;

export function NotifyToggle({ setting }: { setting: NotifySetting }) {
  const conditionId = useId();
  if (!setting.supported) return null;
  // 通知を作れない端末では、以後トグルを出さない（文だけ）
  if (setting.unavailable) {
    return (
      <div className="track-notify">
        <p className="track-hint" role="status">
          {NOTIFY_UNAVAILABLE_TEXT}
        </p>
      </div>
    );
  }
  return (
    <div className="track-notify">
      <button
        type="button"
        className="track-notify-toggle ui-button ui-button--quiet ui-button--sm"
        aria-pressed={setting.enabled}
        aria-describedby={setting.enabled ? conditionId : undefined}
        onClick={setting.toggle}
      >
        <span className="track-notify-mark" aria-hidden="true" />
        {NOTIFY_BUTTON}
        <span className="track-notify-state" aria-hidden="true">
          {setting.enabled ? NOTIFY_STATE_ON : NOTIFY_STATE_OFF}
        </span>
      </button>
      {setting.enabled && (
        <p className="track-hint" id={conditionId}>
          {notifyConditionText(LONG_RUNNING_NOTICE_MS / MS_PER_MIN)}
        </p>
      )}
      {setting.denied && (
        <p className="track-hint" role="status">
          {NOTIFY_DENIED_TEXT}
        </p>
      )}
    </div>
  );
}
