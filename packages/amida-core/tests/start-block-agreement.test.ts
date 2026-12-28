/**
 * 「始められない理由」の、画面用（`startBlockOf`）とサーバー用（`start`）の突き合わせ（#856）。
 *
 * 2 つは別の関数で、片方だけを直すと「画面では押せるのにサーバーが拒む」（またはその逆）になる。
 * 1 つにまとめないのは、`start` が行の検めと人数の検めの間に顔ぶれの照合（`AMIDA_DRAFT_CHANGED`）を挟むため。
 * 理由が重なったときの順も見るので、行の種類・人数の境目の組み合わせを全部流す（乱数で選ばないので、毎回同じものを見る）。
 * `empty-name` と `name-too-long` はサーバーのコードが同じなので、この 2 つの間の順だけは見ない（変わるのは画面の文だけ）。
 */
import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  MAX_DESTINATION_LENGTH,
  MAX_LINES,
  start,
  startBlockOf,
  type AmidaErrorCode,
  type AmidaState,
  type StartBlock,
} from "../src/index.js";
import { alice, guestA, zero } from "./support.js";

/** 画面の理由と、サーバーが返すコードの対応。理由を足したら、型がここを書かせる */
const CODE_OF: Record<StartBlock, AmidaErrorCode> = {
  "no-destinations": "AMIDA_NO_DESTINATIONS",
  "empty-name": "AMIDA_INVALID_DESTINATION",
  "name-too-long": "AMIDA_INVALID_DESTINATION",
  "no-members": "AMIDA_NO_MEMBERS",
  "too-few": "AMIDA_TOO_FEW_LINES",
  "too-many": "AMIDA_TOO_MANY_LINES",
};

// 名前: 普通・空・空白だけ・上限ちょうど・上限を 1 つ超える・前後の空白を落とすと上限ちょうど
const NAMES = ["掃除", "", "  ", "あ".repeat(MAX_DESTINATION_LENGTH), "あ".repeat(MAX_DESTINATION_LENGTH + 1), ` ${"あ".repeat(MAX_DESTINATION_LENGTH)} `];
// 回数: 1・2（番号が付いて名前が伸びる）・本数の上限の前後（2 行の合計で 30 と 31 を作れる）
const COUNTS = [1, 2, MAX_LINES - 1, MAX_LINES];
const ROW_KINDS = NAMES.flatMap((name) => COUNTS.map((count) => ({ name, count })));
const ROW_LISTS = [[], ...ROW_KINDS.map((a) => [a]), ...ROW_KINDS.flatMap((a) => ROW_KINDS.map((b) => [a, b]))];
const ROOM_SIZES = [0, 1, 2, MAX_LINES, MAX_LINES + 1];
const GUEST_LISTS = [[], [guestA]];

describe("startBlockOf と start は、始められない理由が一致する", () => {
  it("行の種類と人数の境目のどの組でも、理由とコードが対応し、始められる時も一致する", () => {
    const seen = new Set<StartBlock | null>();
    const disagreements: string[] = [];
    for (const kinds of ROW_LISTS) {
      for (const roomSize of ROOM_SIZES) {
        for (const guests of GUEST_LISTS) {
          // Given: 共有の用意と、あみだを開いている人（1 人は外してあり、割り振る人に数えない）
          const rows = kinds.map((kind, i) => ({ id: `r${i}`, ...kind }));
          const room = Array.from({ length: roomSize }, (_, i) => ({ id: `p${i}`, name: `人${i}` }));
          const state: AmidaState = { ...INITIAL_AMIDA_STATE, draft: { ...INITIAL_AMIDA_STATE.draft, rows, guests, excluded: [alice.id] } };

          // When: 同じ用意を、画面用とサーバー用の両方で検める
          const block = startBlockOf(rows, roomSize + guests.length);
          const result = start(state, { rev: state.draft.rev, members: room.map((p) => p.id) }, { by: alice, present: [alice, ...room], random: zero, nowMs: 0 });

          // Then: 同じ答えになる
          seen.add(block);
          const expected = block === null ? null : CODE_OF[block];
          const actual = result.isErr() ? result.error.code : null;
          if (actual !== expected) disagreements.push(`${JSON.stringify(kinds)} 人数 ${roomSize}+${guests.length}: 画面 ${block} / サーバー ${actual}`);
        }
      }
    }
    expect(disagreements.slice(0, 5)).toEqual([]);
    // どの理由も、始められる場合も、1 度は通っている（空振りで緑にならない）
    expect([...seen].sort()).toEqual([...Object.keys(CODE_OF), null].sort());
  });
});
