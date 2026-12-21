/**
 * あみだくじの上限（#735）。値の正本はここ。
 */

/** 縦線の本数の下限。1 本ではくじにならない。 */
export const MIN_LINES = 2;
/** 縦線の本数の上限（= 行き先の数・割り振る人の数のどちらの上限でもある）。 */
export const MAX_LINES = 30;
/** 1 回に割り振る人の数の上限。縦線の本数を超えて割り振る人はいられない。 */
export const MAX_MEMBERS_PER_ROUND = MAX_LINES;
/**
 * 用意の「外した人」の数の上限。**1 回の人数の上限（`MAX_MEMBERS_PER_ROUND`）ではなく、部屋にいられる人数に合わせる**。
 * 61 人以上の部屋では、30 人を外してもまだ 30 人を超える人が残るため、30 では絞れない。
 * 部屋ごとの人数の上限は無いので、同期サーバーの 1 プロセスの接続の上限の既定値（`MAX_CONNECTIONS` 400。`apps/tasuki-sync/src/config.ts`）に揃える。
 * 400 を超える人は 1 プロセスに居られない。配列は要素を調べる前にこの長さで落とす。
 */
export const MAX_EXCLUDED = 400;
/** `amida.draft` の通し番号の上限（送り手が 1 から数える。2^31 未満の整数） */
export const MAX_DRAFT_SEQ = 2_147_483_647;
/**
 * 用意に足せるゲスト（ルームにいない人）の数の上限。割り振る人の合計の上限（`MAX_MEMBERS_PER_ROUND`）に収める。
 * 参加者との合計が縦線の上限を超える用意は、始めるときに `AMIDA_TOO_MANY_LINES` で拒む。
 */
export const MAX_GUESTS = MAX_MEMBERS_PER_ROUND;
/**
 * ゲストの名前の長さの上限（UTF-16 の長さ）。参加者の表示名の上限（`@tasuki/room-core` の `MAX_DISPLAY_NAME`）と同じ値。
 * amida-core は room-core に依存しないので値を持ち、同期サーバーの試験が 2 つが一致していることを固定する。
 * 名前の正規化・空の判定・同名の判定は、同期サーバーが表示名の規約（`applyDisplayNameRule`・`conflictsWithExisting`）で行う。
 */
export const MAX_GUEST_NAME_LENGTH = 40;
/** ゲストの識別子の形（画面が作る）。`g-` で始まり、参加者の ID（UUID・`p_…`）と衝突しない。 */
export const GUEST_ID_PATTERN = /^g-[A-Za-z0-9_-]{1,16}$/;
/** 行き先の名前の長さの上限（前後の空白を落とした後の UTF-16 の長さ）。 */
export const MAX_DESTINATION_LENGTH = 40;
/** wire で受ける参加者の ID の長さの上限。巨大な文字列を検証の前に落とす。 */
export const MAX_MEMBER_ID_LENGTH = 64;
/** たどる演出の長さの下限と上限（ms）。正本の計算は `revealDurationMs`。 */
export const REVEAL_BASE_MS = 2000;
export const REVEAL_PER_LINE_MS = 200;
export const MAX_REVEAL_MS = 8000;
/** 用意の行の数の上限（全部消すは 0 行。1 行は回数 1 以上なので、行の数が縦線の数を超えることは無い）。 */
export const MAX_DRAFT_ROWS = MAX_LINES;
/** 1 行の回数の上限（列の上限を超える回数は送れない）。 */
export const MAX_ROW_COUNT = MAX_LINES;
/** 用意の行の識別子の形（画面が作る。React の key と、打っている欄の引き当てに使う）。 */
export const DRAFT_ROW_ID_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;
