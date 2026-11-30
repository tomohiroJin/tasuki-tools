/**
 * poker の入室の入口（`create-room` / `join-room` / `check-room`）。
 * #723 で `poker-handlers.ts` から分けた（**純粋な移動**。処理の順番・送るフレーム・エラーコードは変えていない）。
 *
 * 作法は `poker-commit-room-action.ts` と同じ —— 保管・配信・名簿の写しといった閉包の関数は
 * `poker-handlers.ts` の `makePokerHandlers` が 1 つだけ持ち、ここは deps として受け取る
 * （ここで作り直すと同じ関数が 2 つになり、片方だけが直る形になる）。
 *
 * 越境の遮断（合言葉の関門）と表示名の規約の経緯は `poker-handlers.ts` の冒頭にある。
 */
import { createRound, type ClientMessage, type ErrorCode } from '@tasuki/poker-core';
import { attachConnection, findParticipant, type Room as MembershipRoom } from '@tasuki/room-core';
import { findResumableParticipant } from './room-entry.js';
import type { WallClock } from '../ports/wall-clock.js';
import type { RoomStore } from '../ports/room-store.js';
import type { TokenStore } from './token-store.js';
import type { PokerBroadcaster } from '../ports/poker-broadcaster.js';
import type { IdGen } from '../ports/poker-id-gen.js';
import { applyDisplayNameRule, INVALID_DISPLAY_NAME_MESSAGE } from './display-name-rule.js';
import { TOOL_POKER } from './tool-id.js';
import type { PokerRateLimitGate } from './poker-rate-limit-gate.js';
import { POKER_ERROR_TEXT } from './poker-error-text.js';
import type { HandlerConnection, PokerRoomState } from './poker-handlers.js';

export interface PokerRoomEntryDeps {
  /** 名簿の保管（timer と同じインスタンス）。ここでは読むだけで、書くのは `completeJoin` の先の `commit`。 */
  store: Pick<RoomStore, 'get' | 'list'>;
  /** 復帰トークンの発行と照会（timer と同じインスタンス）。 */
  tokens: TokenStore;
  /** 新しいルームの接続レジストリを作り直すためだけに使う（attach は `completeJoin` が行う）。 */
  broadcaster: Pick<PokerBroadcaster, 'resetRoom'>;
  /** トークンだけが失われた参加者へ発行し直すためだけに使う（参加者 ID は `admit` が採る）。 */
  idGen: Pick<IdGen, 'token'>;
  /** 壁時計。名簿の `createdAt` に入れる。 */
  wallClock: WallClock;
  maxRooms: number;
  /** 入室失敗のレート制限のゲート（`poker-handlers.ts` が 1 度だけ包んだもの）。 */
  rateLimitGate: PokerRateLimitGate;
  /** 衝突しないルーム ID を採る（`poker-handlers.ts` の `generateRoomId`）。 */
  generateRoomId: () => string | undefined;
  /** エラー応答（`poker-handlers.ts` の `sendError`）。 */
  sendError: (ws: HandlerConnection, code: ErrorCode, message: string) => void;
  /** 接続を現在のルームから切り離す（`poker-handlers.ts` の `detachFromCurrentRoom`）。 */
  detachFromCurrentRoom: (ws: HandlerConnection) => void;
  /** 名簿とラウンドを 1 組で読む（`poker-handlers.ts` の `loadState`。ラウンドの遅延生成もそこ）。 */
  loadState: (roomId: string) => PokerRoomState | undefined;
  /** 合言葉の関門（`poker-handlers.ts` の `mayEnter`）。 */
  mayEnter: (room: MembershipRoom, roomId: string, token: string | undefined) => boolean;
  /** 名簿へ新しい参加者を足し、復帰トークンを発行する（`poker-handlers.ts` の `admit`）。 */
  admit: (
    room: MembershipRoom,
    connId: string,
    displayName: string,
  ) => { room: MembershipRoom; participantId: string; token: string };
  /** join 成功の完了処理（`poker-handlers.ts` の `completeJoin`。順序の不変条件はそこに書いてある）。 */
  completeJoin: (
    ws: HandlerConnection,
    state: PokerRoomState,
    participantId: string,
    token: string,
    persist?: boolean,
  ) => void;
}

