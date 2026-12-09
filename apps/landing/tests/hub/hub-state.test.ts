/**
 * 選択画面・参加・作成の分岐（#95 S5a・設計正本 §5.7）。
 *
 * 判定を純粋関数に切り出しておく（`docs/adr/0015` MUST 1）。画面側に書くと、
 * 状態の組み合わせを確かめるのに毎回レンダリングが要る。
 */
import { describe, it, expect } from 'vitest';
import { screenFor } from '../../src/hub/hub-state.js';

describe('画面の決め方', () => {
  it('Given ルームコードが無い / When 画面を決める / Then 作成になる', () => {
    expect(screenFor({ code: null, joined: false, resuming: false, gone: false, departed: false })).toBe('create');
  });

  it('Given ルームコードがあり未参加 / When 画面を決める / Then 参加になる', () => {
    expect(screenFor({ code: '朝会モブ-a1b2', joined: false, resuming: false, gone: false, departed: false })).toBe(
      'join',
    );
  });

  it('Given ルームコードがあり参加済み / When 画面を決める / Then 選択画面になる', () => {
    expect(screenFor({ code: '朝会モブ-a1b2', joined: true, resuming: false, gone: false, departed: false })).toBe(
      'choice',
    );
  });

  it('Given ルームコードが無いのに参加済み / When 画面を決める / Then 作成になる', () => {
    // 参加用 URL から room を消した状態。**選択画面を出さない** ——
    // どのルームを映すか決まらないので、入口へ戻す
    expect(screenFor({ code: null, joined: true, resuming: false, gone: false, departed: false })).toBe('create');
  });
});

/**
 * 「まだ分からない」を「名乗ってもらう」と混同しない（#95 S5c 追補）。
 *
 * ツールから `/?room=CODE` で戻ってきた人は、**接続して復帰の返事が来るまで
 * `joined` が false** である。そこを「未参加」と読むと、既に参加している人に
 * 「◯◯ に参加します／あなたの名前」を一瞬見せてしまう。
 */
describe('復帰を試している間', () => {
  it('Given 復帰の返事待ち / When 画面を決める / Then 名乗る画面にはしない', () => {
    expect(screenFor({ code: '朝会モブ-a1b2', joined: false, resuming: true, gone: false, departed: false })).toBe(
      'resuming',
    );
  });

  it('Given 復帰できた / When 画面を決める / Then 選択画面になる', () => {
    // 返事が来た時点で resuming は降りるが、行き違っても選択画面が勝つ
    expect(screenFor({ code: '朝会モブ-a1b2', joined: true, resuming: true, gone: false, departed: false })).toBe(
      'choice',
    );
  });

  it('Given 復帰を試していない（端末に同一性が無い）/ When 画面を決める / Then 名乗る画面になる', () => {
    // ⚠ この 1 本が無いと「常に名乗らせない」実装でも緑になる
    expect(screenFor({ code: '朝会モブ-a1b2', joined: false, resuming: false, gone: false, departed: false })).toBe(
      'join',
    );
  });

  it('Given ルームコードが無いのに復帰中 / When 画面を決める / Then 作成になる', () => {
    // どのルームを映すか決まらない以上、待つ対象も無い
    expect(screenFor({ code: null, joined: false, resuming: true, gone: false, departed: false })).toBe('create');
  });
});

/**
 * 見つからないルームの参加用 URL（#274）。
 *
 * **名乗りフォームを出さない。** 出すと、送信して初めて不在が分かる。
 */
describe('ルームが見つからないとき', () => {
  it('Given 未参加で見つからない / When 画面を決める / Then 不在の画面になる', () => {
    expect(screenFor({ code: '朝会モブ-a1b2', joined: false, resuming: false, gone: true, departed: false })).toBe(
      'gone',
    );
  });

  it('Given 復帰の返事待ちのまま見つからないと分かった / When 画面を決める / Then 不在の画面になる', () => {
    // 経路2。待ちが降りる前に判定が来ても、名乗りフォームへは落とさない
    expect(screenFor({ code: '朝会モブ-a1b2', joined: false, resuming: true, gone: true, departed: false })).toBe(
      'gone',
    );
  });

  it('Given 参加済みなのに見つからない印が立っている / When 画面を決める / Then 選択画面のまま', () => {
    // **`joined` を先に見る。** ここを逆にすると「参加した後にルームが消えた」場合の
    // 選択画面の振る舞いまで変わる。それは #274 の射程外である
    expect(screenFor({ code: '朝会モブ-a1b2', joined: true, resuming: false, gone: true, departed: false })).toBe(
      'choice',
    );
  });

  it('Given コードが無い / When 画面を決める / Then 作成のまま', () => {
    // どのルームの不在かを言えないので、不在の画面は出さない
    expect(screenFor({ code: null, joined: false, resuming: false, gone: true, departed: false })).toBe('create');
  });

  it('不在でも、退出の告知を持つ人は作成画面へ落とす', () => {
    // Given: たったいま自分が抜けて、その結果この部屋が消えた人
    // When
    const screen = screenFor({ code: 'room-a1b2', joined: false, resuming: false, gone: true, departed: true });

    // Then: 不在の知らせではなく作成画面（告知はそこで読まれる・#290 D4）
    expect(screen).toBe('create');
  });

  it('退出の告知を持たない人は、従来どおり不在の知らせへ落とす', () => {
    // Given: 死んだ招待 URL で来た人
    // When
    const screen = screenFor({ code: 'room-a1b2', joined: false, resuming: false, gone: true, departed: false });

    // Then
    expect(screen).toBe('gone');
  });
});

/** 持ち帰りのページ（`?view=takeaway`・#766）。参加済みのときだけ画面を替える。 */
describe('持ち帰りのページの画面の決め方（#766）', () => {
  const base = { code: 'room-a1b2', joined: true, resuming: false, gone: false, departed: false } as const;

  it('Given 参加済みで view が持ち帰り / When 画面を決める / Then 持ち帰りのページ', () => {
    expect(screenFor({ ...base, takeawayView: true })).toBe('takeaway');
  });

  it('Given 参加済みで view が無い（既定） / When 画面を決める / Then 選択画面のまま', () => {
    expect(screenFor(base)).toBe('choice');
    expect(screenFor({ ...base, takeawayView: false })).toBe('choice');
  });

  it('Given 持ち帰りの URL だが未参加（名乗っていない・復帰の返事待ち・消えたルーム） / When 画面を決める / Then これまでと同じ画面が先（ページは出さない）', () => {
    const view = { ...base, joined: false, takeawayView: true };
    expect(screenFor(view)).toBe('join');
    expect(screenFor({ ...view, resuming: true })).toBe('resuming');
    expect(screenFor({ ...view, gone: true })).toBe('gone');
    expect(screenFor({ ...view, gone: true, departed: true })).toBe('create');
  });

  it('Given ルームコードが無い / When 画面を決める / Then view が持ち帰りでも作成', () => {
    expect(screenFor({ ...base, code: null, takeawayView: true })).toBe('create');
  });
});
