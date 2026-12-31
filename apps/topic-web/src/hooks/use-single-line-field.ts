/**
 * 改行を持たせない複数行の欄（#313 正本 D3）。長い文を折り返して全体を見せ、値は 1 行に保つ。
 * 改行を空白にして値を書き直すとブラウザがカーソルを末尾へ移すので、書き直した直後に位置を戻す。
 */
import { useLayoutEffect, useRef, type ChangeEvent } from 'react';
import { toSingleLine } from '../topic-view';

export function useSingleLineField(value: string, onValue: (next: string) => void) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const caret = caretRef.current;
    if (caret === null) return;
    caretRef.current = null;
    ref.current?.setSelectionRange(caret, caret);
  }, [value]);

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    const raw = event.target.value;
    const next = toSingleLine(raw);
    // 改行を含む文を途中に貼ったとき、カーソルを差し込んだ文の後ろに残す。欄の値の改行は常に \n の
    // 1 字（textarea は \r\n をそろえて持つ）で、空白 1 字に置き換えても位置は変わらない
    if (next !== raw) caretRef.current = event.target.selectionStart;
    onValue(next);
  };

  return { ref, value, onChange };
}
