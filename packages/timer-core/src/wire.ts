/**
 * wire の投影（クライアントへ送る形）。**ドメインの集約ではない。**
 *
 * #95 S4a で名簿は `@tasuki/room-core` が正本になった。ここにある `Participant` と
 * `Room` は、名簿と timer の状態をアプリケーション層で合成した結果の**形だけ**を表す
 * （`apps/tasuki-sync/src/application/timer-snapshot-dto.ts` が組む）。
 * サーバー側の timer の集約は `TimerState`（aggregate.ts）である。
 *
 * `poker-core` の `ParticipantView`（protocol.ts）と同じ整理で、名前を変えていないのは
 * **`apps/timer-web` の広い範囲がこの型名で受けている**ためである（改名は振る舞いと
 * 無関係な差分を撒く。広がりを見たいなら数えるより
 * `grep -rl 'Participant' apps/timer-web/src` を走らせること —— **件数はここに書かない。
 * 足すたびに腐る**）。
 *
 * **形を変えるのは wire 契約の変更として別途扱う。** S4a はここを変えないことを
 * 「振る舞いを変えていない」ことの証拠にしていた（`apps/timer-web` のテストを 1 行も
 * 書き換えずに通せた）。**S4b は利用者から見える変更の段なので、多接続模型が要求する
 * 分だけ変えた。**
 * **ここで言うのは型の話だけである。型から落としたもの**（`startedAt`（S4a）・
 * `connId`（S4b）・`config.members`（#294）・お題（#91 PR 3）など）は**このファイル末尾の
 * 注記に並べてある**（数はここに書かない。落とすたびに腐る）。**合成の例外**
 * （`participants` の並び・`driverEligible` の出し方・`presence` の導出）は
 * `apps/tasuki-sync/src/application/timer-snapshot-dto.ts` の台帳にある。
 */
import type {
  CompletionRecord,
  RoomPhase,
  ServerClock,
  TimerConfig,
} from "./aggregate.js";

/**
 * wire の設定。**サーバー側の {@link TimerConfig} と同じ形である**（#294）。
 *
 * かつてここには `members`（ローテーション順の表示名）が足されていた。読み手は
 * #276 で席（{@link Seat}）へ移り、残っていた 2 つの流用も #294 で畳んだので、
 * **wire だけにある項目は 1 つも無くなった**。
 *
 * 別名を残してあるのは、**`apps/timer-web` と `apps/tasuki-sync` の広い範囲が
 * この型名で「wire の設定」を受けている**ためである（改名は振る舞いと無関係な
 * 差分を撒く。このファイル冒頭の `Participant` と同じ判断）。
 */
export type SessionConfig = TimerConfig;

/** 参加者（wire）。名簿の 1 人か、ローテーション上の代理のいずれか。 */
export interface Participant {
  participantId: string;
  displayName: string;
  presence: "online" | "idle" | "offline";
  joinedAt: number;
  /** Web 非接続の代理参加者か（v2追加。既定 false 相当） */
  isPlaceholder?: boolean;
  /** ドライバーローテーション対象か（v2追加。既定 true 相当） */
  driverEligible?: boolean;
}

/** 席が飛ばされる理由。null は「番が回る」。優先順位は stood-down が先（#276 D3）。 */
export type SeatSkipReason = "stood-down" | "away" | "disconnected";

/**
 * 交代の輪の席 1 つ（#276 D2）。
 *
 * `rotation` と**同じ順・同じ長さ**で、同じ場所（`buildTimerSnapshotRoom`）が両方を組む。
 * `id` を自分で持つので、画面は添字ではなく識別子で照合できる ——
 * `config.members` の「長さが一致するときだけ添字で引く」という応急処置（S5c）は
 * 輪の表示から外れる。
 *
 * `displayName` は**絞っていない名簿**から引く。`participants` は timer の在席者に
 * 絞られているため（R5 / R6）、離席した人の名前はそこからは引けない。
 */
