import { describe, expect, it } from 'vitest';
import { finalize, joinPending, modelOf, normalizeExcluded, relocateRemoved, rowsFromTemplate, sameModel, settleDraft, toggleExcluded, withTyping, type DraftModel } from '../src/setup/draft-editing';

const row = (id: string, name: string, count = 1) => ({ id, name, count });
const model = (rows: DraftModel['rows'], over: Partial<DraftModel> = {}): DraftModel => ({ rows, excluded: [], hidden: true, ...over });

/**
 * @requirements #784 設計 §5.2（最後に受けた用意へ自分の変更を重ねて送る・打っている字を消さない）
 */
describe('withTyping', () => {
  it('Given 打っている字 / When 重ねる / Then 既にある行は名前だけ置き換わり（回数は残る）、まだ無い行は末尾へ足される', () => {
    const base = model([row('a', '朝会', 3)]);
    const typed = new Map([
      ['a', '朝会の進行'],
      ['b', 'レビュー'],
    ]);
    expect(withTyping(base, typed).rows).toEqual([row('a', '朝会の進行', 3), row('b', 'レビュー', 1)]);
  });

  it('Given 打っている字が無い / When 重ねる / Then 同じ参照を返す', () => {
    const base = model([row('a', 'x')]);
    expect(withTyping(base, new Map())).toBe(base);
  });
});

