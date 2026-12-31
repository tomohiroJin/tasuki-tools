/**
 * メインアプリコンポーネント。
 *
 * **表示に徹する**（`docs/adr/0015` MUST 3）。WS の接続状態とメッセージ配線は
 * `sync/use-timer-sync.ts` が持ち、このファイルは同期クライアント（`SyncClient`）を
 * 直接 import しない（同 MUST 2）。ここに残るのは、画面の関心である描画・スクロール・
 * 自分の表示名の導出・クリップボード I/O だけである。
 */

import React, { useEffect, useRef, useState } from "react";
import { decideEntry } from "./ui/entry.js";
import { currentSearch, navigateTo, redirectTo, reloadPage } from "./platform/location.js";
import { Lobby } from "./ui/Lobby.js";
import { Session } from "./ui/Session.js";
import { Summary } from "./ui/Summary.js";
import { SessionLost } from "./ui/SessionLost.js";
import { History } from "./ui/History.js";
import { Loading } from "./ui/Loading.js";
import { Display } from "./ui/Display.js";
import { RoomHeader } from "@tasuki/invite-ui";
import { RoomCallNotice, useRoomNotePanel } from "@tasuki/web-kit/room";
import { MAX_ROOM_NOTE_LENGTH } from "@tasuki/room-core";
import { ROOM_HEADING, roomChoiceHref } from "./ui/room-heading.js";
import { StatusStrip } from "./ui/components/StatusStrip.js";
import { deriveConnectionStatus } from "./ui/connection-status.js";
import { Stage } from "./ui/primitives.js";
import { isOnBreakRoom } from "./ui/break-view.js";
import { useBanner } from "./ui/use-banner.js";
import { useTopBandHeight } from "./ui/use-top-band-height.js";
import { useTimerSync } from "./sync/use-timer-sync.js";
import { useNarrowInRem } from "./ui/use-narrow-in-rem.js";
// 注: `records/indexeddb.js` は import しない。永続化は同期フックの
// `saveRecordManually` を通す（画面は表示に徹する・ADR-0015 MUST 3）。

/**
 * 画面ごとの器の段（`Stage` の `page`・#316 D2・#352 D1）。分岐の優先順は `renderBody` と同じ。
 * 履歴は記録の一覧なので 72rem。ロビー・セッション・まとめは同じ部屋の段階なので、どれも部屋の器（96rem）にする
 * （段階で器を変えると、上の帯ごと画面の幅が跳ねる。まとめの中身の幅は `summary.css` が持つ）。
 * 喪失・読み込み中は短い読み物なので 40rem。
 */
function pageOf(historyOpen: boolean, sessionLost: boolean, mode: string | null | undefined, hasRoom: boolean): "prose" | "default" | "wide" {
  if (historyOpen) return "default";
  if (sessionLost) return "prose";
  // ルームの画面が決まっていて（`mode` が非 null）、ルームがある間は、段階（ロビー・セッション・まとめ）を問わず部屋の器。
  // ここに画面名を列挙しない。段階を足しても器は変わらない（#352）
  if (mode != null && hasRoom) return "wide";
  return "prose";
}

/** 字を大きくしたとき、見出しの中に書くボタンを置ける幅の下限（rem）。 */
const HEADER_STARTER_MIN_REM = 20;

