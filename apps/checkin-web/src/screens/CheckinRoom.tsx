/**
 * Check-in Cards のルームの画面（#406）。
 *
 * 参加中・ルームなし・玄関への送り返し・共通の見出し・失敗の一言（3.1）に、やり方の選択・お題の板・席・
 * 手札・下の操作の帯（3.3）、開いた後の画面（RevealBoard・3.5）を組む。
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。端末に同一性が無い・合言葉を求められたら
 * 玄関のそのルームへ送り返す（コードは落とさない）。
 *
 * - 切断中（`sync.joined` が偽）は卓の操作を押させない（`canOperate`。agenda と同じ）。接続の告知を帯で出す
 * - 開いたことは常に置いた `aria-live` の領域で読み上げる（文だけを差し替える。agenda と同じ）
 * - 画面が替わったら、フォーカスを問いの見出し（選択画面なら選択の見出し）へ移す（`useLandingFocus`）
 * - 札が開いたら全画面のカットインを出す（#670）。**開くのを接続中に見届けた描画**でだけ（`cut-in-view.ts`）
 */
import { useEffect, useRef, useState } from 'react';
import { METHODS, type CheckinView } from '@tasuki/checkin-core';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { ConnectionBanner, CutIn, LoadingView, RoomGoneView, RoomJoiningView, useHubRedirect, RoomCallNotice, type CutInCue } from '@tasuki/web-kit/room';
import { Hand, SpectatorToggle } from '../components/Hand';
import { MethodPicker } from '../components/MethodPicker';
import { PromptPanel } from '../components/PromptPanel';
import { RevealBoard } from '../components/RevealBoard';
import { RevealCopy } from '../components/RevealCopy';
import { RoundDock } from '../components/RoundDock';
import { SeatRow } from '../components/SeatRow';
import { CLOSE_BUTTON, PAGE_HEADING } from '../copy';
import { cutInDelayMs, cutInOf, revealedLiveAfter, seenRoundOf, type SeenRound } from '../cut-in-view';
import { useCheckinSync } from '../hooks/use-checkin-sync';
import { useRecordReveal, useSeenOpenSeq } from '../hooks/use-record-reveal';
import { useRevealExport } from '../hooks/use-reveal-export';
import { orderedPiles, summaryLine } from '../reveal-view';
import { hubPathFor, redirectTo } from '../router';

/**
 * 画面が替わったとき（`key` が変わったとき）にフォーカスを着地点へ移す。
 * 移すのは**自分の操作で替わったとき**（`markOwnAction` の後）と、**フォーカスが落ちたとき**
 * （押していた札やボタンが消えて body に落ちた。他の人の操作で開いた等）だけ。他の所にあるフォーカスは奪わない。
 */
/** 札の見え方をまだ受けていない（最初のフレームの前） */
const NO_VIEW_KEY = 'none';

function useLandingFocus(key: string) {
  const targetRef = useRef<HTMLHeadingElement>(null);
  const ownActionRef = useRef(false);
  const prevKeyRef = useRef(key);
  useEffect(() => {
    const own = ownActionRef.current;
    const isFirstView = prevKeyRef.current === NO_VIEW_KEY;
    ownActionRef.current = false;
    prevKeyRef.current = key;
    const active = document.activeElement;
    // 最初の画面が出たときは動かさない（読み込んだだけの人のフォーカスを奪わない）
    const isFocusLost = !isFirstView && (active === null || active === document.body);
    // 他の人の操作では画面を動かさない（自分の操作なら着地点まで寄せてよい）
    if (own || isFocusLost) targetRef.current?.focus({ preventScroll: !own });
  }, [key]);
  return {
    targetRef,
    markOwnAction: (): void => {
      ownActionRef.current = true;
    },
  };
}

