// ルーム画面: 入室が成立するまでは待機、成立後は招待リンク + 参加者一覧 + 投票（US1/US2/US4）
//
// **ここで名前は聞かない**（#95 S5c・R9）。名乗る場所は玄関に 1 つだけあり、
// 端末に同一性が無いままここへ来た人は玄関の参加画面へ送り返す。
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CutIn, type CutInCue } from '@tasuki/web-kit/room';
import { RoomHeader } from '@tasuki/invite-ui';
import { CardHand } from '../components/CardHand';
import { CardTableBoundary } from '../components/CardTableBoundary';
import { CurrentTopic, TOPIC_CARD_ID, TOPIC_HIDE, TOPIC_SHOW } from '../components/CurrentTopic';
import { ErrorNote } from '../components/ErrorNote';
import { EstimateItemField } from '../components/EstimateItemField';
import { EstimateLog } from '../components/EstimateLog';
import { EstimateLogFoot } from '../components/EstimateLogFoot';
import { KeyboardPanel } from '../components/KeyboardPanel';
import { PointsSelect } from '../components/PointsSelect';
import { ParticipantList, PARTICIPANTS_HEADING_ID } from '../components/ParticipantList';
import { Results, effectAnnounceDelay } from '../components/Results';
import type { PokerSync } from '../hooks/useSync';
import { useRoomEntry } from '../hooks/useRoomEntry';
import { useShortcutKeys } from '../hooks/use-shortcut-keys';
import { estimateKeyAction } from '../estimate-keys';
import { ESTIMATE_KEY_ROWS, votedSpeech } from '../keyboard-copy';
import { loadKeyboardEnabled, saveKeyboardEnabled } from '../storage/keyboard-pref';
import type { ShortcutKey } from '../shortcut-keys';
import { ESTIMATE_POINTS_LABEL, NEXT_ITEM, RECORDING_TOGGLE, REVOTE } from '../estimate-copy';
import { JOIN_VOTING, SPECTATE, SPECTATING_NOTE, participantsHeading } from '../spectator-copy';
import type { Card, NumberCardValue } from '@tasuki/poker-core';
import { CUTIN_KICKER, EFFECT_COPY, EFFECT_SUB, EFFECT_TONE, type ResultsEffect } from '../effect-copy';
import { isOffline, revealedLiveAfter, seatCardCount, revealedVoteMap, resultsEffectOf, sameRevealRound, spreadPromptOf, streakSubOf } from '../room-view';

// 隠しモードのテーブル（#403）。ゲームが始まったとき（`room-state.table` が届いたとき）にだけ読み込む
// （普段の初回の読み込みを増やさない・設計 §5.5）。入口は見積もりの操作だけで、判定はサーバーが行う
const CardTable = lazy(() => import('../components/CardTable'));

interface Props {
  roomId: string;
  sync: PokerSync;
}

/**
 * 入室が成立するまでの待機画面。
 *
 * **撤去前はここが参加フォームだった**（#95 S5c・R9）。名乗りは玄関に 1 つだけになり、
 * ここへ来る人は端末に同一性を持っている —— 画面が待つのは `joined` と最初の
 * `room-state` だけである。
 *
 * それでも**告知の口は残す**。混雑で弾かれている間（#147）とサーバーのエラー（#217）を
 * ここで落とすと、待っている人には何も起きていないようにしか見えない。
 */
function JoiningView({ sync, notice }: { sync: PokerSync; notice: string | null }) {
  return (
    <main className="ui-page ui-page--prose">
      <h1>ルームに参加しています</h1>
      {/* 混雑で弾かれている間、この画面には何の手がかりも出ていなかった（#147）。 */}
      {notice && (
        <p className="error-note ui-note ui-note--error" role="status">
          {notice}
        </p>
      )}
      {/* 入室前にもサーバーのエラーを伝える（#217）。ここが無いと、未知の code も
          server-busy も画面から消える。rate-limited は上の notice が受け持つので
          ErrorNote 側で出さない（二重表示の回避） */}
      <ErrorNote error={sync.error} onClose={sync.clearError} />
    </main>
  );
}

