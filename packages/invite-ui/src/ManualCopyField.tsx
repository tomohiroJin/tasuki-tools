export interface ManualCopyFieldProps {
  /** 欄の名前（`aria-label`） */
  label: string;
  /** 手で選んでコピーする全文 */
  value: string;
  rows: number;
  /** 欄のクラス（`ui-input` と道具ごとのクラス） */
  className: string;
}

/** 手で選んでコピーする、読むだけの欄。フォーカスで全文を選ぶ。出すかどうかと置き場所は呼ぶ側が決める。 */
export function ManualCopyField({ label, value, rows, className }: ManualCopyFieldProps) {
  return (
    <textarea
      aria-label={label}
      className={className}
      readOnly
      rows={rows}
      value={value}
      onFocus={(event) => {
        // iOS Safari は readOnly の欄で select() だけでは全文が選ばれないことがあるので、範囲も指す
        event.currentTarget.select();
        event.currentTarget.setSelectionRange(0, event.currentTarget.value.length);
      }}
    />
  );
}