export interface Seat {
  id: string;
  displayName: string;
  /** Web 非接続の代理か（`Participant.isPlaceholder` と同じ意味） */
  isProxy: boolean;
  skipReason: SeatSkipReason | null;
}

/** ルーム全体（wire） */
export interface Room {
  code: string;
  createdAt: number;
  config: SessionConfig;
  session: {
    /** ローテーション順の識別子（代理は自分の ID） */
    rotation: string[];
    currentIndex: number;
    isPaused: boolean;
    driverCounts: number[];
    totalSwitches: number;
    /** 席ごとの表示名と「番が回らない理由」（#276 D2）。rotation と同じ順・同じ長さ。 */
    seats: Seat[];
    /**
     * 次の交代で**実際に**ドライバーになる席の添字（#276 D6）。
     *
     * 輪が空、または全席が不適格なら `null`（サーバーは現状維持へ縮退する・R15）。
     * 画面はこれを使うこと。`(currentIndex + 1) % len` は飛ばされる席を数に入れるので
     * サーバーの決定と食い違う。
     */
    nextIndex: number | null;
    /**
     * 直前に**実際に**運転した人の席の添字（#374）。ナビ（⑦）はこの人を指す。
     *
     * 輪の上の 1 つ前の席ではない —— 交代は飛ばされる席を飛ばし、強制指名は輪のどこへでも飛ぶ。
     * 集約は識別子で持ち（`SessionState.previousDriverId`）、snapshot を組むときに
     * いまの輪の添字へ写す。交代がまだ無い・その人が輪から外れた・いまの運転者と同じ席なら `null`。
     *
     * **任意項目である**（`seats` / `nextIndex` と違う）。`deploy.sh timer` は画面を先に配るので、
     * 「新しい画面 × 旧サーバー」の窓では項目が来ない。必須にするとその間 snapshot 全体が
     * 捨てられる。無いときの画面はナビを出さない（分からない、と同じ扱い）。
     */
    previousDriverIndex?: number | null;
    /**
     * 休憩の状態（#402）。`since` は休憩中なら始めた時刻、そうでなければ `null`。
     * `suggestedAtSwitches` は休憩を勧めた交代の回数、`suggestedAtElapsedMs` は勧めた時点の稼働の累計。
     * 帯は両方が今の値（`totalSwitches`・`clock.accumulatedElapsedMs`）と一致する間だけ出る。現状維持の交代は
     * 回数を増やさないが累計は確定するので、累計も見ないと帯が消えない（PR #416 の再レビュー）。
     * `suggestedAtElapsedMs` は後から足したので**それ自体も任意**。無ければ画面は帯を出さない。
     *
     * **任意項目である**（`previousDriverIndex` と同じ判断）。画面が先に配られる窓で旧サーバーの
     * snapshot を捨てないため。無いときの画面は休憩中でないとみなす。
     */
    break?: { since: number | null; suggestedAtSwitches: number | null; suggestedAtElapsedMs?: number | null };
    /**
     * エージェント待ち（#938）。`since` は待っている間だけ始めた時刻、そうでなければ `null`。
     * `count`・`totalMs` は終えた待ちの回数と合計（待っている最中の分は含まない）。
     * **任意項目**（古いサーバーの snapshot には無い。無いときの画面は、待ちの操作も表示も出さない）。
     */
    agentWait?: { since: number | null; count: number; totalMs: number };
    /**
     * 延長のルールの回数（#742）。`usedThisTurn`・`secondsThisTurn` はいまの番で足した回数・秒、
     * `totalCount`・`totalSeconds` は会の合計。方針は `config.extension`、過ぎた時間は `clock.overtimeSecondsAtAnchor`。
     *
     * **任意項目である**（`break` と同じ判断）。画面が先に配られる窓で旧サーバーの snapshot を捨てないため。
     * 無いときの画面は、ルールの欄も時間を足す操作も出さない。
     */
    extension?: { usedThisTurn: number; secondsThisTurn: number; totalCount: number; totalSeconds: number };
  };
  clock: ServerClock;
  phase: RoomPhase;
  participants: Participant[];
  sessionRecords: CompletionRecord[];
  handoffNote: string;
  /**
   * #402 で状態は集約の `session.break` へ移った。この項目は `session.break.since !== null`
   * から導いて載せる。古い画面の `RoomSchema` が必須で読むので、wire からは消さない。
   */
  onBreak: boolean;
}