export function RoomPage({ roomId, sync }: Props) {
  // お題の札を見せるか。**手元だけの状態**で、他の人の画面には影響しない。お題が差し替わっても保つ
  // （お題は無いことが多く、あれば見られる程度でよい・#316 PR 1 の利用者の指摘）。
  const [topicOpen, setTopicOpen] = useState(true);
  // 公開を投票中から見届けたか（#348 のレビュー。判断と理由は `room-view.ts` の `revealedLiveAfter`）。
  // 前の描画の状態と比べて決める（描画中に状態を調整する React の型。状態が変わったときだけ書き換える）。
  const roundStatus = sync.snapshot?.round.status;
  const [seenStatus, setSeenStatus] = useState(roundStatus);
  const [revealedLive, setRevealedLive] = useState(false);
  if (roundStatus !== seenStatus) {
    setSeenStatus(roundStatus);
    setRevealedLive(revealedLiveAfter(seenStatus, roundStatus));
  }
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
  const [band, setBand] = useState<{ votes: ReadonlyMap<string, Card>; effect: ResultsEffect | null; sub: string | null; id: number } | null>(null);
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
  const effect = band?.effect ?? null;
  const effectSub = band?.sub ?? null;
  // 入口の振り分け・自動の復帰・混雑の入り直し・消えたルームの組の破棄は同期フックの仕事（#369）。
  const { retryNotice } = useRoomEntry(sync, roomId);

  // キーボードの近道（#743）。**早い return より前**で呼ぶ（フックの順を保つ）。入・切は端末に覚える（書けなくても画面の状態は替える）。
  // 判定は純粋関数（`estimate-keys.ts`）。操作はボタンと同じ関数を呼ぶ。「次のアイテムへ」だけは帯が持つ点数を添えるため、帯が関数を ref へ置く
  const [keyboardOn, setKeyboardOn] = useState(() => loadKeyboardEnabled());
  // 知らせは文と通し番号で持つ。同じ文が続いても要素を付け直し（`key={seq}`）、読み上げ器が毎回読めるようにする
  const [keyNotice, setKeyNoticeState] = useState({ text: '', seq: 0 });
  const setKeyNotice = (text: string): void => setKeyNoticeState((prev) => ({ text, seq: prev.seq + 1 }));
  const nextItemRef = useRef<(() => void) | null>(null);
  const toggleKeyboard = (): void => {
    const next = !keyboardOn;
    setKeyboardOn(next);
    saveKeyboardEnabled(next);
  };
  const keySnapshot = sync.snapshot;
  const keyPhase =
    sync.error?.code === 'room-not-found' || !keySnapshot || keySnapshot.roomId !== roomId
      ? 'absent'
      : keySnapshot.table
        ? 'table'
        : keySnapshot.round.status === 'voting'
          ? 'voting'
          : 'revealed';
  const onShortcut = (key: ShortcutKey): boolean => {
    const action = estimateKeyAction(key, {
      phase: keyPhase,
      offline: isOffline(sync.status),
      spectating: keySnapshot?.participants.find((p) => p.id === keySnapshot.you)?.spectator === true,
    });
    if (action === null) return false;
    if (action.type === 'refuse') {
      setKeyNotice(action.reason);
    } else if (action.type === 'vote') {
      sync.vote(action.card);
      setKeyNotice(votedSpeech(action.card));
    } else {
      setKeyNotice('');
      if (action.type === 'reveal') sync.reveal();
      else if (action.type === 'revote') sync.revote();
      else nextItemRef.current?.();
    }
    return true;
  };
  useShortcutKeys({ enabled: keyboardOn, onKey: onShortcut });

  // room-not-found はページ全体をエラー表示に（FR-015 / US1-AS3）
  if (sync.error?.code === 'room-not-found') {
    return (
      <main className="ui-page ui-page--prose">
        <h1>ルームが見つかりません</h1>
        <p>ルームは終了したか、リンクが正しくない可能性があります。</p>
        {/* **消えたルームの選択画面へは送らない。** ハブはそこで存在しないルームの
            参加画面を出し、名乗っても必ず失敗する（timer の `SessionLost` と同じ扱い）。 */}
        <a className="ui-button ui-button--quiet" href="/">トップへ戻る</a>
      </main>
    );
  }

  const { snapshot } = sync;
  if (!snapshot || snapshot.roomId !== roomId) {
    return <JoiningView sync={sync} notice={retryNotice} />;
  }

  const isVoting = snapshot.round.status === 'voting';
  // 公開後の票を席の札へ渡す（`room-view.ts` の `revealedVoteMap`）
  const revealedVotes = revealedVoteMap(snapshot.round);
  const inviteUrl = sync.inviteUrl(roomId);
  const estimateLog = snapshot.estimate?.log ?? [];
  // 束の ID は記録した順に増える。末尾が開いている間は再投票でも同じ束を使う。
  const lastGroup = estimateLog.at(-1);
  const currentEstimateNumber = lastGroup ? lastGroup.id + (lastGroup.open ? 0 : 1) : 1;
  // 記録するか。estimate が無い（古いサーバー）・recording が無いときは「する」と読む（#427・J9）
  const recording = snapshot.estimate?.recording ?? true;
  // ポイントを添えられるのは、記録していて、点を付ける open の束があるときだけ（J8）
  const canAttachPoints = recording && estimateLog.some((g) => g.open);
  const offline = isOffline(sync.status);
  const you = snapshot.participants.find((p) => p.id === snapshot.you);
  const youSpectating = you?.spectator === true;
  const spectatorCount = snapshot.participants.filter((p) => p.spectator).length;
  // 結果の待ち（`--seat-count`）は札を出す席だけで数える（席の一覧と同じ述語・`room-view.ts`）
  const seatCount = seatCardCount(snapshot.participants, revealedVotes);
  // 画面全体のカットイン（#670）。帯が決まった（開票を見届けた）ときだけ渡す。待ちは札のめくりの後（読み上げ・帯と同じ式）。
  // 帯は見届けた開票のときだけ作られるので、`afterFlip` は常に真
  const cue: CutInCue | null =
    band !== null && effect !== null
      ? {
          id: band.id,
          title: EFFECT_COPY[effect],
          kicker: CUTIN_KICKER,
          ...(effectSub !== null && { sub: effectSub }),
          tone: EFFECT_TONE[effect],
          delayMs: effectAnnounceDelay(seatCount, true),
        }
      : null;
  // ゲームの間は、手札・結果・下端の帯をテーブルに置き換える（#403・設計 §5.2）。席の一覧・お題・記録は残す
  const table = snapshot.table;

  return (
    <main className="ui-page ui-page--wide room">
      {/* 開票のカットイン（#670）。画面全体に重なる層で、ポインタもフォーカスも受けない（部品が body へ portal する） */}
      <CutIn cue={cue} />
      {/* 見出し・戻る導線・ルームコード・招待 URL は共通の部品が描く（#447 段 1）。 */}
      <RoomHeader
        title="プランニングポーカー"
        // 戻る導線の行き先は招待リンクと同じ**同じルームの選択画面**（玄関まで戻すとルームから出たことになる）。
        // 旧入口（poker のトップ画面等）が撤去され、他に戻る手段が無い（利用者の申し送り・2026-09-14）。
        // 組み立ては増やさず sync.inviteUrl を再利用する。
        backHref={inviteUrl}
        roomCode={roomId}
        inviteUrl={inviteUrl}
        titleExtras={
          <>
            {/* お題があるときだけ。隠すのは札を閉じて `inert` にする（DOM には残す。残すから滑って閉じられる・#348）。シートは札の中の `<dialog>` で、
                開いている間はモーダルなので、この切り替えは押せない（フォーカスが失われる経路が無い）。
                ただし切り替えのボタンにフォーカスがあるまま他の人がお題を下ろすと、ボタンごと消えて
                フォーカスが body に落ちる（受け入れた限界・札の場合と同じ）。 */}
            {sync.topic && (
              <button
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-expanded={topicOpen}
                // 閉じても札は DOM に残る（高さ 0・`inert`）ので、指し先はいつも在る
                aria-controls={TOPIC_CARD_ID}
                onClick={() => setTopicOpen((open) => !open)}
              >
                {topicOpen ? TOPIC_HIDE : TOPIC_SHOW}
              </button>
            )}
            {/* 記録のしくみ全体を出し入れする（#427・設計 D）。押した状態が「記録する」。ルーム全員に効く */}
            <button
              type="button"
              className="ui-button ui-button--secondary ui-button--sm"
              aria-pressed={recording}
              onClick={() => sync.setRecording(!recording)}
              disabled={offline}
            >
              {RECORDING_TOGGLE}
            </button>
          </>
        }
      />
      <ErrorNote error={sync.error} onClose={sync.clearError} />
      {/* キーで操作した結果・拒んだ理由の読み上げ（#743）。キーではフォーカスが動かないので、ボタンの押した状態の変化が読まれない */}
      <p className="ui-visually-hidden key-notice" role="status">
        <span key={keyNotice.seq}>{keyNotice.text}</span>
      </p>
      {/* 段組み（#316・ADR 0025）。64rem 以上は左に読む面（お題）・右に操作の面（場 → 手札 → 結果）。
          DOM は狭い幅で見せたい順（お題 → 場 → 手札 → 記録の足）。脇（`.room-side`）は、お題か記録があるときに出し、中にお題の札（隠すのは札の包みだけ。
          DOM に残し `data-state="closed"`・`inert`）と記録を持つ。64rem 以上は、記録の札があるときは列が動かず、無いときは 0fr ⇄ 0.75fr で滑る。64rem 未満は記録を足の側が出す
          （幅の出し分けは index.css・#93）。 */}
      <div className="ui-workspace ui-workspace--reader">
        {/* 記録しない間は記録を描かない。お題の札も無ければ脇ごと描かない（空の列を残さない・#427） */}
        {(sync.topic || recording) && (
        <div className="ui-workspace-side room-side">
          {sync.topic && (
            <div className="room-topic-side" data-state={topicOpen ? 'open' : 'closed'} inert={!topicOpen}>
              <CurrentTopic topic={sync.topic} />
            </div>
          )}
          {recording && (
            <EstimateLog
              className="room-log--side"
              scrollable
              groups={estimateLog}
              onSetPoints={sync.setPoints}
              onRenameGroup={sync.renameGroup}
              disabled={offline}
              takeaway={sync.takeaway}
            />
          )}
        </div>
        )}
        <div className="ui-workspace-main room-main">
          <section className="ui-stack">
            <div className="ui-section-head ui-section-head--beside">
              <h2 id={PARTICIPANTS_HEADING_ID} tabIndex={-1}>{participantsHeading(snapshot.participants.length, spectatorCount)}</h2>
              {/* 自分の切り替え。投票中も開票後も出す（#419・設計 §5.2） */}
              <button
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                onClick={() => sync.setSpectator(!youSpectating)}
                disabled={offline}
              >
                {youSpectating ? JOIN_VOTING : SPECTATE}
              </button>
            </div>
            <ParticipantList
              participants={snapshot.participants}
              you={snapshot.you}
              votes={revealedVotes}
              onRemove={sync.removeParticipant}
              offline={offline}
            />
          </section>
          {/* 欄と足の記録は投票中と開票後で同じ位置に置き、描き分けるのは本体（手札か結果）と帯だけにする。
              状態ごとに別の部品で包むと、替わるたびに欄と足が作り直され、打ちかけの名前・フォーカス・
              開いていたシートが消える（#93 最終レビュー）。 */}
          {/* 通し番号が進んだときは欄を作り直し、前のアイテムの打ちかけを新しいアイテムへ送らない */}
          {recording && (
            <EstimateItemField
              key={currentEstimateNumber}
              number={currentEstimateNumber}
              item={snapshot.estimate?.item ?? ''}
              onCommit={sync.setItem}
              disabled={offline}
            />
          )}
          {table ? (
            <CardTableBoundary disabled={offline} onClose={sync.closeGame}>
            <Suspense fallback={null}>
              <CardTable
                table={table}
                participants={snapshot.participants}
                you={snapshot.you}
                disabled={offline}
                error={sync.error}
                onExchange={sync.exchangeCards}
                onDealAgain={sync.dealAgain}
                onClose={sync.closeGame}
                keyboard={{ enabled: keyboardOn, onToggle: toggleKeyboard, announce: setKeyNotice }}
              />
            </Suspense>
            </CardTableBoundary>
          ) : snapshot.round.status === 'voting' ? (
            <section>
              <h2>あなたのカード</h2>
              {youSpectating ? (
                <p>{SPECTATING_NOTE}</p>
              ) : (
                <CardHand selected={snapshot.yourVote} onSelect={sync.vote} disabled={offline} keyHints={keyboardOn} />
              )}
            </section>
          ) : (
            <Results
              stats={snapshot.round.stats}
              seatCount={seatCount}
              afterFlip={revealedLive}
              spread={spreadPromptOf(snapshot.round, snapshot.participants)}
              effect={effect}
              effectSub={effectSub}
            />
          )}
          {/* 下端の帯（sticky）は親の範囲の中でしか留まらないので、帯は操作の面（`.room-main`）の最後の子に置き、
              足の記録はその手前に置く（帯が記録の末尾を覆わないように） */}
          {recording && (
            <EstimateLogFoot groups={estimateLog} onSetPoints={sync.setPoints} onRenameGroup={sync.renameGroup} disabled={offline} takeaway={sync.takeaway} />
          )}
          {/* キーボード操作の一覧（#743）。隠しモードの分は遅延の塊が持つ。帯は最後の子のまま */}
          {table ? null : <KeyboardPanel rows={ESTIMATE_KEY_ROWS} enabled={keyboardOn} onToggle={toggleKeyboard} />}
          {table ? null : isVoting ? (
            <VotingDock sync={sync} disabled={offline} keyHints={keyboardOn} />
          ) : (
            <RevealedDock sync={sync} disabled={offline} canAttachPoints={canAttachPoints} keyHints={keyboardOn} nextItemRef={nextItemRef} />
          )}
        </div>
      </div>
    </main>
  );
}

