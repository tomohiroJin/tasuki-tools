/**
 * このサーバーが載せているツールの識別子（#95 S4b）。
 *
 * **綴りの正本はここ 1 つである。** `@tasuki/room-core` は `ToolId` を不透明な文字列
 * として扱い（設計正本 §5.1）、どのツールが実在するかを知らない。知っているのは
 * 合成ルートであるこのアプリだけなので、リテラルをここへ集める。
 *
 * **道具の列挙もここの一覧（`TOOL_IDS`）から導く。** `Protocol`（`adapters/ws/connection-gate.ts`）と
 * `TOPIC_RECIPIENT_TOOLS` は一覧に自動で追従する。ログの語彙 `PROTOCOL_LOG_NAMES` は手で 1 行足すが、
 * 鍵の網羅を型（`Record<AcceptedProtocol, …>`）が要求するので、足し忘れは型検査が落とす。
 * このアプリの中で道具を足すときに手で足す場所は、生テキストを受ける道具なら `adapters/ws/raw-tools.ts` の docstring に手順（7 つ）で書いてある
 * （`RawToolFrames`・`RAW_BROADCAST`・`log/vocabulary.ts`・`assembly/<道具>.ts`・`create-sync-server.ts` の `ToolParts` ほか・監査の `parts`）。
 * メッセージ層の入口の流れ（境界の検め・`room.join`・ほかのハブの言葉の拒否）は `tool-message-handler.ts` の 1 つを呼び、道具ごとに写さない（#723）。
 * 足し忘れの多くは型検査が落とす。アプリの外では、玄関（`apps/landing/src/tools.ts` の `TOOLS` と
 * そのテストの置き場の表）・E2E の手で書く表（道具ごとの目印と手順。公開パスの並びはこの一覧から導く）を別に足す。
 *
 * **監査の走査対象は、この一覧から導く**（`scripts/lib/tools.mjs`・#856）。`apps/<id>-web` と `packages/<id>-core` は
 * 監査に書き足さなくてよく、一覧とパッケージの片方だけがあると監査が赤になる。監査に手で足すのは、人が決めて書く表だけ
 * （依存の許可・ドメインエラー型・端末 I/O のファイル・組み立ての `parts`。`docs/guides/checks.md` の「新しい道具を足すとき」）。
 * 読み取りは字で行うので、`TOOL_*` の宣言は `export const TOOL_X = "x";` の形、一覧は `export const TOOL_IDS = [ … ] as const;` の形を
 * 保つ（形が違うと監査がエラーで止まる）。`TOOL_*` という名前は、道具と `TOOL_HUB`・`TOOL_IDS` のほかには使わない。
 *
 * **一覧に足した道具は、お題の配信先（`TOPIC_RECIPIENT_TOOLS`）に自動で入る。** つまりその道具の web には
 * `type: "topic"` のフレームが届くので、web 側は `@tasuki/topic-core` の `TopicFrameSchema` を自分のスキーマより
 * 先に見分けなければならない（#209・#212。契約に合わないフレームを「捨てた」と利用者へ通知する道具がある）。
 *
 * ## 誰がこの値を決めるのか
 *
 * **接続 URL のクエリ（`?tool=`）が宣言そのものである**（設計正本 D14 の S4b 追記・
 * #95 S5c で経路からクエリへ移った）。`adapters/ws/connection-gate.ts` の
 * `protocolFromRequestUrl` が読み、poker と timer を振り分ける（`ws.data.protocol`）。
 * したがって timer のハンドラへ届いた接続は定義上 timer の接続であり、各入口は
 * 定数を渡すだけでよい。**wire には `tool` を載せない** ——
 * 載せるとクライアントが入口と矛盾する値を送れるようになり、突き合わせの検査が
 * 新たに要る（poker の入口から `"timer"` を宣言されたら在席が嘘になる）。
 *
 * ハブ（`tool: null`）は選択画面に居る接続で、S5a（#247）から実際に使われている。
 *
 * ## 同じ綴りが wire にも載る
 *
 * 「載せない」のは**接続がどのツールかの宣言**であって、値そのものではない。
 * 在席の欄 `roster.tools`（`packages/room-core/src/wire.ts` の `RosterParticipant`）は
 * この綴りをそのままクライアントへ運ぶ。**したがってここを改名すると wire 互換が壊れる。**
 * 接続 URL のクエリ（`?tool=`）も同じ綴りなので、古いクライアントは繋がらなくなる。
 *
 * **ツール状態の遅延生成もこの値で決まる**（#95 S5b）。`join-room.ts` は
 * `TOOL_TIMER` の接続に対してだけ timer の状態を作る —— ハブの接続が作ってしまうと、
 * 誰も timer を開いていないルームにタイマーが生まれる。
 */

