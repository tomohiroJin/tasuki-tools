// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_PATTERNS, type Pattern } from '../src/input/patterns';
import { DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, changePatterns, loadPatterns, loadPatternsState, savePatterns } from '../src/storage/dice-patterns';

const attack: Pattern = { id: 'a', name: '攻撃', spec: { terms: [{ count: 1, sides: 20, color: 'ruby' }], modifier: 5 } };
const damage: Pattern = { id: 'b', name: '', spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 3 } };

beforeEach(() => localStorage.clear());

/** 読み書きに失敗する保存先（保存禁止・容量超過の環境） */
function brokenStorage(over: Partial<Storage>): Storage {
  return { ...localStorage, getItem: () => null, setItem: () => undefined, ...over } as unknown as Storage;
}

/**
 * @requirements #769 設計 §3（保存したパターンは端末に置く。鍵・版・上限・読めない保存を上書きしない）
 */
describe('保存したパターンの端末の保存', () => {
  it('Given 鍵が無い / When 読む / Then 初めの札 6 つ。端末へは書かない', () => {
    expect(loadPatterns()).toEqual(INITIAL_PATTERNS);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBeNull();
  });

  it('Given 保存 / When 読み直す / Then 同じ並びで戻り、鍵・版・items の形で書かれている', () => {
    expect(savePatterns([attack, damage])).toBe(true);
    expect(loadPatterns()).toEqual([attack, damage]);
    expect(JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '')).toEqual({ version: DICE_PATTERNS_VERSION, items: [attack, damage] });
    expect(DICE_PATTERNS_KEY).toBe('tasuki.dice.patterns');
    expect(DICE_PATTERNS_VERSION).toBe(1);
  });

  it('Given 全部消して保存 / When 読む / Then 空のまま（初めの札へ戻さない）', () => {
    expect(savePatterns([])).toBe(true);
    expect(loadPatterns()).toEqual([]);
  });

  it('Given 壊れた JSON / When 読む / Then 初めの札を出し、保存は書かない（上書きしない）', () => {
    localStorage.setItem(DICE_PATTERNS_KEY, '{oops');
    expect(loadPatterns()).toEqual(INITIAL_PATTERNS);
    expect(savePatterns([attack])).toBe(false);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe('{oops');
  });

  it('Given 別の版の保存 / When 保存 / Then 書かない', () => {
    const other = JSON.stringify({ version: 9, items: [{ future: true }] });
    localStorage.setItem(DICE_PATTERNS_KEY, other);
    expect(savePatterns([attack])).toBe(false);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe(other);
  });

  it('Given 合わない項目が混じる / When 読む / Then 合う項目だけを返し、保存しても合わない項目は生のまま残す', () => {
    const odd = { id: 'z', name: 'x', spec: { terms: [], modifier: 0 }, extra: 1 };
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [attack, odd] }));
    expect(loadPatterns()).toEqual([attack]);
    expect(savePatterns([attack, damage])).toBe(true);
    expect(JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '').items).toEqual([attack, damage, odd]);
  });

  it('Given 保存先が無い・書けない・取れない / When 読む・書く / Then 投げず、初めの札と false', () => {
    expect(loadPatterns(null)).toEqual(INITIAL_PATTERNS);
    expect(savePatterns([attack], null)).toBe(false);
    expect(savePatterns([attack], brokenStorage({ setItem: () => { throw new Error('quota'); } }))).toBe(false);
    expect(loadPatterns(brokenStorage({ getItem: () => { throw new Error('denied'); } }))).toEqual(INITIAL_PATTERNS);
  });
});

/**
 * @requirements #769 レビュー 1 回目 4（別のタブで保存しても、先に保存したパターンは消えない。上限 20 件は書いた結果の件数で守る）
 */