/**
 * 札が開いたときのカットインの cue（#670）。**この画面が実際に見た出来事**だけで決める（状態の中身から回を推し量らない）。
 * - 出す: 接続中に、同じ回が投票中から開いたのを見た描画。中身はその瞬間の山で一度だけ決める（`id` は回の `seq`）
 * - 捨てる: 見届けた回が開いたままでなくなった（次の回・見ていない状態）
 * - 変えない: 同じ回の名簿・見学の変化、「別のやり方」を開いて戻る、状態の届き直し（`CutIn` は同じ `id` を出し直さない）
 * 再接続の直後は、切れる前の古い状態が残ったまま `joined` だけが真になるので、その実体を控えて見ていないものとして扱う。
 * 前の描画と比べて決める（描画中に状態を調整する React の型。poker の `useRevealBand` と同じ）。
 */
function useRevealCutIn(joined: boolean, view: CheckinView | null): CutInCue | null {
  const [seenJoined, setSeenJoined] = useState(joined);
  const [staleView, setStaleView] = useState<CheckinView | null>(null);
  // この描画で決まる次の控えから計算する（`set` は予約されるだけなので、古い控えで計算した値を渡さない）
  const nextStale = joined !== seenJoined ? (joined ? view : null) : staleView;
  if (joined !== seenJoined) {
    setSeenJoined(joined);
    setStaleView(nextStale);
  }
  const seen = seenRoundOf(joined, view, nextStale);
  const [prev, setPrev] = useState<SeenRound | null>(seen);
  const [cue, setCue] = useState<CutInCue | null>(null);
  if (seen?.seq !== prev?.seq || seen?.status !== prev?.status) {
    setPrev(seen);
    const round = view?.round;
    if (revealedLiveAfter(prev, seen) && round?.status === 'revealed') {
      const piles = orderedPiles(round.method, round.piles);
      setCue({ id: round.seq, delayMs: cutInDelayMs(piles), ...cutInOf(round.method, piles) });
    } else if (cue !== null && !(seen?.status === 'revealed' && seen.seq === cue.id)) {
      setCue(null);
    }
  }
  return cue;
}

