/**
 * 組んでいる式の純粋判断（#725 設計 §4.2・§4.9・§12.2）。
 *
 * 式は `RollSpec` の形のまま持ち、ボタンと記法の欄は同じ 1 つの式を指す。
 * React と端末を読まない（読むのは `@tasuki/dice-core` だけ）。上限の値は `dice-core` の `limits.ts` が正本で、ここに写さない。
 */
import {
  AUTO_COLOR,
  DICE_COLORS,
  assignDiceColors,
  MAX_MODIFIER_ABS,
  MAX_PHYSICAL_DICE,
  formatExpr,
  parseNotation,
  physicalCountOf,
  validateSpec,
  type DiceColor,
  type DiceSides,
  type RollSpec,
  type Term,
  type TermColor,
} from '@tasuki/dice-core';

/** 面ごとに覚えた色の並び（その面の項の順。1〜6 色。おまかせも覚える）。無い面は既定（おまかせ）を使う */
export type FaceColors = Readonly<Partial<Record<DiceSides, readonly TermColor[]>>>;

/** 色の並びをこれより長く覚えない（`DICE_COLORS` の数） */
export const MAX_REMEMBERED_COLORS = DICE_COLORS.length;

export interface Draft {
  /** terms は空でよい（まだ何も選んでいない） */
  readonly spec: RollSpec;
  /** 開いたときに端末から読んだ色。振るまで変えない */
  readonly faceColors: FaceColors;
  /**
   * この画面で使った色の控え（面ごとの色の並び。項が消えても残す）。端末には書かない。
   * 欄を 1 字ずつ打ち直す途中で項が一度消えても、同じ面の k 番目の項の色が戻るために持つ。
   */
  readonly usedColors: FaceColors;
}

/** 開いたときと「やり直す」・空の欄の後の式。式はいつも空で、覚えた色は保つ。この画面で使った色の控えは、渡されたときだけ保つ（空の欄は渡す。「やり直す」は渡さず、控えも空に戻す） */
export function emptyDraft(faceColors: FaceColors, usedColors: FaceColors = {}): Draft {
  return { spec: { terms: [], modifier: 0 }, faceColors, usedColors };
}

export const EMPTY_DRAFT: Draft = emptyDraft({});

/** 項の既定の色。おまかせ（1 個ずつ色を変える。割り振りは `assignDiceColors`。`parseNotation` と同じ） */
export const DEFAULT_TERM_COLOR: TermColor = AUTO_COLOR;

export type AddBlock = 'too-many-dice';
export type ModifierBlock = 'no-dice' | 'modifier-max' | 'modifier-min';

/** 物理のダイス 1 個ぶんの数え方（D100 は 10 の位と 1 の位で 2 個） */
const physicalOne = (sides: DiceSides): number => (sides === 100 ? 2 : 1);

/**
 * 1 個足した後に個数の上限を超えるか。
 * 項の数の上限は理由に持たない: どの項も 1 個以上なので、項が上限の件数なら個数の上限にも必ず同時に当たる。
 * 両方に当たるときは、利用者が数えている個数の理由を出す。
 */
function blockOfAddingOne(draft: Draft, sides: DiceSides): AddBlock | null {
  return physicalCountOf(draft.spec) + physicalOne(sides) > MAX_PHYSICAL_DICE ? 'too-many-dice' : null;
}

/**
 * 式の項の色を控えへ重ねる。面ごとに、k 番目の項の色で控えの k 番目を書き換える。
 * 項が減っても控えは削らない（控えのほうが長ければ後ろはそのまま）。前の控えは書き換えない。
 */
function recordColors(used: FaceColors, terms: readonly Term[]): FaceColors {
  const next: Partial<Record<DiceSides, readonly TermColor[]>> = { ...used };
  const seen = new Map<DiceSides, number>();
  for (const t of terms) {
    const k = seen.get(t.sides) ?? 0;
    seen.set(t.sides, k + 1);
    const row = [...(next[t.sides] ?? [])];
    row[k] = t.color;
    next[t.sides] = row;
  }
  return next;
}

function withTerms(draft: Draft, terms: readonly Term[]): Draft {
  return {
    spec: { terms, modifier: draft.spec.modifier },
    faceColors: draft.faceColors,
    usedColors: recordColors(draft.usedColors, terms),
  };
}

