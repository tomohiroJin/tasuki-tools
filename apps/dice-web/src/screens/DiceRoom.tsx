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
 * - 段組み（#769。DOM の順と見た目の順は同じ 盤 → 手元）: 広い幅（64rem 以上）は盤の右に脇（直前の札・パターンとログのタブ・式と「振る」）、
 *   積む幅は 盤 → 直前の札とログのボタン → パターンの選ぶ欄 → 下端に留めた式と「振る」（`index.css`・`DiceRail`）。ログは開いたときだけ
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
import { DiceRail } from '../components/DiceRail';
import { LogTakeaway } from '../components/result/LogTakeaway';
import type { ExportStampStore } from '../components/result/use-log-markdown';
import { CLOSE_BUTTON, PAGE_HEADING } from '../copy';
import { isSettled } from '../dice-view';
import { useDiceClock } from '../hooks/use-dice-clock';
import { useDiceSync } from '../hooks/use-dice-sync';
import { useNarrowStage } from '../hooks/use-narrow-stage';
import { exportRowsOf } from '../result/export-rows';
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
  // 「ダイスの見た目」の差し込み先（枠を開いている間だけ要素がある。要素は React の外へ描く先として、状態で持つ）
  const [qualitySlot, setQualitySlot] = useState<HTMLElement | null>(null);
  // 書き出しの文の見出しの時刻。広い幅（タブ）と積む幅（シート）でログが作り直されても、持ち帰りの帯と「Markdown でコピー」で同じ文にする（#766）
  const [exportStamp] = useState<ExportStampStore>(() => ({ current: null }));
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
  // 持ち帰りに入れる帯（#766）。ログと同じ見える行（止まった行・動きを減らす設定では全部）。脇のログの外に置く（`LogTakeaway`）
  const band =
    sync.takeaway !== undefined && view !== null ? (
      <LogTakeaway rows={exportRowsOf(view.rolls, (roll) => reducedMotion || isSettled(roll, since))} port={sync.takeaway} exportStamp={exportStamp} />
    ) : null;

  return (
    <>
      <ConnectionBanner kind={sync.notice} />
      <CutIn cue={cutInCue} />
      {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
      <main className="ui-page ui-page--wide">
        <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} compact />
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
            // DOM の順は 盤 → 手元（見た目の順・読み上げと Tab の順と同じ。#769 設計 §2.1）
            <div className="dice-workspace">
              <div className="dice-stage-area">
                <StageHost trays={trays} layout={plan.layout} qualityTarget={qualitySlot} />
              </div>
              <DiceRail
                canOperate={sync.joined}
                rolling={rolling}
                onRoll={sync.roll}
                rolls={view.rolls}
                you={view.you}
                sinceReceivedMs={since}
                reducedMotion={reducedMotion}
                canReveal={sync.joined && !sync.sending}
                onReveal={sync.reveal}
                exportStamp={exportStamp}
                onQualitySlot={setQualitySlot}
              />
            </div>
          )}
        </div>
      </main>
      {/* 持ち帰りの帯は、段組み（盤・手元。最初の画面の高さを使い切る）の後ろ・ページの下に置く。段組みの中（盤の下・手元の前）に入れると、盤が帯の高さ（約 100px）だけ縮み、
          「盤は残りの高さを使い切る」「最初の画面に盤と『振る』が収まる」（#769）を割った（実測）。帯は脇のスクロールと無関係なので、ログの形との輪も無い */}
      {band !== null && <div className="ui-page ui-page--wide dice-takeaway-after">{band}</div>}
    </>
  );
}
