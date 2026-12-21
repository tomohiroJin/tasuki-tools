import { INITIAL_AMIDA_STATE, setDraft, start, type AmidaState, type Person, type RandomSource } from "../src/index.js";

export const alice = { id: "p-alice", name: "アリス" };
export const bob = { id: "p-bob", name: "ボブ" };
export const carol = { id: "p-carol", name: "キャロル" };
export const dave = { id: "p-dave", name: "デイブ" };

/** 決まった列を順に返す乱数源（`[0, n)` に丸める）。引いた n を記録する。 */
export const cycle = (values: readonly number[]): RandomSource & { asked: number[] } => {
  let i = 0;
  const asked: number[] = [];
  return {
    asked,
    randomInt: (n) => {
      asked.push(n);
      return values[i++ % values.length]! % n;
    },
  };
};

/** いつも 0 を返す乱数源 */
export const zero: RandomSource = { randomInt: () => 0 };

/** 種つきの線形合同法（依存を足さない） */
export const seeded = (seed: number): RandomSource => {
  let x = seed >>> 0;
  return {
    randomInt: (n) => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return Math.floor((x / 2 ** 32) * n);
    },
  };
};

// ---- 用意（下書き）から始めるための補助（#784）----

/** 名簿に居る人（名簿の順）。`setDraft` の第 4 引数と、始めるときの `present` に使う */
export const roster = [alice, bob, carol, dave];

export interface SetupOptions {
  readonly hidden?: boolean;
  readonly state?: AmidaState;
  /** 割り振る人の ID（既定は `present` の全員） */
  readonly memberIds?: readonly string[];
  /** あみだを開いている参加者（既定は `roster` の全員） */
  readonly present?: readonly Person[];
  readonly random?: RandomSource;
  readonly by?: Person;
  /** ルームにいない人（ゲスト）。既定は無し */
  readonly guests?: readonly { readonly id: string; readonly name: string }[];
}

/** ゲスト（名前だけで足した人）。ID は参加者と衝突しない形（`g-`） */
export const guestA = { id: "g-aaa", name: "ゲストA" };
export const guestB = { id: "g-bbb", name: "ゲストB" };
export const guestC = { id: "g-ccc", name: "ゲストC" };

/** 名前の並び（回数 1）から用意を置く。割り振る人は「外した人」に直して置く */
export const withDraft = (state: AmidaState, names: readonly string[], options: SetupOptions = {}): AmidaState => {
  const present = options.present ?? roster;
  const memberIds = options.memberIds ?? present.map((p) => p.id);
  return setDraft(
    state,
    {
      rows: names.map((name, i) => ({ id: `r${i}`, name, count: 1 })),
      excluded: present.map((p) => p.id).filter((id) => !memberIds.includes(id)),
      hidden: options.hidden ?? true,
      guests: options.guests ?? [],
    },
    options.by ?? alice,
    roster.map((p) => p.id),
  )._unsafeUnwrap();
};

/** 用意を置いて、その版で始める */
export const startWith = (names: readonly string[], options: SetupOptions = {}) => {
  const drafted = withDraft(options.state ?? INITIAL_AMIDA_STATE, names, options);
  return start(
    drafted,
    { rev: drafted.draft.rev },
    { by: options.by ?? alice, present: options.present ?? roster, random: options.random ?? zero, nowMs: 0 },
  );
};