function lastIndexOfSides(terms: readonly Term[], sides: DiceSides): number {
  for (let i = terms.length - 1; i >= 0; i -= 1) {
    if (terms[i]?.sides === sides) return i;
  }
  return -1;
}

export function addBlockOf(draft: Draft, sides: DiceSides): AddBlock | null {
  return blockOfAddingOne(draft, sides);
}

/** その面の最後の項の個数を 1 つ増やす。その面の項が無ければ末尾に足す。押せないときは同じ参照を返す */
export function addDie(draft: Draft, sides: DiceSides): Draft {
  if (addBlockOf(draft, sides) !== null) return draft;
  const terms = draft.spec.terms;
  const at = lastIndexOfSides(terms, sides);
  if (at >= 0) {
    return withTerms(
      draft,
      terms.map((t, i) => (i === at ? { ...t, count: t.count + 1 } : t)),
    );
  }
  const color = draft.faceColors[sides]?.[0] ?? DEFAULT_TERM_COLOR;
  return withTerms(draft, [...terms, { count: 1, sides, color }]);
}

export function variantBlockOf(draft: Draft, termIndex: number): AddBlock | null {
  const term = draft.spec.terms[termIndex];
  return term === undefined ? null : blockOfAddingOne(draft, term.sides);
}

/**
 * 色ちがいで足す項（項 `termIndex` のすぐ下に差し込む）の色。
 * 候補は、その面の項の数を k とした覚えた並びの k 番目（具体的な色のとき）→ `DICE_COLORS` の順。
 * 候補ごとに、**差し込んだ後の項の並び**へ `assignDiceColors` を当て（後ろにあるおまかせの項は通し番号が 1 つずれて色が変わる）、
 * 足したダイスと同じ色のダイスがほかに 1 つも無い最初の候補を選ぶ。
 * 色が尽きている（どの候補も、ほかのダイスと重なる）ときは、重なる数がいちばん少ない候補（同数なら候補の先のもの）。
 */
export function nextVariantColor(draft: Draft, termIndex: number): DiceColor {
  const terms = draft.spec.terms;
  const sides = terms[termIndex]?.sides;
  const remembered = sides === undefined ? undefined : draft.faceColors[sides]?.[terms.filter((t) => t.sides === sides).length];
  // 色ちがいは具体的な色を足す（おまかせを足しても、ただ同じ項が増えるだけ）
  const candidates: readonly DiceColor[] = remembered !== undefined && remembered !== AUTO_COLOR ? [remembered, ...DICE_COLORS] : DICE_COLORS;
  let best: DiceColor = DICE_COLORS[0];
  let bestOverlap = Number.POSITIVE_INFINITY;
  for (const color of candidates) {
    const trial = [...terms.slice(0, termIndex + 1), { count: 1, color }, ...terms.slice(termIndex + 1)];
    const overlap = assignDiceColors(trial).filter((c) => c === color).length - 1;
    if (overlap === 0) return color;
    if (overlap < bestOverlap) {
      best = color;
      bestOverlap = overlap;
    }
  }
  return best;
}

/** 項 termIndex と同じ面で、個数 1・色ちがいの項をすぐ下に足す。押せないときは同じ参照 */
export function addColorVariant(draft: Draft, termIndex: number): Draft {
  const term = draft.spec.terms[termIndex];
  if (term === undefined || variantBlockOf(draft, termIndex) !== null) return draft;
  const added: Term = { count: 1, sides: term.sides, color: nextVariantColor(draft, termIndex) };
  const terms = draft.spec.terms;
  return withTerms(draft, [...terms.slice(0, termIndex + 1), added, ...terms.slice(termIndex + 1)]);
}

/** その面の最後の項から 1 個減らし、0 になったら項を消す。その面が無ければ同じ参照 */
export function removeDie(draft: Draft, sides: DiceSides): Draft {
  const terms = draft.spec.terms;
  const at = lastIndexOfSides(terms, sides);
  const target = terms[at];
  if (target === undefined) return draft;
  if (target.count <= 1) return withTerms(draft, terms.filter((_, i) => i !== at));
  return withTerms(
    draft,
    terms.map((t, i) => (i === at ? { ...t, count: t.count - 1 } : t)),
  );
}