import type { ToolId } from "@tasuki/room-core";

/** timer（モブタイマー）の入口から来た接続。 */
export const TOOL_TIMER = "timer";

/** poker（見積もり）の入口から来た接続。 */
export const TOOL_POKER = "poker";

/** お題ツールの入口から来た接続（#91）。 */
export const TOOL_TOPIC = "topic";

/** ルーレットの入口から来た接続（#94）。 */
export const TOOL_ROULETTE = "roulette";

/** 進行タイマーの入口から来た接続（#429）。 */
export const TOOL_AGENDA = "agenda";

/** チェックイン（Check-in Cards）の入口から来た接続（#406）。 */
export const TOOL_CHECKIN = "checkin";

/** うちわけ（作業の内訳の記録）の入口から来た接続（#476）。 */
export const TOOL_TRACK = "track";

/** ダイス（ルームの全員が同じ出目を見る）の入口から来た接続（#725）。 */
export const TOOL_DICE = "dice";

/** 投票（Quick Vote・その場で問いを立てて票を集める）の入口から来た接続（#573）。 */
export const TOOL_VOTE = "vote";

/** あみだくじ（当番を決める）の入口から来た接続（#735）。 */
export const TOOL_AMIDA = "amida";

/** メモ（全員で同時に取るメモ）の入口から来た接続（#956）。 */
export const TOOL_MEMO = "memo";

/**
 * ハブの接続が宣言するツール。**どれでもない**（設計正本 D14・S5a の裁定）。
 *
 * 綴りの正本をここに置いているのと同じ理由で名前を与える —— 生の `null` が配線のあちこちに
 * 散ると、「宣言し忘れ」と「ハブである」の区別がつかない。#366 で `hub-handlers.ts` から移した
 * （`topic-broadcast.ts` がハンドラから取っていて、アプリケーション層の中で向きが逆だった）。
 */
export const TOOL_HUB: ToolId | null = null;

/** このサーバーが載せている道具の一覧。綴りの正本。道具を足すときは定数とこの配列に足す。 */
export const TOOL_IDS = [TOOL_TIMER, TOOL_POKER, TOOL_TOPIC, TOOL_ROULETTE, TOOL_AGENDA, TOOL_CHECKIN, TOOL_TRACK, TOOL_DICE, TOOL_VOTE, TOOL_AMIDA, TOOL_MEMO] as const;

/** 一覧にある道具の識別子（リテラルの共用体）。`ToolId`（room-core・不透明な string）の部分型。 */
export type KnownToolId = (typeof TOOL_IDS)[number];

/**
 * 受け口の表の鍵になる、受理するプロトコル（一覧の道具と、宣言なしのハブ `"hub"`。#592）。
 * `adapters/ws/connection-gate.ts` の `Protocol` から `"unknown"`（許可リストに無い）を除いたもの。
 * ログの語彙（`log/vocabulary.ts`）が鍵の網羅に使うので、application（内側）のここに置く
 * （application が adapters を読む逆向きを避ける）。`connection-gate.ts` が再 export する。
 */
export type AcceptedProtocol = KnownToolId | "hub";

/** 文字列が一覧の道具か（`?tool=` の許可リスト）。大文字小文字を区別する。 */
export function isKnownToolId(value: string): value is KnownToolId {
  return TOOL_IDS.some((id) => id === value);
}
