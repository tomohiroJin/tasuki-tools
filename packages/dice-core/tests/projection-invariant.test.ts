import { describe, expect, it } from "vitest";
import {
  DICE_COLORS,
  DICE_SIDES,
  INITIAL_DICE_STATE,
  LOG_LIMIT,
  reveal,
  roll,
  toView,
  type DiceState,
  type RollSpec,
} from "../src/index.js";

/** 種つきの線形合同法（依存を足さない） */
const lcg = (seed: number) => {
  let x = seed >>> 0;
  return (n: number): number => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return Math.floor((x / 2 ** 32) * n);
  };
};

// 名前・ID は "value"・"total" を含まない形にする（JSON の鍵の検査に混ざらないように）
const actors = ["p-a", "p-b", "p-c"].map((id) => ({ id, name: `name-${id}` }));
const viewers = [...actors.map((a) => a.id), "p-outsider"];

const randomSpec = (rnd: (n: number) => number): RollSpec => {
  const terms = Array.from({ length: 1 + rnd(3) }, () => ({
    count: 1 + rnd(3),
    sides: DICE_SIDES[rnd(DICE_SIDES.length)]!,
    color: DICE_COLORS[rnd(DICE_COLORS.length)]!,
  }));
  return { terms, modifier: rnd(21) - 10 };
};

interface Clock {
  now: number;
}

const step = (s: DiceState, rnd: (n: number) => number, clock: Clock): DiceState => {
  // 時間は大きく進める手と 0 の手を混ぜる（転がっている間の拒否も通す）
  clock.now += rnd(3) === 0 ? 0 : rnd(10_000);
  const who = actors[rnd(actors.length)]!;
  if (rnd(100) < 65) {
    // 名前は乱数を引かずに振りの番号から作る（操作の列を名前の有無で変えない）。中身は ID の形で、JSON の鍵の検査に混ざらない
    const name = s.nextSeq % 2 === 0 ? `label-${s.nextSeq}` : undefined;
    const r = roll(s, { by: who, spec: randomSpec(rnd), secret: rnd(2) === 0, name, now: clock.now, randomInt: rnd });
    return r.isOk() ? r.value : s;
  }
  // 存在しない ID も混ぜる
  const rollId = rnd(5) === 0 ? "r999" : `r${1 + rnd(s.nextSeq)}`;
  const r = reveal(s, { rollId, by: rnd(4) === 0 ? "p-outsider" : who.id, now: clock.now });
  return r.isOk() ? r.value : s;
};

const reach = { hiddenNamedViews: 0, hiddenViews: 0, ownSecretViews: 0, revealedSecretViews: 0 };

const checkState = (s: DiceState, clock: Clock, label: string): void => {
  // 状態の不変条件
  if (s.rolls.length > LOG_LIMIT) expect(s.rolls.length, `${label} 件数`).toBeLessThanOrEqual(LOG_LIMIT);
  const ids = new Set(s.rolls.map((r) => r.id));
  if (ids.size !== s.rolls.length) expect(ids.size, `${label} id の重複`).toBe(s.rolls.length);
  for (const r of s.rolls) {
    const sum = r.dice.reduce((acc, d) => acc + d.value, 0) + r.spec.modifier;
    if (sum !== r.total) expect(r.total, `${label} ${r.id} total`).toBe(sum);
    for (const d of r.dice) {
      if (!(d.value >= 1 && d.value <= d.sides)) expect(d.value, `${label} ${r.id} 出目の範囲`).toBeLessThanOrEqual(d.sides);
    }
  }

  // 投影の不変条件（オラクルは状態から作り、投影の実装に頼らない）
  for (const viewer of viewers) {
    const view = toView(s, viewer, clock.now);
    expect(view.rolls.length).toBe(s.rolls.length);
    s.rolls.forEach((r, i) => {
      const v = view.rolls[i]!;
      const text = JSON.stringify(v);
      const hidden = r.secret && !r.revealed && r.by.id !== viewer;
      if (hidden) {
        reach.hiddenViews++;
        if (r.name !== undefined) reach.hiddenNamedViews++;
        if (text.includes('"value"') || text.includes('"total"')) expect(text, `${label} ${viewer} ${r.id} 漏れ`).not.toMatch(/"(value|total)"/);
        // undefined の代入も許さない（JSON には出ないので、キーの有無を直接見る）
        if ("total" in v) expect("total" in v, `${label} ${viewer} ${r.id} total のキー`).toBe(false);
        if ("name" in v) expect("name" in v, `${label} ${viewer} ${r.id} name のキー`).toBe(false);
        v.dice.forEach((d, k) => {
          if ("value" in d) expect("value" in d, `${label} ${viewer} ${r.id} dice[${k}] の value のキー`).toBe(false);
        });
      } else {
        if (r.secret && r.by.id === viewer && !r.revealed) reach.ownSecretViews++;
        if (r.secret && r.revealed && r.by.id !== viewer) reach.revealedSecretViews++;
        if (v.name !== r.name) expect(v.name, `${label} ${viewer} ${r.id} name`).toBe(r.name);
        if (v.total !== r.total) expect(v.total, `${label} ${viewer} ${r.id} total`).toBe(r.total);
        r.dice.forEach((d, k) => {
          if (v.dice[k]!.value !== d.value) expect(v.dice[k]!.value, `${label} 出目`).toBe(d.value);
        });
      }
    });
  }
};

describe("性質: 他人の伏せた未公開の振りの出目と合計が受け手へ届かない", () => {
  it("500 通りの操作列の各手順の後で検査し、伏せた局面に十分届く（到達の下限）", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const rnd = lcg(seed);
      const clock: Clock = { now: 0 };
      let s = INITIAL_DICE_STATE;
      const steps = 10 + rnd(40);
      for (let i = 0; i < steps; i++) {
        s = step(s, rnd, clock);
        checkState(s, clock, `seed ${seed} step ${i}`);
      }
    }
    expect(reach.hiddenViews).toBeGreaterThanOrEqual(1000);
    expect(reach.hiddenNamedViews).toBeGreaterThanOrEqual(300);
    expect(reach.ownSecretViews).toBeGreaterThanOrEqual(100);
    expect(reach.revealedSecretViews).toBeGreaterThanOrEqual(100);
  }, 60_000);
});

describe("性質: 出目は 1〜sides に収まる（乱数が両端を返しても）", () => {
  it("乱数が 0 を返すと 1・n - 1 を返すと sides", () => {
    for (const sides of DICE_SIDES) {
      const spec: RollSpec = { terms: [{ count: 1, sides, color: "clear" }], modifier: 0 };
      const low = roll(INITIAL_DICE_STATE, { by: actors[0]!, spec, secret: false, now: 0, randomInt: () => 0 });
      const high = roll(INITIAL_DICE_STATE, { by: actors[0]!, spec, secret: false, now: 0, randomInt: (n) => n - 1 });
      expect(low._unsafeUnwrap().rolls[0]!.dice[0]!.value).toBe(1);
      expect(high._unsafeUnwrap().rolls[0]!.dice[0]!.value).toBe(sides);
    }
  });
});
