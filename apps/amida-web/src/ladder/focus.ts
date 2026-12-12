/**
 * たどる局面で追う 1 本・結果で最初に選んでおく列（#764）。純粋関数だけを置く。
 *
 * 「自分で押した列」（選ぶ段で自分が札を押して取った列。くじ引きの割り振り（のこりをランダムに決める）で割り当たった列は含まない）があれば、
 * **最後に自分で押した列**。無ければ自分の最初の列。自分の列が無ければ `null`（追う道は無い）。
 * 押した列の記録は画面の中だけ（端末に残さない）。開き直した人は記録が無く、自分の最初の列になる。
 */

interface LineLike {
  readonly owner: string | null;
}

/** 追う 1 本の列。`pressed` は自分で押した列を、押した順に並べたもの（いまも自分の持ち物の列だけを数える） */
export function defaultFocusLine(lines: readonly LineLike[], selfId: string | null, pressed: readonly number[]): number | null {
  if (selfId === null) return null;
  for (let i = pressed.length - 1; i >= 0; i--) {
    const line = pressed[i]!;
    if (lines[line]?.owner === selfId) return line;
  }
  const first = lines.findIndex((line) => line.owner === selfId);
  return first >= 0 ? first : null;
}

/** 列を押して取った。重なる列は最後へ回す */
export function pressedAfterClaim(pressed: readonly number[], line: number): number[] {
  return [...pressed.filter((entry) => entry !== line), line];
}

/** 列を外した */
export function pressedAfterUnclaim(pressed: readonly number[], line: number): number[] {
  return pressed.filter((entry) => entry !== line);
}