describe('finalize', () => {
  it('Given 前後に空白のある名前 / When 整える / Then 前後の空白を落とす（core の長さの上限は生の長さで数えるため）', () => {
    expect(finalize(model([row('a', '  朝会  ')])).rows).toEqual([row('a', '朝会')]);
  });

  it('Given 末尾の空の行 / When 整える / Then 外す。ただし keep の行（打っている最中でサーバーにもある行）は残す。途中の空の行は外さない', () => {
    const m = model([row('a', ''), row('b', '朝会'), row('c', '  '), row('d', '')]);
    expect(finalize(m).rows.map((r) => r.id)).toEqual(['a', 'b']);
    expect(finalize(m, new Set(['d'])).rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('sameModel・toggleExcluded・modelOf', () => {
  it('Given 行・外した人・伏せるのどれかが違う / When 比べる / Then 違う。同じなら同じ', () => {
    const a = model([row('a', 'x', 2)], { excluded: ['p2'] });
    expect(sameModel(a, model([row('a', 'x', 2)], { excluded: ['p2'] }))).toBe(true);
    expect(sameModel(a, model([row('a', 'x', 3)], { excluded: ['p2'] }))).toBe(false);
    expect(sameModel(a, model([row('a', 'x', 2)], { excluded: [] }))).toBe(false);
    expect(sameModel(a, model([row('a', 'x', 2)], { excluded: ['p2'], hidden: false }))).toBe(false);
    expect(sameModel(a, model([row('b', 'x', 2)], { excluded: ['p2'] }))).toBe(false);
  });

  it('Given 外した人 / When 入・切する / Then 外した人だけを持つ', () => {
    expect(toggleExcluded([], 'p2')).toEqual(['p2']);
    expect(toggleExcluded(['p2', 'p3'], 'p2')).toEqual(['p3']);
  });

  it('Given 受けた用意 / When モデルにする / Then 配列は共有しない', () => {
    const view = { rows: [row('a', 'x')], excluded: ['p2'], hidden: false, rev: 3, editedBy: null };
    const m = modelOf(view);
    expect(m.rows).not.toBe(view.rows);
    expect(m).toEqual({ rows: [row('a', 'x')], excluded: ['p2'], hidden: false });
  });
});

describe('relocateRemoved', () => {
  it('Given 打っていた行をほかの人が消した / When 取り出す / Then その行は打っている字から外れ、字は texts に出る', () => {
    const r = relocateRemoved(new Map([['a', 'レビュ']]), new Set(['a', 'b']), [row('b', 'x')]);
    expect(r.texts).toEqual(['レビュ']);
    expect(r.typing.size).toBe(0);
  });

  it('Given 打っている行が残っている・まだ受けたことの無い行 / When 取り出す / Then 何も動かさない（同じ参照）', () => {
    const typing = new Map([
      ['a', 'x'],
      ['new', 'y'],
    ]);
    const r = relocateRemoved(typing, new Set(['a']), [row('a', 'x')]);
    expect(r.texts).toEqual([]);
    expect(r.typing).toBe(typing);
  });

  it('Given 消された行の字が空 / When 取り出す / Then 字は出さない（行は外れる）', () => {
    const r = relocateRemoved(new Map([['a', '  ']]), new Set(['a']), []);
    expect(r.texts).toEqual([]);
    expect(r.typing.size).toBe(0);
  });
});

describe('rowsFromTemplate', () => {
  it('Given テンプレートの行 / When 共有の行にする / Then 新しい識別子がつき、名前の空白を落とし、回数を範囲に収める', () => {
    let n = 0;
    const rows = rowsFromTemplate(
      [
        { name: ' 朝会 ', count: 2 },
        { name: 'x', count: 99 },
      ],
      () => `id${++n}`,
    );
    expect(rows).toEqual([row('id1', '朝会', 2), row('id2', 'x', 30)]);
  });
});

/**
 * サーバーの `setDraft`（`amida-core/src/draft.ts`）が、送られた用意に加える変更は 2 つだけ:
 * (1) 外した人を名簿の順に並べ直す (2) 名簿に居ない外した人を落とす。行（id・名前・回数）と伏せるは、そのまま写す。
 * 画面は同じ整え方を送る前にかけ、送った値と返事が食い違う道を残さない。
 */
describe('normalizeExcluded（サーバーの整え方と揃える）', () => {
  it('開いている人は名簿の順に並べ直す', () => {
    expect(normalizeExcluded(['p3', 'p2'], ['p1', 'p2', 'p3'], [])).toEqual(['p2', 'p3']);
  });
  it('名簿に居るが開いていない人（前に受けた外した人）は残し、開いている人の後ろに前に受けた順で並べる', () => {
    expect(normalizeExcluded(['p9', 'p2', 'p8'], ['p1', 'p2'], ['p8', 'p9'])).toEqual(['p2', 'p8', 'p9']);
  });
  it('開いてもおらず前に受けてもいない ID（去った人）は落とす', () => {
    expect(normalizeExcluded(['p2', 'gone'], ['p1', 'p2'], [])).toEqual(['p2']);
  });
  it('重ねて数えない（開いている人が前に受けた外した人にも居るとき）', () => {
    expect(normalizeExcluded(['p2'], ['p1', 'p2'], ['p2'])).toEqual(['p2']);
  });
});

describe('sameModel の外した人は集合で比べる', () => {
  it('並びだけ違う外した人は同じ中身', () => {
    expect(sameModel(model([], { excluded: ['p3', 'p2'] }), model([], { excluded: ['p2', 'p3'] }))).toBe(true);
    expect(sameModel(model([], { excluded: ['p3', 'p2'] }), model([], { excluded: ['p2', 'p4'] }))).toBe(false);
  });
});

/**
 * 行と打ちかけを分ける。行は上限（30）までで、収まらない字は行にせず打ちかけ（`pending`）に置く。字は捨てない。
 */
describe('settleDraft（行と打ちかけを分ける）', () => {
  const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => row(`r${i}`, `n${i}`));
  let n = 0;
  const makeId = () => `new${++n}`;

  it('Given 空きがある / When 整える / Then 何も動かさない（同じ参照・打ちかけは空）', () => {
    const typing = new Map([['fresh', '朝会']]);
    const r = settleDraft(model(rowsOf(10)), typing, '', [], 'e', makeId);
    expect(r.typing).toBe(typing);
    expect(r.pending).toBe('');
    expect(r.promoted).toBe(false);
    expect(r.nextEmptyId).toBe('e');
  });

  it('Given 上限で行にできない字 / When 整える / Then 行から外れ、打ちかけへ移る（捨てない）', () => {
    const r = settleDraft(model(rowsOf(30)), new Map([['fresh', '31本目']]), '', [], 'e', makeId);
    expect(r.typing.size).toBe(0);
    expect(r.pending).toBe('31本目');
    expect(r.promoted).toBe(false);
  });

  it('Given 29 行で打っている行が 2 つ / When 整える / Then 先の 1 つだけが行に残り、後の字は打ちかけへ', () => {
    const r = settleDraft(
      model(rowsOf(29)),
      new Map([
        ['f1', '先'],
        ['f2', '後'],
      ]),
      '',
      [],
      'e',
      makeId,
    );
    expect([...r.typing]).toEqual([['f1', '先']]);
    expect(r.pending).toBe('後');
  });

  it('Given 打ちかけがあり空きができた / When 整える / Then 打ちかけは空の欄の識別子で行になり、次の空の欄の識別子が変わる', () => {
    const r = settleDraft(model(rowsOf(29)), new Map(), '31本目', [], 'e', makeId);
    expect([...r.typing]).toEqual([['e', '31本目']]);
    expect(r.pending).toBe('');
    expect(r.promoted).toBe(true);
    expect(r.nextEmptyId).not.toBe('e');
  });

  it('Given 打ちかけがあり空きが無い / When 整える / Then そのまま（同じ参照・同じ字）', () => {
    const typing = new Map<string, string>();
    const r = settleDraft(model(rowsOf(30)), typing, '31本目', [], 'e', makeId);
    expect(r.typing).toBe(typing);
    expect(r.pending).toBe('31本目');
    expect(r.promoted).toBe(false);
  });

  it('Given 消された行の字があり空きが無い / When 整える / Then 打ちかけの後ろに足す（先の字を捨てず、後から来た字も捨てない）。字を入れた欄は空の欄', () => {
    const r = settleDraft(model(rowsOf(30)), new Map(), '先', ['後'], 'e', makeId);
    expect(r.pending).toBe('先 後');
    expect(r.incomingId).toBe('e');
  });

  it('Given 消された行の字があり空きがある / When 整える / Then 空の欄の識別子の行になり、その識別子が incomingId', () => {
    const r = settleDraft(model(rowsOf(5)), new Map(), '', ['移した字'], 'e', makeId);
    expect([...r.typing]).toEqual([['e', '移した字']]);
    expect(r.incomingId).toBe('e');
    expect(r.promoted).toBe(true);
  });

  it('Given 空きが 1 つで字が 2 つ / When 整える / Then 先の字だけが行になり、後の字は打ちかけへ', () => {
    const r = settleDraft(model(rowsOf(29)), new Map(), '', ['一', '二'], 'e', makeId);
    expect([...r.typing]).toEqual([['e', '一']]);
    expect(r.pending).toBe('二');
    expect(r.incomingId).toBe('e');
  });

  it('Given 足した打ちかけが名前の長さの上限を超える / When 足す / Then 上限で切る（サーバーに長すぎる名前を送らない）', () => {
    expect(joinPending(['a'.repeat(30), 'b'.repeat(30)])).toHaveLength(40);
  });
});
