/**
 * 伏せた振りを公開する操作（#725・設計 §4.4）。「みんなに見せる」を押すと、その場で確かめる
 * （開閉とフォーカスは `@tasuki/web-kit/room` の `InlineConfirm`）。
 *
 * - 確かめを開いたら安全な側（やめる）へフォーカス。閉じたら元のボタンへ戻す
 * - 切断中・送信中（`canOperate` が偽）は押せない
 * - 狭い置き場（直前の札）は `short`: 見える字だけを縮め、読み上げの名前は変えない
 * - **出すかどうか（本人の・伏せた・未公開の・止まった行か）は呼ぶ側が決める**
 */
import { InlineConfirm } from '@tasuki/web-kit/room';
import { REVEAL_BUTTON, REVEAL_BUTTON_SHORT, REVEAL_CONFIRM_NO, REVEAL_CONFIRM_TEXT, REVEAL_CONFIRM_YES } from '../../copy-result';

export function RevealControl({ canOperate, onReveal, short = false }: { canOperate: boolean; onReveal: () => void; short?: boolean }) {
  return (
    <InlineConfirm
      openLabel={short ? REVEAL_BUTTON_SHORT : REVEAL_BUTTON}
      {...(short && { openName: REVEAL_BUTTON })}
      text={REVEAL_CONFIRM_TEXT}
      noLabel={REVEAL_CONFIRM_NO}
      yesLabel={REVEAL_CONFIRM_YES}
      disabled={!canOperate}
      afterYes="return"
      classNames={{
        open: 'ui-button ui-button--secondary ui-button--sm dice-reveal',
        group: 'dice-reveal-confirm',
        text: 'dice-hint',
        actions: 'dice-reveal-actions',
        yes: 'ui-button ui-button--sm',
      }}
      onConfirm={onReveal}
    />
  );
}