export function CheckinRoom({ roomCode }: { roomCode: string }) {
  const sync = useCheckinSync(roomCode);
  // 「別のやり方」を押したあとの手元だけの状態。押しても他の人の回は変わらない
  const [picking, setPicking] = useState(false);
  const view = sync.checkin;
  const round = view?.round ?? null;
  const showPicker = view !== null && (round === null || picking);
  // 選択は「見ている回」を置き換える。サーバーはいまの回と違えば何もしない（札の入った新しい回を黙って捨てない）
  const roundSeq = round?.seq ?? null;
  // 選択画面を開いている間に、他の人の操作で回が替わったら閉じる（古い回の上で選び直させない）
  useEffect(() => {
    setPicking(false);
  }, [roundSeq]);
  // 結果の持ち出しの時刻と欄の状態は、卓の出し入れ（別のやり方→戻る）で捨てない層で、回ごとに持つ（#676）
  const revealExport = useRevealExport(round?.status === 'revealed' ? round.seq : null);
  // 開いた回を、この端末の記録に残す（#671。コピーと同じ Markdown・同じ時刻）
  const cutInCue = useRevealCutIn(sync.joined, view);
  // 残すのは、この画面（マウント）が開く前から見ていた回だけ。カットインの合図とは分ける（再接続の間に開いた回も残す）
  const seenOpenSeq = useSeenOpenSeq(round);
  const recordFailed = useRecordReveal(round?.status === 'revealed' ? round : null, revealExport?.at ?? null, seenOpenSeq);
  const focusKey = showPicker ? 'picker' : round === null ? NO_VIEW_KEY : `${round.seq}:${round.status}`;
  const { targetRef, markOwnAction } = useLandingFocus(focusKey);

  // 玄関へ送る。**判定は同期フック、適用はここ 1 箇所**。
  useHubRedirect({ departed: sync.departed, needsHub: sync.needsHub, roomCode, returnTo: 'checkin', hubPathFor, redirectTo });

  // 消えたルームの選択画面へは送らない（そこで名乗っても必ず失敗する）
  if (sync.gone) return <RoomGoneView />;
  if (sync.needsHub || sync.departed !== null) return <LoadingView />;

  const banner = <ConnectionBanner kind={sync.notice} />;

  if (!sync.joined && sync.checkin === null) {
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

  // 再接続の間は画面を保ち、操作だけを止める（押した操作は入り直しより先に届いて黙って消える）
  const canOperate = sync.joined;
  /** 自分の操作（フォーカスを着地点へ移す印を付けてから行う） */
  const own =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A): void => {
      markOwnAction();
      action(...args);
    };
  const announcement = round?.status === 'revealed' ? summaryLine(round.method, orderedPiles(round.method, round.piles)) : '';

  return (
    <main className="ui-page ui-page--wide checkin-room">
      <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
      {banner}
      {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}

      {sync.error && (
        <p className="ui-note ui-note--error" role="alert">
          {sync.error}
          <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={sync.clearError}>
            {CLOSE_BUTTON}
          </button>
        </p>
      )}

      {view !== null && showPicker && (
        <>
          <MethodPicker
            canOperate={canOperate}
            initialSide={round === null ? 'checkin' : METHODS[round.method].side}
            headingRef={targetRef}
            onChoose={own((method) => {
              setPicking(false);
              sync.chooseMethod(roundSeq ?? 0, method);
            })}
            onDraw={own((side) => {
              setPicking(false);
              sync.drawMethod(roundSeq ?? 0, side);
            })}
            onDrawGroup={own((group) => {
              setPicking(false);
              sync.drawMethodInGroup(roundSeq ?? 0, group);
            })}
            onCancel={round === null ? undefined : own(() => setPicking(false))}
          />
          {round === null && (
            <div className="table-foot">
              <SpectatorToggle spectating={view.spectating} canOperate={canOperate} onSetSpectator={sync.setSpectator} />
            </div>
          )}
        </>
      )}

      {view !== null && round !== null && !showPicker && (
        <div className="table">
          <PromptPanel
            method={round.method}
            visibility={round.visibility}
            locked={round.locked}
            canOperate={canOperate}
            headingRef={targetRef}
            onSetVisibility={(v) => sync.setVisibility(round.seq, v)}
            onChangeMethod={round.status === 'open' ? own(() => setPicking(true)) : undefined}
          />
          {round.status === 'open' && (
            <>
              <SeatRow
                seats={round.seats}
                selfId={view.you}
                progress={{ played: round.playedCount, total: round.playerCount }}
                spectatorCount={view.spectatorCount}
              />
              <Hand
                method={round.method}
                selected={round.yourCard}
                spectating={view.spectating}
                canOperate={canOperate}
                onPlay={(card) => sync.playCard(round.seq, card)}
                onSetSpectator={sync.setSpectator}
              />
            </>
          )}
          {round.status === 'revealed' && (
            <>
              <RevealBoard method={round.method} piles={round.piles} />
              {/* 席の伏せ札は裏返さない（開く動きは山の側だけ）。札の絵も名前もここには載せない。
                  出した人数は出さない（席は名簿どおりに変わり、凍った山の合計と退出で食い違う） */}
              <SeatRow seats={round.seats} selfId={view.you} spectatorCount={view.spectatorCount} />
              {/* 結果の持ち出し（#676）。開いた後だけ。回ごとに作り直す（前の回の失敗の欄を持ち越さない） */}
              {revealExport !== null && (
                <RevealCopy key={round.seq} roomCode={roomCode} recordFailed={recordFailed} method={round.method} visibility={round.visibility} piles={round.piles} session={revealExport} takeaway={sync.takeaway} />
              )}
            </>
          )}
          <RoundDock
            status={round.status}
            canOperate={canOperate}
            onReveal={own(() => sync.reveal(round.seq))}
            onAgain={own(() => sync.playAgain(round.seq))}
            onChangeMethod={own(() => setPicking(true))}
          />
        </div>
      )}

      {/* 開いたことの読み上げ。領域は常に置き、文だけを差し替える（入れた瞬間の領域は読み上げられないことがある） */}
      <p className="ui-visually-hidden checkin-live" aria-live="polite">
        {announcement}
      </p>
      <CutIn cue={cutInCue} />
    </main>
  );
}
