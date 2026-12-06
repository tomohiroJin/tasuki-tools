/**
 * 描くループの判断（#725 3D の Task 6）。純粋判断。
 *
 * 転がっている盤があるあいだだけ毎フレーム描く。全部が止まり、区画の大きさも変わらなければ描くのを止める
 * （止まった後は止まった姿のまま（U6）で、端末の負荷も下げる）。
 */

/** 次のフレームを予約するか。転がっている盤がある・選ぶ途中の盤がある・区画の大きさが変わった直後のどれか */
export function needsFrame(input: { readonly anyRolling: boolean; readonly anyChoosing: boolean; readonly resized: boolean }): boolean {
  return input.anyRolling || input.anyChoosing || input.resized;
}

/** 選ぶ計算を進めてよいか。裏のタブの間は進めない（戻ったときに、その時の経過から決める） */
export function mayCompute(visibility: DocumentVisibilityState): boolean {
  return visibility === 'visible';
}
