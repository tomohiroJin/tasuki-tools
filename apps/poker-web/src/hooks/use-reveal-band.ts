/**
 * 開票の演出の帯（#639・#670。`pages/RoomPage.tsx` から出した）。出す・捨てる・決め直さないの判断の配線を持つ。
 * 状態は描画中に調整する（`useEffect` に移すと帯が 1 描画遅れる）。
 */
import { useState } from 'react';
import type { Card } from '@tasuki/poker-core';
import { EFFECT_SUB, type ResultsEffect } from '../effect-copy';
import { revealedLiveAfter, revealedVoteMap, resultsEffectOf, sameRevealRound, streakSubOf } from '../room-view';
import type { PokerSync } from './useSync';

export interface RevealBand {
  /** 帯の種類。帯を決めたが演出が無い開票は null */
  readonly effect: ResultsEffect | null;
  /** 添え書き（無ければ null） */
  readonly sub: string | null;
  /** カットインの通し番号 */
  readonly id: number;
}

/** いまの帯を返す。見届けた開票の帯が無ければ null */
export function useRevealBand(sync: Pick<PokerSync, 'snapshot' | 'status'>): RevealBand | null {
  // 開票の演出の帯（#639）。**この画面が実際に見た出来事だけ**で決める（状態の中身から回を推し量らない）。
  // - 出す: 接続が開いている間に、投票中の次の描画で公開を見た。種類はその瞬間の名簿と票で一度だけ決める
  // - 捨てる: 回が投票中へ戻った・接続が開いていない状態になった・投票中を挟まず別の回の公開済みが届いた（票が見届けた票に収まらない。
  //   同じ回で票が減る（退出）のは収まるので捨てない）
  // それ以外（同じ公開のままの名簿の変化・票の削除・状態の届き直し）では変えない。再接続の後は、投票中を見るまで出さない。
  const round = sync.snapshot?.round;
  // 再接続の直後は、切れる前の古い状態が残ったまま `status` だけが `open` になる（入り直した後の `room-state` で初めて置き換わる）。
  // 古い状態を見たことにしない: 開いた時点の状態の実体を控え、それと同じ間は見ていない（`undefined`）ものとして扱う。
  const open = sync.status === 'open';
  const [seenOpen, setSeenOpen] = useState(open);
  const [staleSnapshot, setStaleSnapshot] = useState<typeof sync.snapshot>(null);
  // この描画で決まる次の控えから計算する（`set` は予約されるだけなので、古い控えで計算した値を `setBandSeen` へ渡さない）
  const nextStale = open !== seenOpen ? (open ? sync.snapshot : null) : staleSnapshot;
  if (open !== seenOpen) {
    setSeenOpen(open);
    setStaleSnapshot(nextStale);
  }
  const bandStatus = open && sync.snapshot !== nextStale ? round?.status : undefined;
  const [bandSeen, setBandSeen] = useState(bandStatus);
  // 帯と一緒に持つ値は、開票の瞬間に一度だけ決める（#670）: 添え書き（連続の「N 回続けて」。開票の後の記録の変化で変えない）と、
  // カットインの通し番号 `id`（帯を決めるたびに進む。同じ帯の間は変わらないので、描画のたびに出し直さず、再投票の開票では毎回新しく出る）。
  const [band, setBand] = useState<(RevealBand & { votes: ReadonlyMap<string, Card> }) | null>(null);
  const [bandCount, setBandCount] = useState(0);
  if (bandStatus !== bandSeen) {
    setBandSeen(bandStatus);
    if (revealedLiveAfter(bandSeen, bandStatus) && sync.snapshot) {
      const decided = resultsEffectOf(sync.snapshot.round, sync.snapshot.participants);
      setBandCount(bandCount + 1);
      setBand({
        votes: revealedVoteMap(sync.snapshot.round) ?? new Map(),
        effect: decided,
        sub: decided === null ? null : (EFFECT_SUB[decided] ?? streakSubOf(decided, sync.snapshot.estimate)),
        id: bandCount + 1,
      });
    } else {
      setBand(null);
    }
  } else if (band !== null && !(round !== undefined && sameRevealRound(band.votes, round))) {
    setBand(null);
  }
  return band;
}
