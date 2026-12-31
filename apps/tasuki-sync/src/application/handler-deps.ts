/**
 * `makeHandlers`（`handlers.ts`）が受け取る依存の型（#723 で `handlers.ts` から分けた。純粋な移動）。
 *
 * 型だけを持つ。組み立てと処理は `handlers.ts` にあり、そこから同じ名前で再 export している
 * （外から見える名前は変えていない）。注記の「下の `rateLimitGate`」は `handlers.ts` の
 * `makeHandlers` の中のものを指す。
 */
import type { RateLimiter } from "@tasuki/rate-limit";
import type { WallClock } from "../ports/wall-clock.js";
import type { Broadcaster } from "../ports/broadcaster.js";
import type { RoomStore } from "../ports/room-store.js";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RandomSource } from "../ports/random-source.js";
import type { TimerStore } from "../ports/timer-store.js";
import type { RoomCodeGen } from "../ports/code-gen.js";
import type { Scheduler } from "./schedule.js";
import type { HubBroadcaster } from "../ports/hub-broadcaster.js";
import type { RoomNoteHandlers } from "./room-note-handlers.js";
import type { TopicBroadcaster } from "./topic-broadcast.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { TopicState } from "@tasuki/topic-core";
import type { TokenStore } from "./token-store.js";