// ⚠ かつてここには `connId`（在席中の接続 1 本）があった。**#95 S4b で落とした。**
// 名簿の参加者が接続を複数持てるようになり（D14）、「接続 1 本」という形そのものが
// 嘘になったためである。**製品コードの読み手は S4a 時点で 0 件**で、
// `apps/timer-web` のテストの造作にだけ現れていた（サーバー側で配信の宛先を引く
// 唯一の読み手は `create-sync-server.ts` の `broadcastSnapshot` だったが、
// これは名簿を引く形へ揃えた）。`RoomSchema` は非 strict の `v.object` なので、
// この項目を載せた古い snapshot のパースは今までどおり通る。
//
// ⚠ かつてここには `startedAt`（初めてセッションが開始された時刻）があった。
// 役割の廃止（#95 S3）で読み手が 0 件になり、S4a で `TimerState` から値ごと消えた。
// 書き手も読み手も無い任意項目を型と `RoomSchema` に残しても、**宣言の側にだけ生き残る
// 記号**になるだけなので落とした。`RoomSchema` は非 strict の `v.object` なので、
// この項目を載せた古い snapshot のパースは今までどおり通る。
//
// ⚠ かつて `SessionConfig` には `members`（ローテーション順の表示名）があった。
// **#294 で落とした。** 本来の読み手だった輪の表示は #276 で `session.seats` へ移り、
// 残っていた 2 つ（自分の名前が引けないときの縮退・完成記録の表示名）は、どちらも
// 「輪の順の表示名」を別の用途へ流用していただけだった。**席は識別子を持つ**ので、
// 添字でしか対応が付かないこの配列を置いておく理由が無くなった。
// `RoomSchema` は非 strict の `v.object` なので、この項目を載せた古い snapshot の
// パースは今までどおり通る（`deploy.sh timer` は画面を先に配るため、
// 「新しい画面 × 旧サーバー」の窓でこれが効く）。
//
// ⚠ かつて `Room` には timer のお題（`problem`・`problemMode`・`aiUnlocked`・
// `problemGeneration`）が、`Participant` には AI の鍵を持つかの印が、`SessionConfig` には
// お題の設定（`language`・`difficulty`・お題機能を使うかの切り替え）があった。
// **#91 PR 3 で落とした。** お題はルームの共有資産になり、`topic` フレームで配られる
// （`@tasuki/topic-core`）。timer の snapshot はお題を運ばない。
// `RoomSchema` は非 strict の `v.object` なので、**これらを載せた古い snapshot の
// パースは今までどおり通る**（窓 2 = 新しい画面 × 旧いサーバー。`deploy.sh timer` は
// 画面を先に配るため、この窓は順序では避けられない）。載っていた値は出力に残らず、
// 新しい画面はそれを読まない。
//
// ⚠ かつて `SessionConfig` には `breakEveryRotations`（何周ごとに休憩を知らせるか）があった。
// **#402 で落とした。** 休憩の設定は `break`（方針の種類と値）へ置き換わり、同じ数値の意味を
// 変えるのではなく名前ごと改めた。ルームの設定はサーバーのメモリにしか無く、配布でルームが
// 消えるので旧値の引き継ぎは要らない。`RoomSchema` は非 strict の `v.object` なので、
// この項目を載せた古い snapshot のパースは今までどおり通る（載っていた値は出力に残らない）。
