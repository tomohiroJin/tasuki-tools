/**
 * カットインを出す振りの見張り（#725・設計 §12.6）。純粋判断で、時計は読まない（経過は引数で受ける）。
 * 画面（`DiceRoom`）から切り離して試験する。React にも I/O にも依存しない。
 *
 * - `cutInFor`: 当たった振りの題・添え書き・色。**`secret` の振りには、本人にも・公開の後にも出さない**。
 *   他人の伏せた振りに値が誤って載っていても出さない（`secret` だけで落とす）
 * - `nextCutIn`: 接続中に「転がっている」と見た振りが止まったら、その id を 1 度だけ返す。
 *   再接続・途中参加・描き直しで、既に止まっていた振りには出さない
 *
 * 部品の型（`@tasuki/web-kit/room` の `CutInCue`）は読まない: この層（web/pure）は web-kit を読めない
 * （`docs/adr/0015` の追記の許可表）。形は `CutInCue` の部分集合で、画面がそのまま渡せる
 * （ずれれば画面の型検査が落ちる。`apps/checkin-web/src/cut-in-view.ts` と同じ）。
 */
import { cutInKindOf } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import { CUTIN_KICKER, CUTIN_TITLES } from '../copy-result';
import { isSettled } from '../dice-view';

export interface DiceCutIn {
  readonly title: string;
  readonly sub: string;
  readonly kicker: string;
  readonly tone: 'gold';
}

/** secret の振り（本人・公開後も）と、判定に当たらない振りは null。名前は文字列のまま渡す（画面は文字として描く） */
export function cutInFor(roll: RollView): DiceCutIn | null {
  if (roll.secret) return null;
  const kind = cutInKindOf(roll.dice);
  if (kind === null) return null;
  return { title: CUTIN_TITLES[kind], sub: roll.by.name, kicker: CUTIN_KICKER, tone: 'gold' };
}

export interface CutInWatch {
  /** 接続中に「転がっている」と見た振りの id */
  readonly rolling: ReadonlySet<string>;
  /** 既に合図を出した振りの id（いまのログに残るものだけ） */
  readonly fired: ReadonlySet<string>;
}

export const EMPTY_WATCH: CutInWatch = { rolling: new Set(), fired: new Set() };

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

/** 中身が同じか（描画の中で状態を調整するとき、変わらない描画で状態を置き換えて描き直しを増やさない） */
export function sameWatch(a: CutInWatch, b: CutInWatch): boolean {
  return sameSet(a.rolling, b.rolling) && sameSet(a.fired, b.fired);
}

/**
 * 接続中に「転がっている」と見た振りが止まったら、その id を返す。**返すのは `cutInFor` が null でない振りだけ**
 * （当たらない振りが止まっても null）。当たる振りが同じ描画で複数止まったら、止まる時刻
 * （`durationMs - elapsedMs`。同じフレームの中で比べる）が後の方。同じならログで新しい方。
 * 見ずに止まっていた振り・既に出した振りは返さない。
 *
 * `joined` が偽になったら `rolling` を空にする（再接続の間に止まった振りには出さない）。止まった振りは
 * 当たる・当たらないによらず `rolling` から外す。`rolling`・`fired` はいまのログに残る id だけを持つ。
 * 止まる時刻で選ぶのは、`durationMs` が個数で違うため（先に振った `10D6` が後から振った `2D6` より後に止まることがある）。
 */
export function nextCutIn(
  watch: CutInWatch,
  input: { joined: boolean; rolls: readonly RollView[]; sinceReceivedMs: number },
): { watch: CutInWatch; fire: string | null } {
  const { joined, rolls, sinceReceivedMs } = input;
  const inLog = new Set(rolls.map((roll) => roll.id));
  const fired = new Set([...watch.fired].filter((id) => inLog.has(id)));
  if (!joined) return { watch: { rolling: new Set(), fired }, fire: null };

  const rolling = new Set<string>();
  let fire: RollView | null = null;
  for (const roll of rolls) {
    if (!isSettled(roll, sinceReceivedMs)) {
      rolling.add(roll.id);
      continue;
    }
    // 見届けた（転がっているのを見ていた）振りだけが対象。見ずに止まっていた振りは出さない
    if (!watch.rolling.has(roll.id) || fired.has(roll.id) || cutInFor(roll) === null) continue;
    // 同じ時刻ならログで新しい方（後ろにある方）が勝つので、`>=` で置き換える
    if (fire === null || roll.durationMs - roll.elapsedMs >= fire.durationMs - fire.elapsedMs) fire = roll;
  }
  if (fire !== null) fired.add(fire.id);
  // 止まった振りは `rolling` に戻さない（同じ描画で止まった当たりの振りのうち、後に止まる方だけが合図になる）
  return { watch: { rolling, fired }, fire: fire?.id ?? null };
}
