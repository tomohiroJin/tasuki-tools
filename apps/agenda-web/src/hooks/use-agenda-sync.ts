/**
 * 進行タイマーの同期フック（#429）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * ## ルームへの入り方・接続・参加・やり直し
 *
 * 名乗りは玄関に 1 つだけある（`docs/adr/0018`）。ここは端末の復帰の組で `room.join` を送るだけで、
 * 組が無い・合言葉を求められたら玄関へ戻す（`needsHub`）。接続・参加・失敗の扱い・混雑のやり直しは
 * `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ（#369）。ここが持つのは進行タイマーのフレーム
 * （状態・名簿・お題）とコマンドだけである。
 *
 * ## 受け取った時刻の基準（`receivedAt`）
 *
 * ルーレットは回転ごと（`seq` ごと）に基準を決めるが、**進行タイマーは `agenda` フレームを受けるたびに
 * 取り直す。** フレームは送る時点で計った経過（`runElapsedMs` など）を運ぶので、受けた時刻と経過は
 * いつも新しい組で読む（古い基準に新しい経過を足すと二重に数える）。
 *
 * ## 表に戻ったときの取り直し
 *
 * 裏のタブは描画も通信も後回しにされる。`visibilitychange` で表に戻ったら `agenda.sync` を送り、
 * 最新の状態を取り直す（参加済みのときだけ。参加前に送ると `NOT_IN_ROOM` になる）。
 *
 * ## 送信キューとの付き合い方
 *
 * `SyncConnection` は確立前の送信をキューに溜め、再接続時に**`onReconnected` より先に**流す。
 * 切断中に押された操作は入り直しより先に届いて `NOT_IN_ROOM` になるので、画面は押させない。
 *
 * ## 操作の失敗の表示を下ろすとき（最終レビュー M-1）
 *
 * `agenda` フレームは他の人の操作でも届く。届くたびに下ろすと、自分の失敗の文が読む前に消える。
 * 下ろすのは **自分が次の操作を送ったあとの最初の `agenda` フレーム**（その操作が通った）と、
 * **いまのステップが変わったフレーム**（失敗の前提が変わった）だけ。送った操作が失敗で返ったら待ちを解く。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { takeawayPutCommand, type RoomCall, type RosterRoom } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { useToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import { roundsOf, type AgendaCommand, type AgendaView, type ExtendMinutes, type ParkedItem, type ScenarioInput } from '@tasuki/agenda-core';
import type { TopicState } from '@tasuki/topic-core';
import { parseAgendaRoomCall, parseAgendaTakeawayReceipt, parseAgendaWebMessage } from '../server-message';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function agendaSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'agenda');
}

/** 返事として届いたもの（盤の置き場か、失敗）。置き場の返事の待ちが読む（#942） */
export type AgendaReply =
  | { readonly type: 'agenda'; readonly parking: readonly ParkedItem[] }
  | { readonly type: 'error'; readonly code: string; readonly message: string };

export interface AgendaSync extends ToolRoomView<RoomCall> {
  /** 進行タイマーの状態（最初の `agenda` フレームまで null） */
  readonly agenda: AgendaView | null;
  /** 受け取った時刻の基準（`performance.now()`）。`agenda` フレームを受けるたびに更新する */
  readonly receivedAt: number;
  /** 名簿（最初の `roster` フレームまで null） */
  readonly roster: RosterRoom | null;
  /** いまのお題（最初の `topic` フレームまで null） */
  readonly topic: TopicState | null;
  /** シナリオを置き換える（始まる前だけ） */
  setScenario(input: ScenarioInput): void;
  start(): void;
  /** 次へ進む。`seq` は押した時点の進みの通番（#833）。通番が合わなければサーバーが何もしない */
  next(stepId: string, seq: number): void;
  /** 直前の進みを取り消す（#771）。`toId` は進んだ先のステップ（終了は null）・`seq` はその進みの通番。どちらかが合わなければサーバーが何もしない */
  undo(toId: string | null, seq: number): void;
  /** 済んだステップへ戻る（#771 の 2 切れ目）。`toId` は戻り先・`seq` は押した時点の進みの通番。通番が合わなければサーバーが何もしない */
  back(toId: string, seq: number): void;
  pause(): void;
  resume(): void;
  /** いまのステップを延長する（分は 1 / 3 / 5） */
  extend(stepId: string, minutes: ExtendMinutes): void;
  setSkipped(stepId: string, skipped: boolean): void;
  reset(): void;
  /** 「あとで話す」置き場に 1 件置く（#942） */
  park(text: string): void;
  unpark(id: string): void;
  /**
   * 届いた返事を **1 通ずつ**受け取る（返り値で外す）。描画の値では、1 度に届いた 2 通のうち先の 1 通と、
   * 同じ文の 2 度目の失敗が見えないため
   */
  watchReplies(listener: (reply: AgendaReply) => void): () => void;
}

