/**
 * 「伏せて振る」を外す時期。**このタブが送った伏せた振りが受け付けられたと分かった時だけ**外す（押した時ではない）。
 * 拒まれた・切れた・見分けられないときは付けたままにする（次に、伏せるつもりの出目を見せてしまわないため）。
 *
 * 返事に送った操作の印は無いので、送る前に無かった自分の伏せた振りで、中身（面・修正値・強さ）が送ったものと同じ行を受け付けとみなす。
 * - 返事の前に送信中が下りた（拒まれた・ほかの人の振りで届いた）・切れた: 見張りを捨てる
 * - 同じ人の別のタブが同じ中身を先に振ると取り違えるが、そのとき自分の分は「転がっている」で拒まれるので、その失敗で付け直す
 */
import { useState } from 'react';
import { DEFAULT_ROLL_POWER, diceErrorMessageFor, type RollPower, type RollSpec, type RollView } from '@tasuki/dice-core';
import { useRollDraft, type RollDraft, type RollDraftOptions } from './use-roll-draft';

export interface SecretReleaseOptions extends RollDraftOptions {
  /** 古い順（サーバーの並び） */
  readonly rolls: readonly RollView[];
  readonly you: string;
  /** 振ってから返事がまだ届いていない */
  readonly sending: boolean;
  /** サーバーの失敗の文 */
  readonly error: string | null;
}

interface Sent {
  readonly known: ReadonlySet<string>;
  readonly spec: RollSpec;
  readonly power: RollPower;
}

function isAcceptance(roll: RollView, sent: Sent, you: string): boolean {
  const sides = sent.spec.terms.flatMap((term) => Array.from({ length: term.count }, () => term.sides));
  return (
    roll.by.id === you &&
    roll.secret &&
    !sent.known.has(roll.id) &&
    roll.modifier === sent.spec.modifier &&
    (roll.power ?? DEFAULT_ROLL_POWER) === sent.power &&
    roll.dice.length === sides.length &&
    roll.dice.every((die, i) => die.sides === sides[i])
  );
}

/** `useRollDraft` に、伏せた振りが受け付けられたら「伏せて振る」を外す動きを足す */
export function useRollDraftWithSecretRelease({ rolls, you, sending, error, onRoll, ...options }: SecretReleaseOptions): RollDraft {
  const [sent, setSent] = useState<Sent | null>(null);
  /** 直近の伏せた振りを受け付けとみなした */
  const [released, setReleased] = useState(false);
  const draft = useRollDraft({
    ...options,
    onRoll: (...args) => {
      const [spec, secret, power] = args;
      setSent(secret ? { known: new Set(rolls.map((roll) => roll.id)), spec, power: power ?? DEFAULT_ROLL_POWER } : null);
      setReleased(false);
      onRoll(...args);
    },
  });

  // 描画の中で状態を調整する（React の型）
  if (sent !== null) {
    if (options.canOperate && rolls.some((roll) => isAcceptance(roll, sent, you))) {
      setSent(null);
      setReleased(true);
      draft.setSecret(false);
    } else if (!options.canOperate || !sending) {
      setSent(null);
    }
  } else if (released && error === diceErrorMessageFor('DICE_STILL_ROLLING')) {
    setReleased(false);
    draft.setSecret(true);
  }

  return draft;
}
