/**
 * 変換の確定の Enter か（#956 で topic-web から寄せた）。Enter で送る欄は、確定の Enter で送らない。
 * Safari は確定の Enter で `isComposing` が偽になり、`keyCode` が 229 になる。React の `KeyboardEvent` をそのまま渡せる形で受ける。
 */
export function isComposingEnter(event: { readonly keyCode: number; readonly nativeEvent: { readonly isComposing: boolean } }): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}
