/**
 * たどる演出の時計（#735・設計 §4.4）。開いた回の経過から、演出が終わったか（結果を出してよいか）を返す。
 *
 * - **基準は、その回の最初のフレームで 1 度だけ決める**（`receivedAt - elapsedMs` = 端末の時計で開いた時刻）。
 *   同じ回の後のフレーム（入れ替え・人の出入り）で基準を取り直さない。取り直すと、描いている線の経過（CSS の遅れ）とずれる
 * - 途中で入った人は、最初のフレームの `elapsedMs` の位置から描く（`initialElapsedMs`。CSS のアニメーションの負の遅れに渡す）
 * - 動きを減らす設定（`reducedMotion`）では、演出を省いて直ちに終わったことにする
 * - **入れ替えを受け付けるか（`settled`）は、動きを減らす設定でも `durationMs` で決める。** サーバーは経過が `durationMs` に
 *   達するまで `amida.swap` を拒む（`AMIDA_STILL_REVEALING`）ので、表を先に出しても入れ替えは同じ時刻まで押せないようにする
 * - 終わる時刻に 1 度だけタイマーで描き直す（それまで描き直さない）
 */
import { useEffect, useState } from 'react';
import type { RoundView } from '@tasuki/amida-core';

export interface RevealClock {
  /** 演出が終わった（結果の表と持ち出しを出してよい） */
  readonly done: boolean;
  /** 開いてから `durationMs` が過ぎた（サーバーが入れ替えを受ける）。動きを減らす設定でも時計で決める */
  readonly settled: boolean;
  /** その回を最初に受け取ったときの経過（ms）。線の描き始めの位置 */
  readonly initialElapsedMs: number;
}

interface Anchor {
  readonly seq: number;
  /** 端末の時計（`performance.now()`）で開いた時刻 */
  readonly startAt: number;
  readonly initialElapsedMs: number;
  readonly durationMs: number;
}

const NOT_REVEALED: RevealClock = { done: false, settled: false, initialElapsedMs: 0 };

export function useRevealClock(round: RoundView | null, receivedAt: number, reducedMotion: boolean): RevealClock {
  const result = round?.phase === 'revealed' ? round.result : undefined;
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  // 読んだ時刻は毎回新しい箱に入れる。同じ値でも描き直させ、待ち直しの効果を掛け直すため（刻みの粗い時計では、待ち直しても同じ値が返る）
  const [tick, setTick] = useState(() => ({ now: performance.now() }));
  const now = tick.now;

  // 前の描画と比べて状態を調整する React の型（回が変わったときだけ基準を取る）
  const fresh: Anchor | null =
    result !== undefined && round !== null && (anchor === null || anchor.seq !== round.seq)
      ? { seq: round.seq, startAt: receivedAt - result.elapsedMs, initialElapsedMs: result.elapsedMs, durationMs: result.durationMs }
      : null;
  if (fresh !== null) setAnchor(fresh);
  const current = fresh ?? anchor;

  const revealing = result !== undefined && current !== null;
  const settled = revealing && now - current.startAt >= current.durationMs;
  const done = revealing && (reducedMotion || settled);
  const endAt = current === null ? 0 : current.startAt + current.durationMs;

  // 終わる時刻に描き直す。残りは**いまの時計で測り直す**（`now` は前に描いた時刻のままのことがある。回が始まる前から開いていた画面など）。
  // 鳴ったのに終わりの手前だったら（setTimeout は端数の遅れを切り捨てる・時計の刻みが粗い）、`tick` が変わるので待ち直す。
  // 待ち直さないと表が出ないまま止まる。待ちは 1ms 以上。刻みの粗い時計では、終わりの手前で最長で刻み 1 つ分のあいだ
  // 1ms ごとに描き直すことがある（期限があり、settled の後はタイマーを掛けない。#735 の差分レビュー 2 回目で測った）
  useEffect(() => {
    if (!revealing || settled) return;
    const id = setTimeout(() => setTick({ now: performance.now() }), Math.max(1, Math.ceil(endAt - performance.now())));
    return () => clearTimeout(id);
  }, [revealing, settled, endAt, tick]);

  if (!revealing) return NOT_REVEALED;
  return { done, settled, initialElapsedMs: current.initialElapsedMs };
}
