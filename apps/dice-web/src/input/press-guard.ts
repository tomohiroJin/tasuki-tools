/**
 * 枠「式を組む・保存する」の、終わった直後の押下の守り（#917）。
 *
 * 二度押しの 2 回目は、1 回目で操作が済んだ同じ場所に当たる。そこが別の操作に入れ替わっていると意図しない操作になり
 * （「この式を保存」の場所に「この式で振る」が来る・消した札の場所へ次の札が上がる）、同じ操作なら 2 回効く。
 * ボタンごとに条件を持たず、「直前に済んだ操作」1 件と、これから受ける押下を、ここで突き合わせる。
 */
import type { RollSpec } from '@tasuki/dice-core';

/**
 * 済んだ直後に押下を受けない時間（ミリ秒）。OS のダブルクリックの間隔の既定に合わせた。
 * 指の二度押しで `click` の `detail` に何が入るかはブラウザで違いうるので、押した時刻の間隔で見分ける
 */
export const SETTLE_MS = 500;

/** 済んだ操作。`saved-while-editing` は直している間の「この式を保存」、`edit-started` は一覧の「直す」、`cleared` は「やり直す」 */
export type DoneKind = 'saved' | 'saved-while-editing' | 'updated' | 'deleted' | 'edit-started' | 'cleared';

/** 守る押下。`roll`・`save`・`update` は下端の操作（`update` は「この式で直す」）、`edit`・`delete` は一覧の「直す」「消す」 */
export type PressKind = 'roll' | 'save' | 'update' | 'edit' | 'delete';

export interface Content {
  readonly spec: RollSpec;
  readonly name: string;
}

export interface DonePress extends Content {
  readonly kind: DoneKind;
  /** その操作を押した時刻（`event.timeStamp`）。処理が動いた時刻だと、描画の遅い端末では 2 回目が守りを抜ける */
  readonly at: number;
}

const REFUSED: Readonly<Record<DoneKind, readonly PressKind[]>> = {
  // 下端の並びは替わらないので、同じ中身をもう 1 枚作る押下だけ（保存してすぐ振るのは受ける）
  saved: ['save'],
  // 下端の並びが「保存・直す」から「振る・保存」へ替わるので、下端の 2 つとも。下端を留めない大きさでは、
  // 一覧が 1 行伸びて本文が送られ、同じ場所へ一覧の「直す」「消す」が来る
  'saved-while-editing': ['roll', 'save', 'edit', 'delete'],
  updated: ['roll', 'save'],
  // 次の札が同じ場所へ上がる
  deleted: ['edit', 'delete'],
  // 下端の並びが「保存・直す」へ替わり、下端を留めない大きさでは本文も送られる。二度押しの 2 回目が、
  // 下端の操作にも、送られて同じ場所へ来た別の札の「直す」「消す」にも当たる
  'edit-started': ['roll', 'save', 'update', 'edit', 'delete'],
  // 「これから振るダイス」の行がまとめて消えて一覧が上がり、同じ場所へ「直す」「消す」が来る
  cleared: ['edit', 'delete'],
};

/**
 * 押下を受けるか。`done` は直前に済んだ操作（無い・枠を閉じた後は `null`）で、`content` はいまの式と名前。
 * `done` の後に式か名前を変えていれば、意図した操作なので受ける
 */
export function acceptsPress(done: DonePress | null, press: { readonly kind: PressKind; readonly at: number }, content: Content): boolean {
  if (done === null || done.spec !== content.spec || done.name !== content.name) return true;
  // 差の大きさで見る。作られた `click` は前の押下より大きく古い時刻を持ちうるので、向きで見ると、いつまでも受けなくなる
  if (Math.abs(press.at - done.at) >= SETTLE_MS) return true;
  return !REFUSED[done.kind].includes(press.kind);
}
