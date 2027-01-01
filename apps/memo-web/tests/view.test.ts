import { describe, expect, it } from 'vitest';
import { addedSince, announcementFor, byOthers, isAtEnd, isReordered, movedIds, treeOf, followTop, isRearranged, judgeEnd, type EndState, type EndTrigger } from '../src/view';
import { ADDED_ONE, addedMany, MOVED_MANY, movedBy, sortedBy } from '../src/copy';
import { item } from './support/memo-states';

describe('ほかの人が足した分', () => {
  it('Given 見た id の集合 / When 新しい一覧を比べる / Then 新しく足された分だけを返す', () => {
    expect(addedSince(new Set(['m-1']), [item(1), item(2), item(3)])).toEqual([item(2), item(3)]);
  });

  it('Given 自分が足した id / When 除く / Then 書いた人の名前が同じでも、id の違う 1 件は残る', () => {
    const items = [item(2, { by: 'あや' }), item(3, { by: 'あや' })];
    expect(byOthers(items, new Set(['m-2']))).toEqual([item(3, { by: 'あや' })]);
  });

  it('Given 1 件と 3 件 / When 知らせの文にする / Then 1 件は中身、まとまりは件数', () => {
    expect(announcementFor([item(1)])).toBe(ADDED_ONE('ゆう', 'K1 B1'));
    expect(announcementFor([item(1), item(2), item(3)])).toBe(addedMany(3));
    expect(announcementFor([])).toBe('');
  });
});

describe('ほかの人が動かした・並べ直した知らせの文', () => {
  const notice = (name: string, action: 'move' | 'time' | 'keyword' | 'unsort') => ({ name, action });

  it('Given 同じ人が続けて動かした / When 文にする / Then 1 文。別の人が混じれば名前を言わない', () => {
    expect(announcementFor([], [notice('ゆう', 'move'), notice('ゆう', 'move')])).toBe(movedBy('ゆう'));
    expect(announcementFor([], [notice('ゆう', 'move'), notice('けん', 'move')])).toBe(MOVED_MANY);
  });

  it('Given 並べ直しが続いた / When 文にする / Then 最後の 1 回だけ', () => {
    expect(announcementFor([], [notice('ゆう', 'time'), notice('けん', 'keyword')])).toBe(sortedBy('けん', 'keyword'));
    expect(announcementFor([], [notice('ゆう', 'unsort')])).toBe(sortedBy('ゆう', 'unsort'));
  });

  it('Given 足した・動かした・並べ直した / When 文にする / Then まとめて 1 つの文', () => {
    expect(announcementFor([item(1)], [notice('ゆう', 'move'), notice('ゆう', 'time')])).toBe(
      [ADDED_ONE('ゆう', 'K1 B1'), movedBy('ゆう'), sortedBy('ゆう', 'time')].join('。'),
    );
  });
});

describe('入れ子の形', () => {
  it('Given 親の直後に子が続く並び / When 組む / Then 親ごとにまとめる', () => {
    const items = [item(1), item(2, { parentId: 'm-1' }), item(3)];
    expect(treeOf(items)).toEqual([
      { item: items[0], children: [items[1]] },
      { item: items[2], children: [] },
    ]);
  });
});

describe('並びが替わったか', () => {
  const of = (...ns: number[]) => ns.map((n) => item(n));

  it('Given 足す・消す / When 比べる / Then 並べ替えではない', () => {
    expect(isReordered(of(1, 2), of(1, 3, 2))).toBe(false);
    expect(isReordered(of(1, 2, 3), of(1, 3))).toBe(false);
    expect(isReordered(of(1, 2, 3), of(2, 1, 3))).toBe(true);
  });

  it('Given 1 件だけ動いた / When 動いた分を選ぶ / Then その 1 件だけ（ほかの行を読んでいる位置の目印にできる）', () => {
    expect([...movedIds(of(1, 2, 3, 4, 5), of(5, 1, 2, 3, 4))]).toEqual(['m-5']);
    expect([...movedIds(of(1, 2, 3, 4, 5), of(2, 3, 4, 5, 1))]).toEqual(['m-1']);
  });

  it('Given 大半が動いた / When 動いた分を選ぶ / Then 選ばない（上に見えている 1 件を保つ）', () => {
    expect([...movedIds(of(1, 2, 3, 4), of(4, 3, 2, 1))]).toEqual([]);
  });
});

