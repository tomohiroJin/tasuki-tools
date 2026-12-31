/**
 * 結果ごとの「この端末で最初に出した時刻」と「端末の記録に残したか」を、画面の側で持つ。
 *
 * コピーの部品は結果が出るたびに作り直すので、部品の中に持つと、決め方を行き来して同じ結果がもう一度出たときに
 * 日時が取り直され、記録も増える（#940）。ルームの画面がある間だけ覚える。
 */
import { useState } from 'react';
import { localTzOffsetMin } from '../platform/timezone';
import { defaultNewId } from '../storage/list-store';

export interface ResultStamp {
  readonly wallMs: number;
  readonly tzOffsetMin: number;
  /** 端末の記録の識別子 */
  readonly recordId: string;
  isRecorded(): boolean;
  markRecorded(): void;
}

export function newResultStamp(): ResultStamp {
  let recorded = false;
  return {
    wallMs: Date.now(),
    tzOffsetMin: localTzOffsetMin(),
    recordId: defaultNewId(),
    isRecorded: () => recorded,
    markRecorded: () => {
      recorded = true;
    },
  };
}

/** 結果の鍵ごとに 1 つの {@link ResultStamp} を返す。初めての鍵なら、いまの時刻で作る */
export function useResultStamps(): (key: string) => ResultStamp {
  const [stamps] = useState(() => new Map<string, ResultStamp>());
  const [stampOf] = useState(() => (key: string): ResultStamp => {
    let stamp = stamps.get(key);
    if (stamp === undefined) {
      stamp = newResultStamp();
      stamps.set(key, stamp);
    }
    return stamp;
  });
  return stampOf;
}