export function useAgendaSync(roomCode: string): AgendaSync {
  // ビューと受け取った時刻は**組で持つ**（別々に更新すると、新しい状態なのに古い時刻を読む窓ができる）。
  const [agendaSlot, setAgendaSlot] = useState<{ view: AgendaView; receivedAt: number } | null>(null);
  const [roster, setRoster] = useState<RosterRoom | null>(null);
  const [topic, setTopic] = useState<TopicState | null>(null);
  const replyListenersRef = useRef(new Set<(reply: AgendaReply) => void>());
  const notify = (reply: AgendaReply): void => replyListenersRef.current.forEach((listener) => listener(reply));
  const watchReplies = useCallback((listener: (reply: AgendaReply) => void) => {
    replyListenersRef.current.add(listener);
    return () => void replyListenersRef.current.delete(listener);
  }, []);
  /** 自分の操作を送ってから、その返事（フレームか失敗）をまだ受けていない */
  const awaitingReplyRef = useRef(false);
  /** 最後に受けたフレームのいまのステップ（変わったら失敗の表示を下ろす） */
  const lastCurrentIdRef = useRef<string | null | undefined>(undefined);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: agendaSyncUrl,
    parseCall: parseAgendaRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseAgendaTakeawayReceipt },
    parse: parseAgendaWebMessage,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'agenda':
          // 毎フレーム基準を取り直す。失敗の表示は、自分の次の操作が通ったときと、いまのステップが変わったときだけ下ろす
          setAgendaSlot({ view: msg.state, receivedAt: performance.now() });
          if (awaitingReplyRef.current || lastCurrentIdRef.current !== msg.state.currentId) handlers.clearError();
          awaitingReplyRef.current = false;
          lastCurrentIdRef.current = msg.state.currentId;
          notify({ type: 'agenda', parking: msg.state.parking });
          return;
        case 'topic':
          setTopic(msg.state);
          return;
        case 'roster':
          setRoster(msg.room);
          return;
        case 'room.joined':
          handlers.joined(msg);
          return;
        case 'error':
          awaitingReplyRef.current = false;
          handlers.failed(msg.code, msg.message);
          notify({ type: 'error', code: msg.code, message: msg.message });
          return;
        default:
          return;
      }
    },
  });

  const { send, joined } = room;

  // 表に戻ったら状態を取り直す（裏のタブで止まった時計の分を、サーバーの経過で直す）。
  useEffect(() => {
    if (!joined) return;
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') send({ command: 'agenda.sync' } satisfies AgendaCommand);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [joined, send]);

  const actions = useMemo(() => {
    const sendCommand = (cmd: AgendaCommand): void => {
      awaitingReplyRef.current = true;
      send(cmd as unknown as Record<string, unknown>);
    };
    return {
      setScenario: (scenario: ScenarioInput) => sendCommand({ command: 'agenda.scenario.set', scenario: { title: scenario.title, steps: [...scenario.steps], ...(roundsOf(scenario) > 1 ? { rounds: scenario.rounds } : {}) } }),
      start: () => sendCommand({ command: 'agenda.start' }),
      next: (stepId: string, seq: number) => sendCommand({ command: 'agenda.next', stepId, seq }),
      undo: (toId: string | null, seq: number) => sendCommand({ command: 'agenda.undo', toId, seq }),
      back: (toId: string, seq: number) => sendCommand({ command: 'agenda.back', toId, seq }),
      pause: () => sendCommand({ command: 'agenda.pause' }),
      resume: () => sendCommand({ command: 'agenda.resume' }),
      extend: (stepId: string, minutes: ExtendMinutes) => sendCommand({ command: 'agenda.extend', stepId, minutes }),
      setSkipped: (stepId: string, skipped: boolean) => sendCommand({ command: 'agenda.skip', stepId, skipped }),
      reset: () => sendCommand({ command: 'agenda.reset' }),
      park: (text: string) => sendCommand({ command: 'agenda.parking.add', text }),
      unpark: (id: string) => sendCommand({ command: 'agenda.parking.remove', id }),
    };
  }, [send]);

  return useMemo(
    () => ({
      ...room,
      agenda: agendaSlot?.view ?? null,
      receivedAt: agendaSlot?.receivedAt ?? 0,
      roster,
      topic,
      watchReplies,
      ...actions,
    }),
    [room, agendaSlot, roster, topic, watchReplies, actions],
  );
}