describe('末尾を見ているか', () => {
  it('Given 末尾までの残り / When 判定する / Then 2px までは末尾、それより上は途中', () => {
    expect(isAtEnd({ scrollTop: 300, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(isAtEnd({ scrollTop: 298.5, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(isAtEnd({ scrollTop: 250, clientHeight: 200, scrollHeight: 500 })).toBe(false);
  });
});

describe('末尾を見ているかの判断', () => {
  /** 中身 500・枠 100。末尾は 400 */
  const at = (scrollTop: number, clientHeight = 100, scrollHeight = 500) => ({ scrollTop, clientHeight, scrollHeight });
  const end: EndState = { atEnd: true, top: 400 };
  const middle: EndState = { atEnd: false, top: 100 };

  it.each<[string, EndState, ReturnType<typeof at>, EndTrigger, number, boolean]>([
    ['利用者が途中へ送った', end, at(100), 'observed', 0, false],
    ['利用者が末尾へ送った', middle, at(400), 'observed', 0, true],
    ['知らせの間に利用者が少し上へ送った', { atEnd: true, top: 400 }, at(390, 65), 'observed', 35, false],
    ['知らせの間に利用者が、知らせの分だけ上へ送った', { atEnd: true, top: 435 }, at(400, 65), 'observed', 35, false],
    ['足される直前に端に居る', middle, at(100, 400), 'adding', 0, true],
    ['足される直前に端に居ない', middle, at(100), 'adding', 0, false],
    ['足される直前の端は、知らせの分を数えない', { atEnd: false, top: 400 }, at(400, 65), 'adding', 35, false],
    ['足される直前に、末尾を見ていた', end, at(400, 60), 'adding', 0, true],
    ['大きさが変わって末尾でなくなった', end, at(400, 60), 'observed', 0, true],
    ['大きさが変わって末尾に居るようになった（途中を読んでいた）', middle, at(100, 400), 'observed', 0, false],
    ['大きさが変わって末尾でない', middle, at(100, 60), 'observed', 0, false],
    ['ブラウザが端で丸めた（末尾を見ていた）', end, at(300, 200), 'observed', 0, true],
    ['ブラウザが端で丸めた（途中を読んでいた）', middle, at(0, 500, 500), 'observed', 0, false],
    ['知らせの分の縮み（途中を読んでいた）', { atEnd: false, top: 400 }, at(400, 65), 'observed', 35, false],
    ['中身が縮むのと一緒に、利用者が端でない所へ送った', end, at(200, 100, 450), 'observed', 0, false],
    ['行を送って末尾でなくなった', end, at(100), 'revealed', 0, false],
    ['行を送って末尾に来た', middle, at(400), 'revealed', 0, true],
    ['行を送らなかった（末尾を見ていた）', end, at(400, 60), 'revealed', 0, true],
    ['行を送らなかった（途中を読んでいた）', middle, at(100, 400), 'revealed', 0, false],
    ['末尾へ送った', middle, at(365, 65), 'followed', 35, true],
  ])('Given %s / When 判断する / Then 表のとおり', (_, before, now, trigger, slack, expected) => {
    expect(judgeEnd(before, now, trigger, slack)).toEqual({ atEnd: expected, top: now.scrollTop });
  });

  /** 固定の種の乱数 */
  const random = (seed: number) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

  it('Given きっかけの任意の順 / When 利用者が途中へ送った後 / Then 送るか末尾に居るようになるまで末尾扱いにしない', () => {
    const rnd = random(1);
    for (let run = 0; run < 300; run += 1) {
      let state: EndState = judgeEnd(end, at(100), 'observed');
      for (let step = 0; step < 20; step += 1) {
        const clientHeight = 40 + Math.floor(rnd() * 100);
        const scrollHeight = 500 + Math.floor(rnd() * 5) * 50;
        // 大きさと中身だけが替わる（送らない）
        const now = at(Math.min(state.top, scrollHeight - clientHeight), clientHeight, scrollHeight);
        const next = judgeEnd(state, now, rnd() < 0.5 ? 'observed' : 'revealed');
        if (now.scrollTop + clientHeight < scrollHeight - 2) expect(next.atEnd).toBe(false);
        else break;
        state = next;
      }
    }
  });

  it('Given きっかけの任意の順 / When 大きさだけが何度変わっても / Then 判断は替わらない', () => {
    const rnd = random(2);
    for (let run = 0; run < 300; run += 1) {
      const before = run % 2 === 0 ? end : middle;
      let state = before;
      for (let step = 0; step < 10; step += 1) {
        // 全部が入る大きさ（500）まで。送り位置はブラウザと同じく端で丸める
        const clientHeight = 40 + Math.floor(rnd() * 461);
        state = judgeEnd(state, at(Math.min(state.top, 500 - clientHeight), clientHeight), 'observed');
        expect(state.atEnd).toBe(before.atEnd);
      }
    }
  });

});

describe('末尾へ送る時の送り先', () => {
  const now = { scrollTop: 150, clientHeight: 60, scrollHeight: 400 };

  it.each<[string, number, number | null, number]>([
    ['直している行が無い', 0, null, 400],
    ['知らせの分は送らない', 35, null, 305],
    ['直している行の上端が、見える範囲の上端にある', 0, 0, 150],
    ['直している行が下の方にある', 0, 30, 180],
    ['直している行が、末尾より下にある', 0, 900, 400],
    ['丸めの分だけ上', 0, -0.5, 150],
    ['直している行を、利用者が上へ外した', 0, -40, 400],
    ['知らせの間で、直している行がある', 35, 30, 180],
  ])('Given %s / When 送り先を決める / Then 表のとおり', (_, slack, rowOffset, expected) => {
    expect(followTop(now, slack, rowOffset)).toBe(expected);
  });

  it('Given 知らせの分を引くと、いまより上になる / When 送り先を決める / Then 戻さない', () => {
    expect(followTop({ scrollTop: 340, clientHeight: 60, scrollHeight: 400 }, 35, null)).toBe(340);
  });
});

describe('手で並びが変わったかの判断', () => {
  const one = (id: string, parentId: string | null = null, topicId: string | null = null) => ({ id, parentId, topicId }) as never;
  const before = [one('a'), one('b', 'a'), one('c')];

  it.each([
    ['同じ', [one('a'), one('b', 'a'), one('c')], false],
    ['足された', [one('a'), one('d'), one('b', 'a'), one('c')], false],
    ['消された', [one('a'), one('c')], false],
    ['順が替わった', [one('c'), one('a'), one('b', 'a')], true],
    ['親だけが替わった', [one('a'), one('b'), one('c')], true],
  ])('Given %s / When 比べる / Then 表のとおり', (_, after, expected) => {
    expect(isRearranged(before, after, null)).toBe(expected);
  });
});

describe('知らせの文のつなぎ', () => {
  it('Given 中身が「。」で終わる 1 件と並べ直し / Then 句点を重ねない', () => {
    const added = { id: 'm-1', keyword: '', body: '高い。', at: 0, by: 'ゆう', parentId: null, topicId: null };
    expect(announcementFor([added], [{ name: 'けんじ', action: 'keyword' }])).toBe(
      'ゆうさんが足しました: 高い。けんじさんがキーワードの順に並べ直しました',
    );
  });
});
