/**
 * あみだくじのルームの画面（#735・#764）。
 *
 * 参加中・ルームなし・玄関への送り返し・共通の見出し・失敗の一言に、段ごとの画面（用意・選ぶ・開いた）を組む（dice と同じ骨組み）。
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。端末に同一性が無い・合言葉を求められたら
 * 玄関のそのルームへ送り返す（コードは落とさない）。
 *
 * - 切断中（`sync.joined` が偽）と送信中は押させない。接続の告知を帯で出す
 * - 段は回の有無と `phase` で決まる（回が無い = 用意・`picking` = 選ぶ・`revealed` = 開いた）
 */
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import {
  ConnectionBanner,
  LoadingView,
  RoomCallNotice,
  RoomGoneView,
  RoomJoiningView,
  useHubRedirect,
  usePrefersReducedMotion,
} from '@tasuki/web-kit/room';
import { PickingPanel } from '../components/PickingPanel';
import { RevealedPanel } from '../components/RevealedPanel';
import { SetupPanel } from '../components/SetupPanel';
import { CLOSE_BUTTON, PAGE_HEADING, WAITING_TEXT } from '../copy';
import { useAmidaSync } from '../hooks/use-amida-sync';
import { useRevealClock } from '../hooks/use-reveal-clock';
import { hubPathFor, redirectTo } from '../router';

export function AmidaRoom({ roomCode }: { roomCode: string }) {
  const sync = useAmidaSync(roomCode);
  const reducedMotion = usePrefersReducedMotion();
  const round = sync.amida?.round ?? null;
  const clock = useRevealClock(round, sync.receivedAt, reducedMotion);
  // 玄関へ送る。**判定は同期フック、適用はここ 1 箇所**。
  useHubRedirect({ departed: sync.departed, needsHub: sync.needsHub, roomCode, returnTo: 'amida', hubPathFor, redirectTo });

  // 消えたルームの選択画面へは送らない（そこで名乗っても必ず失敗する）
  if (sync.gone) return <RoomGoneView />;
  if (sync.needsHub || sync.departed !== null) return <LoadingView />;

  if (!sync.joined && sync.amida === null) {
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

  const canOperate = sync.joined && !sync.sending;

  return (
    <>
      <ConnectionBanner kind={sync.notice} />
      {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
      <main className="ui-page ui-page--wide">
        <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
        <div className="amida-room">
          {sync.error && (
            <p className="amida-error ui-note ui-note--error" role="alert">
              {sync.error}
              <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={sync.clearError}>
                {CLOSE_BUTTON}
              </button>
            </p>
          )}
          {sync.amida === null ? (
            <p className="ui-note" role="status">
              {WAITING_TEXT}
            </p>
          ) : round === null ? (
            <SetupPanel present={sync.amida.present} selfId={sync.selfId} canOperate={canOperate} onStart={sync.start} />
          ) : round.phase === 'picking' ? (
            <PickingPanel
              round={round}
              selfId={sync.selfId}
              canOperate={canOperate}
              onClaim={sync.claim}
              onUnclaim={sync.unclaim}
              onFill={sync.fill}
              onReset={sync.reset}
            />
          ) : (
            <RevealedPanel
              key={round.seq}
              round={round}
              selfId={sync.selfId}
              clock={clock}
              reducedMotion={reducedMotion}
              canOperate={canOperate}
              takeaway={sync.takeaway}
              onSwap={sync.swap}
              onReset={sync.reset}
            />
          )}
        </div>
      </main>
    </>
  );
}