/** その面の個数（項をまたいで足す） */
export function countOf(draft: Draft, sides: DiceSides): number {
  return draft.spec.terms.filter((t) => t.sides === sides).reduce((sum, t) => sum + t.count, 0);
}

/** 項が無いあいだは動かせない（修正値だけの式は振れない）。上下は絶対値の上限で止まる */
export function modifierBlockOf(draft: Draft, delta: 1 | -1): ModifierBlock | null {
  if (draft.spec.terms.length === 0) return 'no-dice';
  if (delta === 1 && draft.spec.modifier >= MAX_MODIFIER_ABS) return 'modifier-max';
  if (delta === -1 && draft.spec.modifier <= -MAX_MODIFIER_ABS) return 'modifier-min';
  return null;
}

export function shiftModifier(draft: Draft, delta: 1 | -1): Draft {
  if (modifierBlockOf(draft, delta) !== null) return draft;
  return { ...draft, spec: { terms: draft.spec.terms, modifier: draft.spec.modifier + delta } };
}

/** その項の色だけを変える。覚えるのは振ったときなので `faceColors` は変えない */
export function setTermColor(draft: Draft, termIndex: number, color: TermColor): Draft {
  if (draft.spec.terms[termIndex] === undefined) return draft;
  return withTerms(
    draft,
    draft.spec.terms.map((t, i) => (i === termIndex ? { ...t, color } : t)),
  );
}

/** 記法の欄に出す文字。項が空なら ''（修正値だけは書かない） */
export function notationOf(draft: Draft): string {
  return draft.spec.terms.length === 0 ? '' : formatExpr(draft.spec);
}

/**
 * 記法の欄の文字を読んで式にする。色は既定の順で返る記法を、次の順で引き直す（面ごとの k 番目の項）。
 * ① 前の式の同じ面の k 番目 → ② この画面で使った色の控え（`usedColors`）の k 番目 → ③ 既定の順。
 * 欄を打ち直す途中で項が一度消えても色が戻る（設計 §12.2）。端末に覚えた色（`faceColors`）は使わない。
 * 空文字・空白だけは空の式（覚えた色と控えは保つ）で ok。
 *
 * `dice-web` は `neverthrow` を直接の依存に持たないので、Result は `parseNotation` の返す型から作る
 * （空の式は「必ず読める記法」の結果を写し替えて返す）。
 */
export function fromNotation(prev: Draft, text: string) {
  if (text.trim() === '') return parseNotation('1D6').map(() => emptyDraft(prev.faceColors, prev.usedColors));
  return parseNotation(text).map((spec): Draft => {
    const seen = new Map<DiceSides, number>();
    const terms = spec.terms.map((t) => {
      const k = seen.get(t.sides) ?? 0;
      seen.set(t.sides, k + 1);
      const before = prev.spec.terms.filter((p) => p.sides === t.sides)[k]?.color ?? prev.usedColors[t.sides]?.[k];
      return before === undefined ? t : { ...t, color: before };
    });
    return {
      spec: { terms, modifier: spec.modifier },
      faceColors: prev.faceColors,
      usedColors: recordColors(prev.usedColors, terms),
    };
  });
}

/** 記法の読み取りの結果の型（`fromNotation` の返す値） */
export type DraftParse = ReturnType<typeof fromNotation>;

/** 振れる式か（`validateSpec` が通る） */
export function isRollable(draft: Draft): boolean {
  return validateSpec(draft.spec).isOk();
}

/**
 * 振った式から、面ごとの色の並び（その面の項の順・最大 6）を覚えた色へ重ねる。式に無い面は前の並びのまま。
 * 前の並びは書き換えない。
 */
export function rememberColors(prev: FaceColors, spec: RollSpec): FaceColors {
  const next: Partial<Record<DiceSides, readonly TermColor[]>> = { ...prev };
  const faces = new Set(spec.terms.map((t) => t.sides));
  for (const sides of faces) {
    next[sides] = spec.terms
      .filter((t) => t.sides === sides)
      .map((t) => t.color)
      .slice(0, MAX_REMEMBERED_COLORS);
  }
  return next;
}
