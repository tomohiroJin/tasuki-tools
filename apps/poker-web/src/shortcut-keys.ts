/**
 * 押したキーを近道の語に直す（#743）。**純粋関数**（聞き手を付けるのは `hooks/use-shortcut-keys.ts`）。
 *
 * 修飾キーつき・IME の変換中・押しっぱなし・ほかの処理が扱ったキー・入力欄・開いたダイアログは拾わない。
 * 字は `key` で見る（`code` は見ない）。英字は小文字にそろえる。`Esc` は割り当てない（全員のゲームを 1 キーで閉じないため）。
 */

/** `KeyboardEvent` のうち、判定に使う項目 */
export interface KeyInput {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly isComposing: boolean;
  /** Safari は変換の確定のキーで `isComposing` が偽になり、keyCode が 229 になる */
  readonly keyCode: number;
  readonly repeat: boolean;
  readonly defaultPrevented: boolean;
}

export interface KeyContext {
  /** input・select・textarea・contenteditable にフォーカスがある */
  readonly editable: boolean;
  /** 開いた `<dialog>` がある */
  readonly dialogOpen: boolean;
  /** フォーカスが Enter で既定の動きを持つ要素（ボタン・リンクなど） */
  readonly onActivator: boolean;
}

export type ShortcutKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'r' | 'v' | 'n' | 'k' | 'a' | 'enter';

const IME_KEY_CODE = 229;
const LETTERS: ReadonlySet<string> = new Set(['r', 'v', 'n', 'k', 'a']);

export function shortcutKeyOf(input: KeyInput, context: KeyContext): ShortcutKey | null {
  if (context.editable || context.dialogOpen) return null;
  if (input.ctrlKey || input.metaKey || input.altKey || input.repeat || input.defaultPrevented) return null;
  if (input.isComposing || input.keyCode === IME_KEY_CODE) return null;
  if (/^[0-9]$/.test(input.key)) return input.key as ShortcutKey;
  if (input.key === 'Enter') return context.onActivator ? null : 'enter';
  const lower = input.key.toLowerCase();
  return LETTERS.has(lower) ? (lower as ShortcutKey) : null;
}

/** フォーカスのある要素が、字を入れる・選ぶ要素か。 */
export function isEditableTarget(element: Element | null): boolean {
  if (element === null) return false;
  if (element.matches('input, select, textarea')) return true;
  return element.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/** Enter で既定の動きを持つ要素か（ボタン・リンク・summary・role="button"）。 */
export function activatesOnEnter(element: Element | null): boolean {
  if (element === null) return false;
  return element.closest('button, a[href], summary, [role="button"]') !== null;
}
