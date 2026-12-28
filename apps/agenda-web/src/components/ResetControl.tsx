/**
 * 「最初から」（#429 spec §4.3 判断 J6・§7.7）。部品層の危険の役割にし、確認を挟む。
 * 確認を開いたら安全な側（やめる）にフォーカスを置き、閉じたら「最初から」へ返す。
 */
import { InlineConfirm } from '@tasuki/web-kit/room';
import { RESET_BUTTON, RESET_CONFIRM_NO, RESET_CONFIRM_TEXT, RESET_CONFIRM_YES } from '../copy';

interface Props {
  canOperate: boolean;
  onReset: () => void;
}

export function ResetControl({ canOperate, onReset }: Props) {
  return (
    <InlineConfirm
      openLabel={RESET_BUTTON}
      text={RESET_CONFIRM_TEXT}
      noLabel={RESET_CONFIRM_NO}
      yesLabel={RESET_CONFIRM_YES}
      disabled={!canOperate}
      afterYes="close"
      classNames={{
        open: 'ui-button ui-button--danger ui-button--sm',
        group: 'reset-confirm',
        text: 'reset-confirm-text',
        actions: 'reset-confirm-actions',
        yes: 'ui-button ui-button--danger ui-button--sm',
      }}
      onConfirm={onReset}
    />
  );
}
