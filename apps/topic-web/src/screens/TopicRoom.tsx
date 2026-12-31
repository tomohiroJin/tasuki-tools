/**
 * お題ツールのルームの画面（#91 PR 2・spec §5.4）。1 画面で完結させる（timer の形は引き継がない）。
 *
 * **ここで名前は聞かない**（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。端末に同一性が無い・
 * 合言葉を求められたら、玄関のそのルームへ送り返す（コードは落とさない）。
 */
import { useCallback, useState } from 'react';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { ConnectionBanner, isTopicListView, RoomCallNotice, useRoomGate } from '@tasuki/web-kit/room';
import { CurrentTopic, type Draft } from '../components/CurrentTopic';
import { TopicFaces } from '../components/TopicFaces';
import { TopicEditor, type FillRequest } from '../components/TopicEditor';
import { TopicListPanel } from '../components/TopicListPanel';
import { TopicMaker } from '../components/TopicMaker';
import { PAGE_HEADING } from '../copy';
import { useTopicSync } from '../hooks/use-topic-sync';
import { hubPathFor, redirectTo } from '../router';
import { initialFace, type Face } from '../topic-list-view';
import { canOperate, generationNotice, isDraftBlank } from '../topic-view';

export function TopicRoom({ roomCode }: { roomCode: string }) {
  const sync = useTopicSync(roomCode);
  // 書きかけは編集欄が持つが、右の読む面（「下書き」）が描くので、ここへ持ち上げる（#316）。
  // 同じ中身なら同じ参照を返す（編集欄の effect が初回に空で呼んでも描き直さない）
  const [draft, setDraft] = useState<Draft>({ title: '', body: '' });
  const onDraftChange = useCallback((next: Draft) => {
    setDraft((prev) => (prev.title === next.title && prev.body === next.body ? prev : next));
  }, []);

  // 「下書きにコピー」の要求。札の側のボタンが押した時点のお題を詰めて新しい object を作る（`TopicEditor` が同一性で受ける）。
  // 届いたお題の変化では作らない —— 書いている途中に別の人がお題を変えても、書く欄は動かさない
  const [fillRequest, setFillRequest] = useState<FillRequest | null>(null);

  // 主の区画の面（#448）。最初の一覧が届いた時に 1 度だけ決め、その後は自分の操作でだけ切り替える。
  // 投票の画面の一覧へのリンクは、一覧の面を指定して来る（#423。空でも一覧を開く）
  const [face, setFace] = useState<Face | null>(() => (isTopicListView(location.search) ? 'list' : null));
  if (face === null && sync.topicState !== null) {
    setFace(initialFace(sync.topicState.list, isDraftBlank(draft.title, draft.body)));
  }

  // 入室の門（玄関への送り返しを含む）。順と理由は `useRoomGate` が持つ
  const gate = useRoomGate({
    sync,
    hasView: sync.topicState !== null,
    roomCode,
    returnTo: 'topic',
    backLabel: ROOM_HEADER_TEXT.back,
    bannerPlacement: 'before-main',
    hubPathFor,
    redirectTo,
  });

  const banner = <ConnectionBanner kind={sync.notice} />;

  if (gate !== null) return gate;

  const enabled = canOperate(sync.status, sync.joined);
  const generation = generationNotice(sync.topicState);
  return (
    <>
      {banner}
      {sync.call !== null && <RoomCallNotice call={sync.call} roomCode={roomCode} onDismiss={sync.dismissCall} />}
      <main className="ui-page ui-page--wide">
        {/* 見出し・戻る・ルームコード・招待 URL は共通の部品が描く（#447 段 1）。下の段組みとの余白はこのアプリの index.css の `.ui-room-header` が持つ */}
        <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
        {/* 入り直しの途中の混雑も、この画面で伝える（伝えないと、ボタンが黙って押せなくなる） */}
        {sync.retryNotice && <p className="topic-notice ui-note" role="status">{sync.retryNotice}</p>}
        {sync.error && <p className="ui-note ui-note--error" role="alert">{sync.error}</p>}
        {/* 段組み（#316・ADR 0025）。いまのお題は右の読む面（広い幅）。DOM は狭い幅で見せたい順に書く:
            場のお題 → 書く・作る。64rem 以上では -side-end で右の列へ、画面に留まる。 */}
        <div className="ui-workspace ui-workspace--reader ui-workspace--side-end">
          <div className="ui-workspace-side">
            <CurrentTopic state={sync.topicState} enabled={enabled} draft={draft} onCopyToDraft={(topic) => {
              // 欄を出してから写す（同じ描画で出るので、書く欄はフォーカスできる）
              setFace('write');
              setFillRequest({ ...topic });
            }} onClear={sync.clearTopic} takeaway={sync.takeaway} />
          </div>
          <div className="ui-workspace-main topic-tools">
            {/* 書くと一覧（#448）をタブで切り替える。一覧を書くの下に置くと開いた画面に入らず、
                ほかの人が足した話題に気づけない。書くの面は、書くが主役で作るはその下のたためる欄（#316 PR 1・設計正本 §10.1） */}
            <TopicFaces
              face={face ?? 'write'}
              count={sync.topicState?.list.items.length ?? 0}
              onSelect={setFace}
              write={
                <>
                  <TopicEditor fillRequest={fillRequest} enabled={enabled} onDraftChange={onDraftChange} onSubmit={sync.setTopic} />
                  <TopicMaker aiUnlocked={sync.topicState?.aiUnlocked ?? false} enabled={enabled} generating={sync.topicState?.generating ?? false} onGenerate={sync.generate} onUnlock={sync.unlock} />
                </>
              }
              list={
                // 届くまでは描かない（空と取り違えない）
                sync.topicState !== null && (
                  <TopicListPanel
                    list={sync.topicState.list}
                    topic={sync.topicState.topic}
                    enabled={enabled}
                    takeaway={sync.takeaway}
                    addReply={sync.addReply}
                    editReply={sync.editReply}
                    lostReply={sync.lostReply}
                    onAdd={sync.addTopics}
                    onEdit={sync.editTopic}
                    onRemove={sync.removeTopic}
                    onMove={sync.moveTopic}
                    onClear={sync.clearTopics}
                    onRaise={sync.raiseTopic}
                  />
                )
              }
            />
            {/* 生成の知らせは操作の面の末尾（作るの欄のすぐ下）に置く。先頭に置くと、現れた瞬間に書く欄と作るの欄を押し下げ、
                押したボタンが指の下から逃げる（幅 1280 で約 51px・#665）。読む面の札の上には置かない —— 札の最大の高さは脇に札しか
                載らない前提で決めてあり、脇の区画が画面の高さを超える（#316 最終レビュー I3）。aria-busy の section の外にも当たる */}
            {generation && <p className="topic-notice ui-note" role="status">{generation}</p>}
          </div>
        </div>
      </main>
    </>
  );
}