/** 入室の入口 3 つ。`poker-handlers.ts` の `PokerHandlers` と `dispatch` へそのまま渡る。 */
export interface PokerRoomEntry {
  handleCreateRoom(
    ws: HandlerConnection,
    msg: Extract<ClientMessage, { type: 'create-room' }>,
  ): void;
  handleJoinRoom(ws: HandlerConnection, msg: Extract<ClientMessage, { type: 'join-room' }>): void;
  handleCheckRoom(ws: HandlerConnection, msg: Extract<ClientMessage, { type: 'check-room' }>): void;
}

export function createPokerRoomEntry({
  store,
  tokens,
  broadcaster,
  idGen,
  wallClock,
  maxRooms,
  rateLimitGate,
  generateRoomId,
  sendError,
  detachFromCurrentRoom,
  loadState,
  mayEnter,
  admit,
  completeJoin,
}: PokerRoomEntryDeps): PokerRoomEntry {
  function handleCreateRoom(
    ws: HandlerConnection,
    msg: Extract<ClientMessage, { type: 'create-room' }>,
  ): void {
    // ルーム数の上限（Issue #63）。**切り離しより先に判定する**。
    // 先に離脱させてしまうと、拒否されたときに元のルームから追い出されたままになる。
    // 上限が止めるのは新規作成だけで、既存ルームへの参加は妨げない。
    //
    // **#95 S4a で数える対象が「poker のルーム」から「名簿にあるルーム全部」に変わった**
    // （timer と同じ保管を見るため）。枠を決め直すのは越境の遮断と同じ段の仕事である。
    // 空いている ID が取れないときも同じく断る（#375）。**これも切り離しより先に引く**
    // （拒否で元のルームから追い出さないため）。
    const roomId = store.list().length >= maxRooms ? undefined : generateRoomId();
    if (roomId === undefined) {
      sendError(ws, 'server-busy', 'ルームの上限に達しています。しばらくしてからお試しください');
      return;
    }

    // すでに別ルームに参加中のソケット（二重送信・SPA 遷移）は先に切り離す
    detachFromCurrentRoom(ws);
    const name = applyDisplayNameRule(msg.name);
    if (name.isErr()) {
      sendError(ws, 'invalid-message', INVALID_DISPLAY_NAME_MESSAGE);
      return;
    }
    const empty: MembershipRoom = {
      code: roomId,
      createdAt: wallClock.now(),
      participants: [],
    };
    const admitted = admit(empty, ws.data.connId, name.value);
    // 新しいルームの接続レジストリは**作り直す**（旧 socketsByRoom.set(room.id, new Map())
    // の復元）。attach は既存の集合を再利用するため、これが無いと到達不能なルームに
    // 残った接続が同一 ID 再採番で別ルームの配信を受ける。
    //
    // **この 2 行（resetRoom → completeJoin の attach と commit）は分離してはならない。**
    // 間に await や別のハンドラへの復帰を挟むと、「保管にはあるのに接続レジストリには
    // 無い」ルームが外から観測されうるようになる。`handleJoinRoom` と `commitRoomAction`
    // が `!sockets` ガードを持たずに `store.get` の結果だけで進めるのは、この状態が
    // 同期区間に閉じていて誰にも観測できないことが根拠である。崩れると、配信先が空の
    // ままルームが更新されたり、join が room-not-found を返さずに素通りしたりする。
    //
    // **この不変条件は組み立てを create-sync-server.ts へ移しても変わらない。**
    // 2 行はこの関数の中に閉じたままであり、間に非同期の境界は無い。
    broadcaster.resetRoom(roomId);
    completeJoin(
      ws,
      { room: admitted.room, round: createRound() },
      admitted.participantId,
      admitted.token,
    );
  }

  function handleJoinRoom(
    ws: HandlerConnection,
    msg: Extract<ClientMessage, { type: 'join-room' }>,
  ): void {
    // **ルームを照会する前に判定する。** 逆順だと、残量が無いときに room-not-found が返り、
    // 攻撃者はトークンを消費せずにルーム ID の存在確認を続けられる。順序をゲートが
    // 型で強制している（`application/rate-limit-gate.ts`。渡す時計が単調でなければ
    // ならない理由もそこにある）。
    const rateLimit = rateLimitGate.begin(ws.data.rateKey);
    if (rateLimit.rejected) {
      sendError(ws, 'rate-limited', POKER_ERROR_TEXT.RATE_LIMITED);
      return;
    }

    // 名簿に無いルームは「無い」。ラウンドが無いだけのルームは**遅延生成で入れる**
    // （#95 S5b・D8。S5a までここに入口ごとの門があった）。
    const state = loadState(msg.roomId);
    // **合言葉の関門**（`../application/room-entry.ts`）。poker の wire には合言葉の項目が
    // 無いので、保護ルームへ新規に入ることはできない。**選択画面で合言葉を通った人は
    // 復帰の組を持っている**ので、そちらで入れる（timer の入口と同じ規律）。
    //
    // 応答（コード・文言）もレート制限の積算も、存在しないルームと**同一の 1 経路**を
    // 通す。分けて書くと、いつか片方だけが変わって列挙の手がかりになる（ADR 0011）。
    if (!state || !mayEnter(state.room, msg.roomId, msg.token)) {
      rateLimit.consumeOnMiss();
      sendError(ws, 'room-not-found', POKER_ERROR_TEXT.ROOM_NOT_FOUND);
      return;
    }

    // **既にこのルームに居る接続からの再送は冪等に扱う（#171）。切り離してはならない。**
    // かつては、自分がこのルーム唯一の接続だと下の detachFromCurrentRoom が接続数 0 の
    // 分岐に入ってルームを破棄し（旧 FR-014）、それでも joined を返していた。以後その接続は
    // 存在しないルームに attach されたままになり、vote / reveal / next-round は
    // commitRoomAction の store.get で落ちる（#171 の前は無応答。今は room-not-found を返す）。
    //
    // **#95 S4a で即時破棄そのものが無くなったが、この分岐は残す。** 破棄されなくなっても、
    // 切り離せば自分の presence が offline になり参加者 ID も付け替わる —— 再送のたびに
    // 別人として名簿へ積まれる。冪等であることは #171 とは独立に要る性質である。
    //
    // **token は見ない。** 既にこのルームに居る接続の identity はソケット側が正である
    // （画面が添えてくるのは自分自身の token なので、照合しても結果は変わらない）。
    // 別ソケットからの token 復帰（FR-013）はこの分岐に入らないので影響を受けない。
    const self =
      ws.data.roomId === msg.roomId && ws.data.participantId !== null
        ? findParticipant(state.room, ws.data.participantId)
        : undefined;
    if (self !== undefined) {
      // 返す token は**発行済みのものそのもの**である。新しく発行し直すと、画面が
      // localStorage に持っている token が黙って古くなる（再送のたびに変わる）。
      const issued = tokens.findResumeToken(msg.roomId, self.id);
      if (issued !== undefined) {
        completeJoin(ws, state, self.id, issued);
        return;
      }
      // トークンだけが失われている状態（作る経路は無い）。identity を失わせるより、
      // 発行し直して同じ参加者のまま続けるほうが利用者の損失が小さい。
      const token = idGen.token();
      tokens.issueResume(token, { participantId: self.id, roomCode: msg.roomId });
      completeJoin(ws, state, self.id, token);
      return;
    }

    // 参加先の存在を確認してから、参加中の別ルームを切り離す（二重送信・SPA 遷移対策）
    detachFromCurrentRoom(ws);

    // 以下の 2 つは、**detach が参加先のルームそのものを消した場合**への備えだった。
    //
    // ⚠ **S4a で構造的に到達しなくなった。** 旧 FR-014（接続数 0 での即時破棄）を撤去した
    // 結果、`detachFromCurrentRoom` はルームを保管から消さない（`poker-handlers.ts` のその関数の注記）。
    // 直前に存在を確認したルームは detach を跨いでも保管に残るので、`stillRegistered` は
    // **常に true**、`?? state` の右辺は**常に評価されない**。#165 の欠陥を作っていた
    // 即時破棄は、もう無い。
    //
    // **それでも残す。** S5 でツール状態の遅延生成が入ると、「ルームが保管に居ない瞬間」が
    // また現れて両方とも再び到達しうるためである（このガードを落とすと #165 の欠陥ごと
    // 戻ってくる）。当時の理由は次のとおり ——
    //
    // - stillRegistered: detach でレジストリから消えていたら **書き戻さない**。
    //   書き戻すと保管にだけルームが復活し、PokerBroadcaster 側に接続が無い
    //   「到達不能なルーム」が maxRooms の枠を永久に食い潰す（#165 レビューで発見）。
    // - `?? state` の読み直し: detach は切断者の presence 更新と、それによる自動公開で
    //   このルームを更新していることがある。読み直さずに detach 前のスナップショットを
    //   書き戻すと自動公開が消える（#165 レビューで発見）。
    const current = loadState(msg.roomId);
    const stillRegistered = current !== undefined;
    const live = current ?? state;

    // token 照合による同一参加者の復帰（FR-013）。一致すれば name は無視する。
    //
    // **判定は `../application/room-entry.ts` が持つ**（#95 S5b）。timer の入口と同じ
    // 関数を通す —— 2 つの入口で判定の形が違うと、片方だけが直る。
    const resumed = findResumableParticipant(tokens, live.room, msg.roomId, msg.token);
    if (resumed.kind === "resumed") {
      const existing = resumed.participant;
      const presented = resumed.resumeToken;
      // **接続を足す。前の接続を奪わない**（#95 S4b・D14）。
      // existing は `live.room` から引いた参加者なので Err にはならない（なっても名簿は変えない）。
      const room = attachConnection(live.room, existing.id, ws.data.connId, TOOL_POKER).unwrapOr(live.room);
      completeJoin(ws, { ...live, room }, existing.id, presented, stillRegistered);
      return;
    }

    const name = applyDisplayNameRule(msg.name);
    if (name.isErr()) {
      sendError(ws, 'invalid-message', INVALID_DISPLAY_NAME_MESSAGE);
      return;
    }
    const admitted = admit(live.room, ws.data.connId, name.value);
    completeJoin(
      ws,
      { ...live, room: admitted.room },
      admitted.participantId,
      admitted.token,
      stillRegistered,
    );
  }

  /**
   * ルームの生死だけを返す（#76 J-1）。
   *
   * **無いときだけ応える。** 生存を伝える新しいメッセージは足さない。
   * 画面は「参加フォームを出しておき、無いと分かったらエラー表示へ切り替える」形で、
   * 無音＝生きているとして扱えば足りるため。
   *
   * 読み取りだけなので `detachFromCurrentRoom` は呼ばない。呼ぶと、参加中の人が
   * 別の招待リンクの生死を尋ねただけで自分のルームから外れてしまう。
   *
   * **#103 で約束が 1 つ変わった。** レート制限に掛かると `rate-limited` を返すため、
   * 無音の意味は「生きている」から「生きている、または拒否された」になった。
   * 画面は参加フォームを出しておく作りなので、どちらでも待たせるだけで済む。
   */
  function handleCheckRoom(
    ws: HandlerConnection,
    msg: Extract<ClientMessage, { type: 'check-room' }>,
  ): void {
    // join と同じ順序（照会より前に判定）。ゲートが順序を持つ。
    const rateLimit = rateLimitGate.begin(ws.data.rateKey);
    if (rateLimit.rejected) {
      sendError(ws, 'rate-limited', POKER_ERROR_TEXT.RATE_LIMITED);
      return;
    }

    // **join と同じ関門を通す**（#95 S5b）。名簿の有無だけを答えると、この関数は
    // 「入れないルームが実在するか」を教える神託になる。
    //
    // ⚠ **ハブの照会（`check-room.ts` の `checkRoom`）は、これと逆に関門を通さない。**
    // ハブは合言葉を送れるので、保護ルームは「入れるルーム」である。あちらで関門を通すと
    // 合言葉を持つ正規の招待客に「存在しない」と答えることになる。**揃っていないのが正しい。**
    //
    // **ここではラウンドを作らない。** 読み取りだけの問い合わせで状態が生まれると、
    // 誰も入っていないルームに poker のラウンドが積み上がる。
    const room = store.get(msg.roomId);
    if (!room || !mayEnter(room, msg.roomId, undefined)) {
      rateLimit.consumeOnMiss();
      sendError(ws, 'room-not-found', POKER_ERROR_TEXT.ROOM_NOT_FOUND);
    }
  }

  return { handleCreateRoom, handleJoinRoom, handleCheckRoom };
}