/** 投票中の帯。かつてはホストだけに出ていたが、#95 S3 でホストを廃止し全参加者へ開放した */
function VotingDock({ sync, disabled, keyHints }: { sync: PokerSync; disabled: boolean; keyHints: boolean }) {
  return (
    <div className="ui-actions ui-actions--dock">
      <button
        type="button"
        className="ui-button ui-button--lg"
        aria-keyshortcuts={keyHints ? 'R' : undefined}
        onClick={sync.reveal}
        disabled={disabled}
      >
        票を公開する
      </button>
    </div>
  );
}

/** 開票後の帯。再投票（主・最後）と次のアイテムへ（副）は意味の違う 2 操作（#93・spec §4.3） */
function RevealedDock({
  sync,
  disabled,
  canAttachPoints,
  keyHints,
  nextItemRef,
}: {
  sync: PokerSync;
  disabled: boolean;
  canAttachPoints: boolean;
  keyHints: boolean;
  nextItemRef: { current: (() => void) | null };
}) {
  // 「次のアイテムへ」に添える点数。押したら空へ戻す（再投票で投票中へ戻ると帯ごと外れて空に戻る）
  const [points, setPoints] = useState<NumberCardValue | null>(null);
  const nextItem = (): void => {
    sync.nextItem(points);
    setPoints(null);
  };
  // `N` のキーも同じ関数を呼ぶ（点数を添える。#743）。帯が外れたら外す
  useEffect(() => {
    nextItemRef.current = nextItem;
    return () => {
      nextItemRef.current = null;
    };
  });
  return (
    <div className="ui-actions ui-actions--dock">
      {canAttachPoints && (
        <PointsSelect
          value={points}
          onChange={setPoints}
          emptyLabel={ESTIMATE_POINTS_LABEL}
          label={ESTIMATE_POINTS_LABEL}
          disabled={disabled}
        />
      )}
      <button
        type="button"
        className="ui-button ui-button--secondary ui-button--lg"
        aria-keyshortcuts={keyHints ? 'N' : undefined}
        onClick={nextItem}
        disabled={disabled}
      >
        {NEXT_ITEM}
      </button>
      <button
        type="button"
        className="ui-button ui-button--lg"
        aria-keyshortcuts={keyHints ? 'V' : undefined}
        onClick={sync.revote}
        disabled={disabled}
      >
        {REVOTE}
      </button>
    </div>
  );
}