export default function App() {
  // バナーは同期フックと画面の両方が出す（前者は WS 由来、後者は記録保存の失敗）。
  // コントローラを 1 つ作って共有する（ADR-0015 MUST 2 の対象外・use-banner.ts 参照）。
  const bannerController = useBanner();
  const sync = useTimerSync(bannerController);
  const { banner } = bannerController;

  // 玄関・選択画面からの入口判定（#95 S5c）。mount 時の URL で 1 度だけ決める。
  // sync 側の ?room= 処理が後から mode を書き換えても、明示的に開いた履歴は保つ。
  //
  // **`kind: "redirect"` の適用（行き先の無い URL を玄関へ送る）は同期フックが持つ**
  // （`sync/use-timer-sync.ts` の入口の effect）。判定はこの 1 つの関数、適用は 1 箇所。
  const [entry] = useState(() => decideEntry(currentSearch()));

  const {
    mode,
    room,
    participantId,
    record,
    endType,
    sessionLost,
    connState,
    syncStale,
    joinTimedOut,
    commands,
  } = sync;

  // 「いまどこ」の一行メモ（#941）。書きかけは画面の段階（ロビー → セッション）をまたいで残す
  const note = useRoomNotePanel(sync.roomNote, { maxLength: MAX_ROOM_NOTE_LENGTH, shortStarter: true });
  // 書くボタンは見出しの行の中に置く。字の大きさに対して幅が足りないと 1 段を取るので、そのときは見出しの外（メモの位置）へ出す
  const [headerRef, narrowHeader] = useNarrowInRem(HEADER_STARTER_MIN_REM);

  // 画面遷移時は先頭へスクロールする（ロビー→セッションでタイマーが最上部に来るように・⑨）。
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [mode]);

  // 共有時の操作はすべて WS コマンド送信（サーバーが状態をミラーし全員へ反映）。
  // セッション画面が使ってよいのは 4 値だけ。開始（START）はロビーの開始処理が送る。
  const act = (action: "SWITCH" | "PAUSE" | "RESUME" | "RESTART") => commands.actSession(action);

  // StatusStrip 用に「自分」の表示名を導出する。
  //
  // **引けないときは「あなた」へ落とす**（#294）。かつてここは `config.members[0]`
  // （＝輪の先頭の席の名前）へ縮退していたが、それは自分でも作成者でもない**他人**である。
  // 輪は並べ替えられるうえ、名簿から自分を引けない場面（復帰トークンが拒まれ、新しい
  // `participantId` が届くまでの間）は実在する —— そこで他人の名前を「自分」として
  // 出していた。**誰か分からないなら、誰かの名前を借りない。**
  const self = room?.participants.find((p) => p.participantId === participantId);
  const selfName = self?.displayName ?? "あなた";
  // 接続状態: 喪失が最優先、それ以外は WS クライアントの通知に従う（R5-1）。
  // 接続が生きていても、契約に合わないフレームを捨てて画面が古いままなら
  // 「同期不整合」を出す（#209）。
  const connectionStatus = deriveConnectionStatus(sessionLost, connState, syncStale);

  // 休憩中だけ上端の帯の高さを測り、覆いの中身をその下から始める（#427）。休憩の外では測らず、変数も残さない。
  const onBreak = mode === "session" && room != null && isOnBreakRoom(room);
  // 見出しの見た目（#447 段 2）。セッションと完了は計器や記録が主役なので詰めた見た目、ロビーは通常の見た目。
  // 包む要素のクラス・部品の作り直しの鍵・部品の `compact` は、すべてこの 1 つを読む（別々に書くと食い違う）。
  const compactHeader = mode === "session" || mode === "celebration";
  const bandRef = useRef<HTMLDivElement>(null);
  useTopBandHeight(bandRef, onBreak);

  // 映す画面（#736）。読むだけの画面なので、上端の帯・見出し（戻る・招待）・呼びかけの知らせ・セッション画面
  // （音・通知のフックを持つ）を描かず、操作の関数を渡さない。入り方はルームの画面と同じ（同期フックの入口）
  if (entry.kind === "display") {
    return (
      <Stage page="full">
        <Display
          code={entry.code}
          needsJoin={sync.needsJoin}
          mode={mode}
          room={room}
          sessionLost={sessionLost}
          connectionStatus={connectionStatus}
          clockOffset={sync.clockOffset}
        />
      </Stage>
    );
  }

  /** セッション/ロビーはダークステージ固定。Summary は通常テーマ。 */
  const renderBody = () => {
    // 玄関・選択画面から明示的に開かれた履歴は、ルームの状態と無関係に最優先で出す
    // （#95 S5c・端末ローカルの記録はルームが無くても見られる、という旧入口の性質を保つ）。
    if (entry.kind === "history") {
      return <History onBack={() => navigateTo(entry.backTo)} />;
    }

    // ルームが消えた以上、ロビー・セッション・完了の操作はどれも効かない（#76 F-4）。
    // 履歴は端末ローカルなので喪失しても見られる。ここで先に分岐して、
    // 押しても何も起きない画面を残さない。
    if (sessionLost) {
      return (
        <SessionLost
          code={room?.code}
          // ルームはもう無いので、ロビーへ戻す `phase.set` は誰にも届かない
          // （#95 S5c・C-1）。ここだけは玄関へ送って作り直してもらう。
          // **`replace` で送る** —— 押した時点の URL は消えたルームで、履歴に積むと
          // 戻るボタン 1 回でまた `ROOM_NOT_FOUND` を踏む。
          onNewSession={() => redirectTo("/")}
          // 記録は URL が決める画面になった（#95 S5c）。**いまのツールの中で**開くので
          // 相対の検索文字列で送る（`/timer/` という公開パスをここへ書かない）。
          // 綴りの対は `ui/entry.ts` の `?view=history` と、玄関の `HistoryLink`。
          onShowHistory={() => navigateTo("?view=history")}
        />
      );
    }

    if (mode === "lobby" && room) {
      return (
        <Lobby
          key={room.code}
          room={room}
          participantId={participantId}
          onStartSession={sync.startSession}
          onConfigSet={commands.setConfig}
          onJoinRotation={commands.addMember}
          onLeaveRotation={commands.removeMember}
          onRemoveParticipant={commands.removeParticipant}
          onMoveRotation={commands.moveMember}
          onShuffle={commands.shuffleMembers}
          topic={sync.topic}
        />
      );
    }

    if (mode === "session" && room) {
      return (
        <Session
          key={room.code}
          room={room}
          participantId={participantId}
          clockOffset={sync.clockOffset}
          onSkip={() => act("SWITCH")}
          onPause={() => act("PAUSE")}
          onResume={() => act("RESUME")}
          // 現ドライバーのまま持ち時間だけを満タンからやり直す（Issue #14）。
          onRestartTimer={() => act("RESTART")}
          onComplete={sync.complete}
          onStartBreak={commands.startBreak}
          onEndBreak={commands.endBreak}
          onStartAgentWait={commands.startAgentWait}
          onEndAgentWait={commands.endAgentWait}
          onExtend={commands.extendTime}
          onAbort={sync.abort}
          onReset={commands.resetSession}
          onHandoffNoteSet={commands.setHandoffNote}
          onJoinRotation={commands.addMember}
          onLeaveRotation={commands.removeMember}
          onRenameParticipant={commands.renameParticipant}
          onDriverSkip={commands.driverSkip}
          onDriverResume={commands.driverResume}
          onDriverAssign={commands.driverAssign}
          onAddProxy={sync.addProxy}
          onRemoveParticipant={commands.removeParticipant}
          onMoveRotation={commands.moveMember}
          onShuffle={commands.shuffleMembers}
          topic={sync.topic}
        />
      );
    }

    if (mode === "celebration") {
      // 完成/中断で出し分け（FR-020/045）。完成のみ記録あり、中断は record=null。
      return (
        <Summary
          endType={endType}
          record={endType === "complete" ? record : null}
          onNewSession={sync.newSession}
          onSaveRecord={(rec) => sync.saveRecordManually(rec)}
          takeaway={sync.takeaway}
        />
      );
    }

    // ここへ落ちるのは「ルームの画面がまだ決まっていない」間だけである（#95 S5c・R9）。
    // 行き先の無い URL は同期フックが玄関へ送っており、**旧入口はもう無い**。
    // 復帰の `room.join` に対する snapshot を待つ間と、玄関へ送り返している間が当たる。
    //
    // **`null` を返してはいけない**（#95 S5c 追補・利用者の実画面フィードバック）。
    // 撤去前は `Setup` が受け皿で、いまは `StatusStrip` すら出ない（`mode === null`）ため、
    // 選択画面から timer を開いた人には白い画面だけが残る。
    //
    // **接続状態と行き止まりもここが出す**（#292）。`StatusStrip` は `mode !== null` の
    // ときしか描かれないので、ここが出ている間は接続状態を読む場所が他に無い。
    return (
      <Loading
        connectionStatus={connectionStatus}
        timedOut={joinTimedOut}
        // **いまの URL をそのまま開き直す**（#292 EARS 3）。遷移は
        // `platform/location.ts` に閉じている（#95 S5c・R9）ので、`location.reload()` を
        // ここで直接呼ばない。**`redirectTo(href)` で代用しない** —— `#` を持つ URL では
        // 再読み込みが起きない（`reloadPage` の注記）。
        onReload={reloadPage}
        // 行き先は `?room=` を付けない玄関（`SessionLost` の「新しいセッション」と同じ）。
        // 付けるとハブがそのルームの参加画面を出し、答えないサーバーへまた送られる。
        onLeave={() => redirectTo("/")}
      />
    );
  };

  return (
    <Stage page={pageOf(entry.kind === "history", sessionLost, mode, room != null)}>
      {/* 永続ステータスストリップ（全画面共通・FR-036）。ルームの画面が決まるまで（`mode` が
          null の間）は出さない —— 履歴だけを開いたときと、復帰の snapshot を待つ間がここに当たる。
          セッション喪失時も出さない。ルームはもう無いのに「セッション中」と言い続けることになり、
          本文の「セッションが見つかりません」と矛盾する（#76 F-4）。 */}
      {/* 上端の帯（ステータスとバナー）。休憩中は覆い（`.break-overlay`・z-index 50）より前に出し、上端に留める
          （#402）。覆いの外の Session 本体は inert だが、ここは Session の外なので inert の対象外で、
          接続状態と「X さんが休憩を始めました。」が休憩中も読める。`className` は枝ごとの文字列リテラルで書く。 */}
      <div ref={bandRef} className={onBreak ? "app-top app-top-over-break" : "app-top"}>
      {mode !== null && !sessionLost && (
        <div className="app-status-strip">
          <StatusStrip
            phase={mode}
            displayName={selfName}
            connectionStatus={connectionStatus}
            roomCode={room?.code}
          />
        </div>
      )}

      {banner && (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          aria-live={banner.kind === "error" ? "assertive" : "polite"}
          className={banner.kind === "error" ? "app-banner app-banner-error" : "app-banner app-banner-warn"}
        >
          {banner.text}
        </div>
      )}
      {/* 呼びかけの知らせ（#677）。接続の告知と同じ帯に置く。自動では移さず、「移る」「閉じる」は部品が持つ */}
      {sync.roomCall !== null && room != null && mode !== null && !sessionLost && (
        <RoomCallNotice call={sync.roomCall} roomCode={room.code} onDismiss={sync.dismissRoomCall} />
      )}
      </div>

      {/* ルーム画面の共通の見出し（#447 段 2）。帯と同じ条件で 1 か所に置く（画面が変わっても位置が変わらず、完了にも戻るリンクが残る）。
          ロビーは通常、セッションと完了は詰めた見た目。休憩中は覆いの外へフォーカスを入れさせない（Session の本体と同じ inert）。 */}
      {mode !== null && !sessionLost && room != null && (
        <div ref={headerRef} inert={onBreak} className={compactHeader ? "app-room-header app-room-header-compact" : "app-room-header"}>
          {/* 画面が変わる（ロビー → セッション → 完了）たびに部品を作り直す。開いた招待の欄や QR を次の画面へ
              持ち越さない（開いたままだと計器や記録が押し下げられる）。 */}
          <RoomHeader
            key={mode}
            title={ROOM_HEADING}
            backHref={roomChoiceHref(room.code)}
            roomCode={room.code}
            inviteUrl={sync.inviteUrl ?? ""}
            compact={compactHeader}
            titleExtras={narrowHeader ? null : note.starter}
          />
          {narrowHeader && note.starter !== null && <div className="app-room-note-start">{note.starter}</div>}
          {note.body}
        </div>
      )}
      {/* 読み上げは見出しの外に置く。休憩中の見出しは `inert` で、中の読み上げは届かない */}
      {note.announcer}

      {renderBody()}
    </Stage>
  );
}
