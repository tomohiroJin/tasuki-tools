/**
 * 投票のルームの画面（#573・設計 §4）。
 *
 * 参加中・ルームなし・玄関への送り返し・共通の見出し・失敗の一言に、3 つの段階を組む。
 * - 投票が無い（または開票後に「新しく始める」を押した）: 始める形（`OpenForm`）
 * - 投票中: `BallotPanel`
 * - 開票後: `ResultPanel`（開票したと言えるのは `isClosed`。投票中に誤って結果が載っていても描かない）
 *
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。
 * - 切断中（`sync.joined` が偽）は操作を押させない。送ってから返事が来るまで（`sync.sending`）も押させない（二重に送らない）
 * - 進み具合と開票は、常に置いた `aria-live` の領域で読み上げる（文だけを差し替える。入れた瞬間の領域は読み上げられないことがある）
 * - 段階が替わってフォーカスが落ちたら（押していたボタンが消えた）、新しい段階の見出しへ移す。他の所にあるフォーカスは奪わない
 */
import { useEffect, useRef, useState } from 'react';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { ConnectionBanner, RoomCallNotice, TOOL_DESTINATIONS, topicListPathFor, useRoomGate } from '@tasuki/web-kit/room';
import { BallotPanel } from '../components/BallotPanel';
import { OpenForm } from '../components/OpenForm';
import { ResultPanel } from '../components/ResultPanel';
import { CLOSE_BUTTON, PAGE_HEADING } from '../copy';
import { useVoteSync } from '../hooks/use-vote-sync';
import { hubPathFor, redirectTo } from '../router';
import { closedAnnouncement, isClosed, progressAnnouncement } from '../vote-view';

/**
 * 段階が替わってフォーカスが body に落ちたら、着地点（見出し）へ移し、板の頭が上へ外れていたら見える所へ送る。最初の描画では動かさない。
 * **「まだ段階が無い」（`none`。最初の写しを受ける前）からの移りも動かさない**: 開いた直後は押したものが無く、見出しに輪（金の枠）が出て入力欄に見える。
 */
function useLandingFocus(key: string) {
  const targetRef = useRef<HTMLHeadingElement>(null);
  const prevKeyRef = useRef(key);
  useEffect(() => {
    if (prevKeyRef.current === key) return;
    const from = prevKeyRef.current;
    prevKeyRef.current = key;
    if (from === 'none') return;
    const active = document.activeElement;
    if (active === null || active === document.body) targetRef.current?.focus({ preventScroll: true });
    const heading = targetRef.current;
    const board = heading?.closest('.vote-board');
    if (!heading || !board) return;
    // その投票が開票した。狭い幅では、下の帯の「開票する」を押した位置（押していない人は読んでいた位置）のまま結果に替わり、
    // 1 位も票数も画面の外へ外れる。見出しと 1 位の行が入っていないときだけ板の頭へ送り、背の低い画面で行が下へ残れば行まで送る
    if (from.endsWith(':open') && key === from.replace(/open$/, 'closed')) {
      // 1 位の行。持ち票は票の順なので先頭、ほかは候補の順なので最多の印で引く（0 票ばかりなら先頭）
      const top = board.querySelector('.vote-tally[data-top="true"]') ?? board.querySelector('.vote-tally');
      const below = (): boolean => (top?.getBoundingClientRect().bottom ?? 0) > window.innerHeight;
      if (heading.getBoundingClientRect().top >= 0 && !below()) return;
      board.scrollIntoView({ block: 'start' });
      if (below()) top?.scrollIntoView({ block: 'nearest' });
      return;
    }
    // 長い始める形の下で「始める」を押すと、スクロールの位置が残り、新しい板の頭（問いと最初の候補）が上へ外れて見えない。
    // 始める形から投票中へ移り、外れているときだけ板の頭へ送る（次の投票では、読んでいる所を動かさない）
    if (from !== 'open-form' || !key.endsWith(':open')) return;
    if (board.getBoundingClientRect().top < 0) board.scrollIntoView({ block: 'start' });
  }, [key]);
  return targetRef;
}

export function VoteRoom({ roomCode }: { roomCode: string }) {
  const sync = useVoteSync(roomCode);
  const view = sync.vote;
  const poll = view?.poll ?? null;
  // 開票後に「新しく始める」を押した投票の番号（手元だけ）。番号で持つので、他の人が新しく始めたら自然に外れる
  const [composingSeq, setComposingSeq] = useState<number | null>(null);
  const closed = poll !== null && isClosed(poll);
  const composing = closed && composingSeq === poll.seq;
  const stage = view === null ? 'none' : poll === null || composing ? 'open-form' : `${poll.seq}:${poll.status}`;
  const headingRef = useLandingFocus(stage);

  // 入室の門（玄関への送り返しを含む）。順と理由は `useRoomGate` が持つ
  const gate = useRoomGate({
    sync,
    hasView: sync.vote !== null,
    roomCode,
    returnTo: 'vote',
    backLabel: ROOM_HEADER_TEXT.back,
    bannerPlacement: 'after-header',
    hubPathFor,
    redirectTo,
  });

  if (gate !== null) return gate;

  const canOperate = sync.joined;
  const announcement = poll === null ? '' : closed ? closedAnnouncement(poll) : poll.status === 'open' ? progressAnnouncement(poll) : '';

  return (
    <main className="ui-page ui-page--wide">
      <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
      <div className="vote-room">
        <ConnectionBanner kind={sync.notice} />
        {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
        {sync.error && (
          <p className="ui-note ui-note--error" role="alert">
            {sync.error}
            <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={sync.clearError}>
              {CLOSE_BUTTON}
            </button>
          </p>
        )}

        {view !== null && (poll === null || composing) && (
          <OpenForm
            canOperate={canOperate}
            sending={sync.sending}
            onOpen={sync.openPoll}
            onCancel={composing ? () => setComposingSeq(null) : undefined}
            previousDots={composing ? poll?.dots : undefined}
            headingRef={headingRef}
            topics={sync.topics}
          />
        )}
        {view !== null && poll !== null && !composing && closed && (
          <ResultPanel
            poll={poll}
            you={view.you}
            onNew={() => setComposingSeq(poll.seq)}
            takeaway={sync.takeaway}
            headingRef={headingRef}
            apply={{
              enabled: canOperate && !sync.sending,
              reply: sync.applyReply,
              topicHref: topicListPathFor(TOOL_DESTINATIONS.topic.href, roomCode),
              agendaHref: `${TOOL_DESTINATIONS.agenda.href}?room=${encodeURIComponent(roomCode)}`,
              run: () => sync.applyOrder(poll.seq),
            }}
          />
        )}
        {view !== null && poll !== null && !closed && poll.status === 'open' && (
          <BallotPanel
            key={poll.seq}
            poll={poll}
            you={view.you}
            canOperate={canOperate}
            sending={sync.sending}
            onCast={(choices) => sync.castVote(poll.seq, choices)}
            onClose={() => sync.closePoll(poll.seq)}
            headingRef={headingRef}
          />
        )}
      </div>
      {/* 進み具合と開票の読み上げ。領域は常に置き、文だけを差し替える */}
      <p className="ui-visually-hidden vote-live" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}