export interface HandlerDeps {
  /** 名簿（`@tasuki/room-core` の `Room`）の保管。 */
  store: RoomStore;
  /** レート制限の時刻を読む単調時計（#367。参加の判定へ渡す） */
  monotonicClock: MonotonicClock;
  /** `member.shuffle` の順列と、ランダム交代（#660）の引く順を作る乱数（#367） */
  random: Pick<RandomSource, "randomInt">;
  /** timer の状態（`TimerState`）の保管。名簿とは `code` で対になる（#95 S4a）。 */
  timers: TimerStore;
  clock: WallClock;
  broadcaster: Broadcaster;
  codeGen: RoomCodeGen;
  /** サーバー権威タイマー（省略時は自動交代をスケジュールしない＝テスト用） */
  scheduler?: Scheduler | undefined;
  /**
   * サーバー全体のルーム数上限（DoS 緩和用）。**名簿の件数を数えるので timer と poker で
   * 共通の枠である**（#95 S4a）。
   *
   * **必須にしてある。** 理由は {@link HandlerDeps.tokens} と同じ ——
   * 既定値を持たせると、本番（`create-sync-server.ts`）の配線から外しても
   * `tsc --noEmit` が通り、実効上限が `config.ts` の値と黙って食い違う。
   * 必須なら型検査が漏れを検出する。テスト側の既定は
   * `test/support/room-builder.ts` の `TEST_MAX_ROOMS` が 1 箇所で持つ。
   */
  maxRooms: number;
  /**
   * 復帰トークンとパスフレーズの保管（`token-store.ts`）。
   *
   * **#95 S4a で poker と同じインスタンスを注入する形になった。** poker の復帰トークンも
   * ここへ寄ったので、`destroyRoom` / `releaseRoom` が 1 回でどちらのトークンも解放できる。
   *
   * **必須にしてある。** 理由は {@link HandlerDeps.destroyRoom} と同じ ——
   * 既定で `createTokenStore()` を作ると、本番（`create-sync-server.ts`）が注入を
   * 忘れても全テストが緑のまま、timer と poker のトークンが**別々の保管へ静かに分かれる**。
   * 必須なら `tsc --noEmit` が漏れを検出する。テスト側の既定は
   * `test/support/room-builder.ts` の `makeTestHandlers` が 1 箇所で持つ。
   */
  tokens: TokenStore;
  /**
   * 入室失敗のレート制限の**バケツ**（#103・#95 S4a）。
   * **timer と poker で同じ 1 個を共有する**（`create-sync-server.ts` が 1 度だけ作る）。
   *
   * ★ **共有は 2 段ある。取り違えないこと。**
   *
   * - **バケツは配線が 1 個作る**（このプロパティ）。**入口をまたぐ共有
   *   （timer ↔ poker）だけが構造から出て、テストが受け持つようになった** ——
   *   実 WS で 3 経路をまたぐ `test/live-ws.rate-limit.test.ts` の「1 IP 1 バケツ」である
   * - **ゲートは `makeHandlers` がそのバケツを 1 度だけ包む**（下の `rateLimitGate`）。
   *   **timer の `room.join`・ハブの参加・お題の参加と `ai.unlock` は、この 1 個のゲートを通す**
   *   （返り値の `rateLimitGate` を配線がハブとお題の入口へ渡す）。
   *   **poker の入口は通らない** —— `poker-handlers.ts` は同じバケツの上に自分のゲートを包む
   *   （接続の鍵を `ws.data.rateKey` から直接読むので、`connId → 鍵` の対応を要らない）。
   *   共有しているのはバケツであってゲートではない
   *
   * **必須にしてある**（理由は {@link HandlerDeps.tokens} と同じ）。
   * 既定を持たせると、注入を忘れた瞬間に 1 IP あたりの実効予算が黙って 2 倍になる。
   */
  rateLimiter: RateLimiter;
  /**
   * 選択画面（ハブ）への配信（#95 S5a）。
   *
   * **必須にしてある**（理由は {@link HandlerDeps.tokens} と同じ）。既定を持たせると、
   * 注入を忘れた瞬間に名簿の更新が選択画面へ届かなくなり、しかも timer は正しく動くので
   * 誰も気づかない。
   */
  hub: HubBroadcaster;
  /**
   * ルームごと破棄する経路（Issue #79）。在室者が 0 人になる退出で使う。
   *
   * 本番（`create-sync-server.ts`）は `PresenceManager` の不在タイマー解放まで含む
   * 完全な破棄経路を注入し、**アイドル回収（TTL）と同じ関数インスタンス**を共有する。
   *
   * **必須にしてある。** 以前は「省略時は presence 抜きの既定値」にしていたが、それだと
   * 本番の配線から注入を外しても全テストが緑のままだった（既定値が代わりに動き、
   * 不在タイマーの解放だけが静かに失われる）。必須にすると `tsc --noEmit` が
   * `create-sync-server.ts` の漏れを検出する。
   *
   * **かつてこの対処は「テストが型検査の対象外である」ことに依存していた**
   * （`tsconfig.json` の `include` が `["src/**\/*"]` だった）。#173 でテストを
   * 射程へ入れた（`include` は `["src", "test"]`）ので、その依存はもう無い。
   * 申し送りどおり、**テスト側は既定を 1 箇所で受け取る** ——
   * `test/support/room-builder.ts` の `makeTestHandlers` が、ここと同じ store / timers /
   * rounds / presence の上に組んだ**本物の `createRoomDestroyer`** を既定にしている
   * （#95 S4a まではそこも「呼ばれたら throw する偽物」だった）。
   *
   * ⚠ **optional へ戻してはならない。** 戻すと本番の配線から注入を外しても
   * 既定値が代わりに動き、上に書いた後退がそのまま再現する。
   * 実測（#173）: `create-sync-server.ts` から注入を外すと `TS2345` で落ちる。
   */
  destroyRoom: (roomCode: string) => void;
  /**
   * 名簿から人が消えたときに、その人の poker の票を捨てる（R8・#95 S5b）。
   *
   * **timer の文脈から poker の保管を触らない。** 配線（`create-sync-server.ts`）が
   * poker のメッセージ層（`poker-handlers.ts` の `handleParticipantRemoved`）へ繋ぐ。
   * 退出は**ルームの出来事**であって timer の出来事ではないので、片方の文脈が
   * もう片方の状態を知らないまま伝えられる形にしてある。
   *
   * ⚠ **optional へ戻してはならない**（理由は {@link HandlerDeps.destroyRoom} と同じ）。
   * 既定値が代わりに動くと、名簿に居ない人の票が公開時の集計へ混ざる。
   */
  discardPokerVote: (roomCode: string, participantId: string) => void;
  /**
   * いまのお題を参加・復帰した本人へ 1 通送る（#91・E4）。
   *
   * **必須にしてある**（理由は {@link HandlerDeps.tokens} と同じ）。既定を持たせると、
   * 注入を忘れた瞬間に timer で入った人にだけお題が出なくなり、しかもハブと
   * お題ツールでは正しく出るので誰も気づかない。
   */
  topicBroadcaster: Pick<TopicBroadcaster, "sendCurrent">;
  /** いまの「いまどこ」のメモを参加・作成した本人へ 1 通送る（#941）。必須（`topicBroadcaster` と同じ理由）。 */
  roomNote: Pick<RoomNoteHandlers, "sendCurrent">;
  /**
   * お題の状態の保管（#91）。**完成記録にタイトルを写すためだけに読む**（spec T9）。
   * timer の文脈はお題を変えない（T4）ので `get` だけに絞る。
   */
  topics: Pick<RoomStateStore<TopicState>, "get">;
}