describe('保存したパターンの変更を端末の最新へ当てる', () => {
  const spec: Pattern['spec'] = { terms: [{ count: 1, sides: 8, color: 'auto' }], modifier: 0 };
  const stored = (): Pattern[] => (JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '{"items":[]}') as { items: Pattern[] }).items;

  it('Given 2 つのタブが同じ一覧から始まる / When 両方が保存 / Then 両方の保存が端末に残り、後の側の画面にも先の保存が映る', () => {
    expect(savePatterns([attack])).toBe(true);
    // タブ A・タブ B はどちらも [attack] を読んだ状態。それぞれが「足す」を端末へ当てる
    const fromA = changePatterns({ kind: 'add', id: 'from-a', name: 'A', spec });
    const fromB = changePatterns({ kind: 'add', id: 'from-b', name: 'B', spec });
    expect(fromA.status).toBe('written');
    expect(fromB.status).toBe('written');
    expect(stored().map((p) => p.id)).toEqual(['a', 'from-a', 'from-b']);
    expect(fromB.status === 'written' ? fromB.items.map((p) => p.id) : []).toEqual(['a', 'from-a', 'from-b']);
  });

  it('Given 別のタブが消した札 / When 自分が別の札を直す・消す / Then 他方の変更を戻さない', () => {
    expect(savePatterns([attack, damage])).toBe(true);
    expect(changePatterns({ kind: 'remove', id: 'a' }).status).toBe('written');
    const edited = changePatterns({ kind: 'update', id: 'b', name: '直した', spec });
    expect(edited.status).toBe('written');
    expect(stored().map((p) => p.id)).toEqual(['b']);
    expect(stored()[0]?.name).toBe('直した');
    // 他方が消した札は直せない（missing。画面には端末の最新を返す）
    const gone = changePatterns({ kind: 'update', id: 'a', name: 'x', spec });
    expect(gone.status).toBe('missing');
    expect(gone.status === 'missing' ? gone.items.map((p) => p.id) : []).toEqual(['b']);
  });

  it('Given 他のタブが先に消した札 / When 消す / Then missing（何も書かず、端末の最新の一覧を返す）', () => {
    expect(savePatterns([attack])).toBe(true);
    const before = localStorage.getItem(DICE_PATTERNS_KEY);
    const gone = changePatterns({ kind: 'remove', id: 'nothing' });
    expect(gone.status).toBe('missing');
    expect(gone.status === 'missing' ? gone.items.map((p) => p.id) : []).toEqual(['a']);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe(before);
  });

  it('Given 鍵が無い / When 初めて足す / Then 初めの札 6 つの後ろへ足して書く', () => {
    const added = changePatterns({ kind: 'add', id: 'n', name: 'n', spec });
    expect(added.status).toBe('written');
    expect(stored()).toHaveLength(INITIAL_PATTERNS.length + 1);
  });

  it('Given 合う項目 19 と合わない項目 1 / When 足す / Then 件数は合わない項目も数え、20 件を超えて書かない', () => {
    const odd = { id: 'z', name: 'x', spec: { terms: [], modifier: 0 } };
    const valid = Array.from({ length: 18 }, (_, i): Pattern => ({ id: `v${i}`, name: '', spec }));
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [...valid, odd] }));
    expect(changePatterns({ kind: 'add', id: 'n1', name: '', spec }).status).toBe('written'); // 19 + 1 = 20
    const full = changePatterns({ kind: 'add', id: 'n2', name: '', spec });
    expect(full.status).toBe('full');
    expect(JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '').items).toHaveLength(20);
  });

  it('Given 読めない保存・保存先なし / When 変更 / Then not-saved で何も書かない', () => {
    localStorage.setItem(DICE_PATTERNS_KEY, '{oops');
    expect(changePatterns({ kind: 'add', id: 'n', name: '', spec }).status).toBe('not-saved');
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe('{oops');
    expect(changePatterns({ kind: 'add', id: 'n', name: '', spec }, null).status).toBe('not-saved');
  });

  it('Given 式が合わない / When 足す / Then invalid（端末は変えない）', () => {
    expect(savePatterns([attack])).toBe(true);
    expect(changePatterns({ kind: 'add', id: 'n', name: '', spec: { terms: [], modifier: 0 } }).status).toBe('invalid');
    expect(stored()).toHaveLength(1);
  });
});

/**
 * @requirements #769 レビュー 1 回目（読むときにも上限 20 件を守る。21 件目以降は画面に出さず、黙って捨てずに端末へ残す）
 */
