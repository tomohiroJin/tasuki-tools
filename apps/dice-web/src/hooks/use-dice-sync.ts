/**
 * ダイスの同期フック（#725）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、`dice` フレーム（受け手ごとの見え方）とコマンドだけ
 * - **見え方と受け取った時刻は組で持ち、`dice` フレームを受けるたびに取り直す。** フレームは送る時点の
 *   経過（`elapsedMs`）を運ぶので、古い基準に新しい時間を足さない
 * - ログのリセット（#909）の成功は、**送る時点で消えるはずだった振りが無いフレーム**で数える（`cleared`）。
 *   ほかの人の振りのフレームが先に届いても成功と数えず、失敗と入り直しで見張りを下ろす
 * - 操作の失敗の文は、**自分が次の操作を送ったあとの最初の `dice` フレーム**で下ろす
 *   （他の人の振りで届いたフレームで、読む前に消さない。checkin-web と同じ考え方）
 * - 切断中に押された操作は入り直しより先に届いて `NOT_IN_ROOM` になるので、画面は押させない（`joined` を見る）
 * - サーバーは「自分の振りが転がっている間の振り」（`DICE_STILL_ROLLING`）と「振りすぎ」（`RATE_LIMITED`）を
 *   エラーフレームで返す。文言はフレームの `message` を画面にそのまま出す
 */
import { useMemo, useRef, useState } from 'react';
import { DEFAULT_ROLL_POWER, type DiceCommand, type DiceView, type RollPower, type RollSpec } from '@tasuki/dice-core';
import { takeawayPutCommand, type RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { useToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import { wireRollName } from '../input/roll-name';
import { parseDiceRoomCall, parseDiceTakeawayReceipt, parseDiceWebMessage } from '../server-message';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function diceSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'dice');
}

export interface DiceSync extends ToolRoomView<RoomCall> {
  /** 自分に見えるダイスの状態（最初の `dice` フレームまで null） */
  readonly dice: DiceView | null;
  /** その状態を受け取った時刻（`performance.now()`）。`dice` フレームを受けるたびに更新する */
  readonly receivedAt: number;
  /** 振ってから返事（`dice` フレームか失敗）がまだ届いていない（「振る」を押させない） */
  readonly sending: boolean;
  /** 振る。`secret` が真なら伏せて振る。`power` は転がりの強さ（省略はふつう）。`name` は振ったパターンの名前 */
  roll(spec: RollSpec, secret: boolean, power?: RollPower, name?: string): void;
  /** 自分の伏せた振りを公開する（`dice.reveal`）。止まっていない振り・他人の振りはサーバーが拒む */
  reveal(rollId: string): void;
  /** ログをリセットする（`dice.clear`・全員分）。`ids` は消えるはずの振り（止まった振り） */
  clear(ids: readonly string[]): void;
  /** 自分のリセットが通った回数 */
  readonly cleared: number;
}

export function useDiceSync(roomCode: string): DiceSync {
  // 見え方と受け取った時刻は**組で持つ**（別々に更新すると、新しい見え方なのに古い時刻を読む窓ができる）。
  const [slot, setSlot] = useState<{ view: DiceView; receivedAt: number } | null>(null);
  /** 自分の操作を送ってから、その返事（フレームか失敗）をまだ受けていない */
  const awaitingReplyRef = useRef(false);
  /** 画面が見る「送信中」（二重押しを止める）。返事（dice フレーム・失敗）か入り直し（`room.joined`）で下りる */
  const [awaiting, setAwaiting] = useState(false);
  /** リセットを送ってから、消えたのをまだ見ていない振りの id */
  const clearingRef = useRef<readonly string[] | null>(null);
  const [cleared, setCleared] = useState(0);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: diceSyncUrl,
    parseCall: parseDiceRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseDiceTakeawayReceipt },
    parse: parseDiceWebMessage,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'dice':
          setSlot({ view: msg.state, receivedAt: performance.now() });
          // 失敗の表示は、自分の次の操作が通ったときだけ下ろす（他の人の振りで届いた分では下ろさない）
          if (awaitingReplyRef.current) handlers.clearError();
          awaitingReplyRef.current = false;
          setAwaiting(false);
          if (clearingRef.current !== null && !msg.state.rolls.some((r) => clearingRef.current?.includes(r.id))) {
            clearingRef.current = null;
            setCleared((n) => n + 1);
          }
          return;
        case 'room.joined':
          // 返事が来ないまま切れて入り直したら、送信中のまま固まらない（切断中に送った操作は届かない）
          clearingRef.current = null;
          awaitingReplyRef.current = false;
          setAwaiting(false);
          handlers.joined(msg);
          return;
        case 'error':
          clearingRef.current = null;
          awaitingReplyRef.current = false;
          setAwaiting(false);
          handlers.failed(msg.code, msg.message);
          return;
        default:
          return;
      }
    },
  });

  const { send } = room;

  const roll = useMemo(
    () =>
      (spec: RollSpec, secret: boolean, power?: RollPower, name?: string): void => {
        awaitingReplyRef.current = true;
        setAwaiting(true);
        const rollName = wireRollName(name);
        const command: DiceCommand = {
          command: 'dice.roll',
          terms: spec.terms.map((term) => ({ count: term.count, sides: term.sides, color: term.color })),
          modifier: spec.modifier,
          secret,
          // ふつうは載せない。古いサーバーは余計な項目を拒むので、短く押した振りは版が混ざっても通る
          ...(power === undefined || power === DEFAULT_ROLL_POWER ? {} : { power }),
          // 名前が無ければ載せない（同じく、名前の無い振りは版が混ざっても通る）
          ...(rollName === undefined ? {} : { name: rollName }),
        };
        send(command as unknown as Record<string, unknown>);
      },
    [send],
  );

  // 伏せた振りを公開する。送信中の扱いは `roll` と同じ（返事の `dice` フレームか失敗で下りる）
  const reveal = useMemo(
    () =>
      (rollId: string): void => {
        awaitingReplyRef.current = true;
        setAwaiting(true);
        const command: DiceCommand = { command: 'dice.reveal', rollId };
        send(command as unknown as Record<string, unknown>);
      },
    [send],
  );

  const clear = useMemo(
    () =>
      (ids: readonly string[]): void => {
        clearingRef.current = ids;
        awaitingReplyRef.current = true;
        setAwaiting(true);
        const command: DiceCommand = { command: 'dice.clear' };
        send(command as unknown as Record<string, unknown>);
      },
    [send],
  );

  return useMemo(
    () => ({
      ...room,
      dice: slot?.view ?? null,
      receivedAt: slot?.receivedAt ?? 0,
      sending: awaiting,
      roll,
      reveal,
      clear,
      cleared,
    }),
    [room, slot, roll, reveal, clear, cleared, awaiting],
  );
}
