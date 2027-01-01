/**
 * 画面が替わった直後の押下の守り（#956・#925 の型）。
 *
 * 二度押しの 2 回目は、1 回目で操作が済んだ同じ場所に当たる。そこが別の操作に入れ替わっていると、
 * 意図しないことが起きる（「保存」の場所に「足す」が来て、足す欄の書きかけが足される）。
 * 考えは `apps/dice-web/src/input/press-guard.ts` と同じで、替わった後に字を変えていれば、意図した押下として受ける。
 * 共有へは寄せていない（同じ知識は時間と差の比べ方だけで、`docs/adr/0007` の共有の目安に届かない）。
 */

/** 替わった直後に押下を受けない時間（ミリ秒）。OS のダブルクリックの間隔の既定に合わせた */
export const SETTLE_MS = 500;

export interface Switched {
  readonly at: number;
  /**
   * `layout` は欄の役割が替わった（直す ⇔ 足す・消された・戻された）
   * `added` は足して欄が空になった
   */
  readonly kind: 'layout' | 'added';
  /** 替わった時に欄に出ていた字 */
  readonly draft: string;
  /** 直し終えて、フォーカスを返した行 */
  readonly row?: string | undefined;
}

/**
 * どこを押したか。**守るのは、替わった後に同じ場所へ別の働きが来るものだけ**である（「やめる」と Esc は働きが変わらないので、ここに無い）。
 * - `submit` は下端のボタン（保存 ⇔ 足す ⇔ 新しく足す）、`enter` は内容の欄の Enter
 * - `remove` は、戻された時に現れる「このメモを消す」
 * - `child` は、足す欄へ戻った時に「このメモを消す」の場所に現れる「ぶら下げる」
 * - `row` は行の「直す」。フォーカスを返した行で、キーボードの 2 度目の Enter が開き直すのだけを止める
 */
export type Press =
  | { readonly at: number; readonly source: 'submit' | 'enter' | 'remove' | 'child' }
  | { readonly at: number; readonly source: 'row'; readonly row: string; readonly keyboard: boolean };

export function swallows(last: Switched | null, press: Press, draft: string): boolean {
  if (last === null || Math.abs(press.at - last.at) >= SETTLE_MS || last.draft !== draft) return false;
  if (press.source === 'row') return press.keyboard && press.row === last.row;
  return press.source === 'submit' || last.kind === 'layout';
}
