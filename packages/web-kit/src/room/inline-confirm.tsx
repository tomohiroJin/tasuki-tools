/**
 * その場で確かめるボタン（#856 B3）。元のボタンを押すと、同じ場所が確かめ（文・やめる・はい）に替わる。
 * 文言・クラス・押せるかは呼ぶ側が決める。開閉とフォーカスは `useInlineConfirm`。
 */
import { useInlineConfirm } from './use-inline-confirm.js';

interface InlineConfirmProps {
  openLabel: string;
  /** 元のボタンの読み上げの名前（省略は字のまま）。字を縮めるときに渡し、見える字を名前に含める */
  openName?: string;
  text: string;
  noLabel: string;
  yesLabel: string;
  /** 真なら元のボタンと「はい」を押せなくする（「やめる」はいつでも押せる） */
  disabled?: boolean;
  /**
   * 「はい」の後の動き。`keep` は確かめを開いたまま（消すと部品ごと外れる画面）、
   * `close` は閉じるだけ、`return` は閉じて元のボタンへフォーカスを戻す
   */
  afterYes: 'keep' | 'close' | 'return';
  classNames: {
    /** 渡すと、元のボタンをこのクラスの `div` で包む */
    openRow?: string;
    open: string;
    group: string;
    text?: string;
    actions: string;
    yes: string;
  };
  onConfirm: () => void;
}

export function InlineConfirm({ openLabel, openName, text, noLabel, yesLabel, disabled, afterYes, classNames, onConfirm }: InlineConfirmProps) {
  const confirm = useInlineConfirm();

  if (!confirm.asking) {
    const opener = (
      <button ref={confirm.openRef} type="button" className={classNames.open} aria-label={openName} disabled={disabled} onClick={confirm.open}>
        {openLabel}
      </button>
    );
    return classNames.openRow === undefined ? opener : <div className={classNames.openRow}>{opener}</div>;
  }
  return (
    <div className={classNames.group} role="group" aria-labelledby={confirm.textId}>
      <p id={confirm.textId} className={classNames.text}>
        {text}
      </p>
      <div className={classNames.actions}>
        <button ref={confirm.noRef} type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={confirm.cancel}>
          {noLabel}
        </button>
        <button
          type="button"
          className={classNames.yes}
          disabled={disabled}
          onClick={() => {
            if (afterYes === 'close') confirm.close();
            else if (afterYes === 'return') confirm.cancel();
            onConfirm();
          }}
        >
          {yesLabel}
        </button>
      </div>
    </div>
  );
}
