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
   * `layout` は欄の役割が替わった（直す ⇔ 足す）。ボタンも Enter も受けない
   * `added` は足して欄が空になった。下端のボタン（`submit`）の 2 度目の押下だけを受けない（Enter も行の「直す」も受ける）
   */
  readonly kind: 'layout' | 'added';
  /** 替わった時に欄に出ていた字 */
  readonly draft: string;
}

export function swallows(
  last: Switched | null,
  press: { readonly at: number; readonly source: 'submit' | 'other' },
  draft: string,
): boolean {
  if (last === null || Math.abs(press.at - last.at) >= SETTLE_MS || last.draft !== draft) return false;
  return last.kind === 'layout' || press.source === 'submit';
}