describe('上限（20 件）を超えた保存値', () => {
  const many = (n: number): Pattern[] =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `札${i}`, spec: { terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 } }));
  const put = (items: unknown[]): void => localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: DICE_PATTERNS_VERSION, items }));
  const stored = (): { id: string }[] => (JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '{"items":[]}') as { items: { id: string }[] }).items;

  it('Given 21 件の保存値 / When 読む / Then 画面には先頭の 20 件だけを返す', () => {
    put(many(21));
    expect(loadPatterns().map((p) => p.id)).toEqual(many(20).map((p) => p.id));
  });

  it('Given 21 件の保存値 / When 1 件を消す / Then 21 件目は消さずに端末へ残り、画面は 20 件のまま', () => {
    put(many(21));
    const result = changePatterns({ kind: 'remove', id: 'p0' });
    expect(result.status).toBe('written');
    expect(stored().map((p) => p.id)).toContain('p20');
    expect(stored()).toHaveLength(20);
  });

  it('Given 21 件の保存値 / When 足す / Then full（端末は変えない）', () => {
    put(many(21));
    const before = localStorage.getItem(DICE_PATTERNS_KEY);
    expect(changePatterns({ kind: 'add', id: 'new', name: 'n', spec: many(1)[0]!.spec }).status).toBe('full');
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe(before);
  });

  it('Given 有効 20 件＋合わない 1 件 / When 足す / Then full（合わない項目も数える）', () => {
    put([...many(20), { broken: true }]);
    expect(changePatterns({ kind: 'add', id: 'new', name: 'n', spec: many(1)[0]!.spec }).status).toBe('full');
  });
});

/**
 * @requirements #769 レビュー 2 回目 8（画面に出さない分の件数を持ち、消すと次の札が出る）
 */
describe('画面に出さない保存値の件数', () => {
  const many = (n: number): Pattern[] =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `札${i}`, spec: { terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 } }));
  const put = (items: unknown[]): void => localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: DICE_PATTERNS_VERSION, items }));

  it('Given 有効 21 件の保存値 / When 状態を読む / Then 画面は 20 件で、出さない件数は 1', () => {
    put(many(21));
    const state = loadPatternsState();
    expect(state.items).toHaveLength(20);
    expect(state.hidden).toBe(1);
  });

  it('Given 有効 3 件＋合わない 2 件 / When 状態を読む / Then 画面は 3 件で、出さない件数は 2', () => {
    put([...many(3), { broken: 1 }, 'x']);
    expect(loadPatternsState()).toMatchObject({ hidden: 2 });
    expect(loadPatternsState().items).toHaveLength(3);
  });

  it('Given 鍵が無い・読めない保存 / When 状態を読む / Then 出さない件数は 0', () => {
    expect(loadPatternsState().hidden).toBe(0);
    localStorage.setItem(DICE_PATTERNS_KEY, '{oops');
    expect(loadPatternsState().hidden).toBe(0);
  });

  it('Given 有効 21 件の保存値 / When 1 件を消す / Then 21 件目が画面に出て（20 件のまま）、出さない件数は 0', () => {
    put(many(21));
    const result = changePatterns({ kind: 'remove', id: 'p0' });
    expect(result.status).toBe('written');
    if (result.status !== 'written') return;
    expect(result.items).toHaveLength(20);
    expect(result.items.map((p) => p.id)).toContain('p20');
    expect(result.hidden).toBe(0);
  });

  it('Given 有効 3 件＋合わない 2 件 / When 1 件消す / Then 書いた結果の出さない件数は 2（合わない項目は生のまま残る）', () => {
    put([...many(3), { broken: 1 }, 'x']);
    const result = changePatterns({ kind: 'remove', id: 'p0' });
    expect(result.status).toBe('written');
    if (result.status !== 'written') return;
    expect(result.items).toHaveLength(2);
    expect(result.hidden).toBe(2);
  });

  it('Given 有効 20 件＋合わない 1 件 / When 足す / Then full で、出さない件数 1 を返す', () => {
    put([...many(20), { broken: true }]);
    const result = changePatterns({ kind: 'add', id: 'new', name: 'n', spec: many(1)[0]!.spec });
    expect(result.status).toBe('full');
    if (result.status === 'not-saved') return;
    expect(result.items).toHaveLength(20);
    expect(result.hidden).toBe(1);
  });
});
