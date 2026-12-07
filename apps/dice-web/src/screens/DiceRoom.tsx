/**
 * ダイスのルームの画面（#725）。
 *
 * 参加中・ルームなし・玄関への送り返し・共通の見出し・失敗の一言に、振る欄・数字だけの盤・ログを組む。
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。端末に同一性が無い・合言葉を求められたら
 * 玄関のそのルームへ送り返す（コードは落とさない）。
 *
 * - 切断中（`sync.joined` が偽）は「振る」を押させない。接続の告知を帯で出す
 * - 経過は、フレームを受け取った時刻から画面の時計（`useDiceClock`）で進める
 * - 盤は `StageHost`（舞台の差し込み口）に札と区画の割り方だけを渡す。3D の部品は後の PR が `StageHost` の中で差し替える
 * - 段組み（見た目の順。DOM の順は 入力 → 盤 → ログ のまま）: 積む幅（64rem 未満）は 盤 → 入力 → ログ の 1 列。広い幅（64rem 以上）は盤を左・入力を右の列・ログを下（`index.css`）
 */
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import {
  ConnectionBanner,
  CutIn,
  LoadingView,
  RoomCallNotice,
  RoomGoneView,
  RoomJoiningView,
  useHubRedirect,
  usePrefersReducedMotion,
} from '@tasuki/web-kit/room';
import { useState } from 'react';
import type { DiceView } from '@tasuki/dice-core';
import { RollForm } from '../components/RollForm';
import { RollLog } from '../components/RollLog';
import { CLOSE_BUTTON, PAGE_HEADING } from '../copy';
import { isSettled } from '../dice-view';
import { useDiceClock } from '../hooks/use-dice-clock';
import { useDiceSync } from '../hooks/use-dice-sync';
import { useNarrowStage } from '../hooks/use-narrow-stage';
import { useRollCutIn } from '../hooks/use-roll-cut-in';
import { EMPTY_PLAN, planTrays, samePlan, traysFromPlan } from '../result/tray-plan';
import type { TrayPlan } from '../result/tray-plan';
import { hubPathFor, redirectTo } from '../router';
import { StageHost } from '../stage/StageHost';

/**
 * 画面の時計と、盤の区画の割り当て。割り当ては前の描画の割り当てを引き継いで進める（前の描画と比べて状態を調整する React の型）。
 * 割り当ては純粋なので、同じ入力なら状態は変わらず、描き直しは増えない。時計は、転がっている振りと
 * 閉じる時刻を待つ盤（前の割り当てが覚えている）があるあいだだけ進む。
 */
function useRoomClock(view: DiceView | null, receivedAt: number, narrow: boolean): { since: number; plan: TrayPlan } {
  const [previous, setPrevious] = useState<TrayPlan>(EMPTY_PLAN);
  const since = useDiceClock(view, receivedAt, previous);
  const plan = planTrays({ rolls: view?.rolls ?? [], sinceReceivedMs: since, nowMs: receivedAt + since, previous, narrow });
  if (!samePlan(plan, previous)) setPrevious(plan);
  return { since, plan };
}

export function DiceRoom({ roomCode }: { roomCode: string }) {
  const sync = useDiceSync(roomCode);
  const reducedMotion = usePrefersReducedMotion();
  const narrow = useNarrowStage();
  const view = sync.dice;
  const { since, plan } = useRoomClock(view, sync.receivedAt, narrow);
  const cutInCue = useRollCutIn(sync.joined, view?.rolls ?? [], since);
  // 玄関へ送る。**判定は同期フック、適用はここ 1 箇所**。
  useHubRedirect({ departed: sync.departed, needsHub: sync.needsHub, roomCode, returnTo: 'dice', hubPathFor, redirectTo });

  // 消えたルームの選択画面へは送らない（そこで名乗っても必ず失敗する）
  if (sync.gone) return <RoomGoneView />;
  if (sync.needsHub || sync.departed !== null) return <LoadingView />;

  if (!sync.joined && view === null) {
    return (
      <RoomJoiningView
        backHref={hubPathFor(roomCode)}
        backLabel={ROOM_HEADER_TEXT.back}
        retryNotice={sync.retryNotice}
        error={sync.error}
        notice={sync.notice}
        bannerPlacement="after-header"
      />
    );
  }

  // 「振る」を止めるのは実際の時計（動きを減らす設定でもサーバーは転がっている間を拒む）と、押してから返事が届くまでの間（二重押し）
  const rolling = (view?.rolls.some((roll) => roll.by.id === view.you && !isSettled(roll, since)) ?? false) || sync.sending;
  // 動きを減らす設定では受け取った直後から結果を出す（盤の経過を終わりまで進める。区画の決め方は実際の時計のまま）
  const trays = view === null ? [] : traysFromPlan(plan, view, since, reducedMotion);

  return (
    <>
      <ConnectionBanner kind={sync.notice} />
      <CutIn cue={cutInCue} />
      {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
      <main className="ui-page ui-page--wide">
        <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
        <div className="dice-room">
          {sync.error && (
            <p className="dice-error ui-note ui-note--error" role="alert">
              {sync.error}
              <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={sync.clearError}>
                {CLOSE_BUTTON}
              </button>
            </p>
          )}
          {view !== null && (
            // DOM の順は 入力 → 盤 → ログ（読み上げと Tab の順）。64rem 以上は `index.css` が格子の置き場だけで、
            // 盤を左・入力を右の列・ログを下に並べる（#725 設計 §12.2 の改定）
            <div className="dice-workspace">
              <RollForm canOperate={sync.joined} rolling={rolling} onRoll={sync.roll} />
              <div className="dice-stage-area">
                <StageHost trays={trays} layout={plan.layout} />
              </div>
              <RollLog
                rolls={view.rolls}
                you={view.you}
                sinceReceivedMs={since}
                reducedMotion={reducedMotion}
                canOperate={sync.joined && !sync.sending}
                onReveal={sync.reveal}
                takeaway={sync.takeaway}
              />
            </div>
          )}
        </div>
      </main>
    </>
  );
}
