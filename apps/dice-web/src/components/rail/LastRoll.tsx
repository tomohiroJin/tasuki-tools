/**
 * 直前の札（#769 設計 §2.1）。盤のそばの真鍮の札に、いま見えているログの先頭（直前の止まった振り）の振った人・パターンの名前（#919）・式・合計を出す。
 * ログを閉じていても直前の結果が分かる。「直前」の印で、次に振る式（式の欄）と取り違えないようにする。
 *
 * - 結果の読み上げは盤の数字（`NumbersStage`）が持つので、ここは `aria-live` を持たない（二重にしない）
 * - 他人の伏せた未公開の振りは、名前と式だけで、合計の代わりに「？」（出目も合計も DOM に作らない。`isHiddenRoll`）
 * - 自分の伏せた未公開の振りは「伏せ中」の印と「みんなに見せる」（ログの行と同じ部品）。確かめは札の上に重ね、札の高さを変えない
 * - 見せた後や直前が替わった時は操作が消えるので、そこにあったフォーカスを札へ移す（body へ落とさない）
 * - 札の高さは、振る前（空）と振った後で変わらない（空のときも同じ形の札）
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { RollView } from '@tasuki/dice-core';
import { HIDDEN_VALUE, LAST_EMPTY, LAST_KICKER, LAST_LABEL, SECRET_MARK, SECRET_ROLL_TEXT, TOTAL_LABEL } from '../../copy-result';
import { isHiddenRoll, isOwnSecretUnrevealed, isRevealable } from '../../dice-view';
import { RevealControl } from '../result/RevealControl';

export interface LastRollProps {
  /** いま見えているログの先頭（新しい順の先頭）。まだ無ければ null */
  readonly roll: RollView | null;
  /** 自分の参加者 ID */
  readonly you: string;
  /** フレームを受け取ってからの時間（画面の時計） */
  readonly sinceReceivedMs: number;
  /** 公開を押せるか（参加中で、送信中でない） */
  readonly canReveal: boolean;
  readonly onReveal: (rollId: string) => void;
}

/**
 * 中の操作がフォーカスを持ったまま外されるのを知らせる。layout effect の後片付けは DOM から外れる前に走るので、
 * どこにフォーカスがあったかが読める（札そのものにある時は、外れないので数えない）
 */
function FocusWatch({ container, onLost, children }: { container: RefObject<HTMLElement | null>; onLost: () => void; children: ReactNode }) {
  const lost = useRef(onLost);
  lost.current = onLost;
  useLayoutEffect(
    () => () => {
      const active = document.activeElement;
      if (active !== container.current && container.current?.contains(active)) lost.current();
    },
    [container],
  );
  return children;
}

export function LastRoll({ roll, you, sinceReceivedMs, canReveal, onReveal }: LastRollProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  /** 中の操作にあったフォーカスの行き先が無くなる（見せた・直前が替わった） */
  const dropped = useRef(false);
  const revealable = roll !== null && isRevealable(roll, you, sinceReceivedMs);
  // 他人の伏せた振りの名前は投影で届かないが、届いても出さない
  const rollName = roll === null || isHiddenRoll(roll, you) ? undefined : roll.name;

  // 確かめの中のフォーカスの移り（部品の effect）が先に走るので、ここで body にあれば行き先が無かったと分かる
  useEffect(() => {
    if (!dropped.current || document.activeElement !== document.body) return;
    dropped.current = false;
    cardRef.current?.focus();
  });

  return (
    <div
      ref={cardRef}
      className="dice-last"
      role="group"
      aria-label={LAST_LABEL}
      tabIndex={-1}
      data-empty={roll === null ? 'true' : undefined}
      data-reveal={revealable ? 'true' : undefined}
    >
      <span className="dice-last-kicker">
        {LAST_KICKER}
        {roll !== null && isOwnSecretUnrevealed(roll, you) && <span className="dice-last-mark">{SECRET_MARK}</span>}
      </span>
      {roll === null ? (
        <>
          {/* 空のときも、振った後と同じ 2 行の形（札の高さが変わらない）。2 行目と合計の欄は空 */}
          <span className="dice-last-who">
            <strong>{LAST_EMPTY}</strong> <span className="dice-last-expr" />
          </span>
          <span className="dice-last-total" aria-hidden="true" />
        </>
      ) : (
        <>
          <span className="dice-last-who">
            <strong>{roll.by.name}</strong>{' '}
            {/* 名前が先・式が添え（ログと同じ順）。1 行で、入らない時は名前の側から省く */}
            <span className="dice-last-expr" data-named={rollName === undefined ? undefined : 'true'}>
              {rollName === undefined ? (
                roll.expr
              ) : (
                <>
                  <span className="dice-last-roll">{rollName}</span>{' '}
                  <span className="dice-last-formula">{roll.expr}</span>
                </>
              )}
            </span>
          </span>
          {isHiddenRoll(roll, you) ? (
            <span className="dice-last-total" role="img" aria-label={SECRET_ROLL_TEXT}>
              {HIDDEN_VALUE}
            </span>
          ) : (
            <span className="dice-last-total" role="img" aria-label={`${TOTAL_LABEL} ${roll.total}`}>
              {roll.total}
            </span>
          )}
          {revealable && (
            // 鍵は振りの id: 確かめを開いたまま直前が替わっても、別の振りを公開しない
            <FocusWatch
              key={roll.id}
              container={cardRef}
              onLost={() => {
                dropped.current = true;
              }}
            >
              <RevealControl
                short
                canOperate={canReveal}
                onReveal={() => {
                  dropped.current = true;
                  onReveal(roll.id);
                }}
              />
            </FocusWatch>
          )}
        </>
      )}
    </div>
  );
}
