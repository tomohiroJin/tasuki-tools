/**
 * 保存したパターンの純粋判断（#769 設計 §3）。名前と式（`RollSpec`）の組。
 * React と端末を読まない（読むのは `@tasuki/dice-core` と、同じ入力の層の `draft.ts`・`presets.ts` だけ）。
 *
 * - 件数は {@link MAX_PATTERNS} まで、名前は {@link MAX_PATTERN_NAME} 字まで（名前は無くてもよい）。式は `validateSpec` で守る（ダイスが 1 つ以上・上限内）
 * - 保存が無いときの初めの札は、今までの「よく使う式」6 つ（{@link INITIAL_PATTERNS}）。手を付けていない間は、その面の覚えた色を使う（今と同じ）
 * - 足す・直す・消すは新しい列を返す（元の列は変えない）。端末への書き込みは `storage/dice-patterns.ts`
 */
import { formatExpr, validateSpec, type RollSpec } from '@tasuki/dice-core';
import { type Draft } from './draft';
import { PRESETS, applyPreset } from './presets';

export interface Pattern {
  readonly id: string;
  /** 利用者が付ける短い名前。無くてもよい（空文字） */
  readonly name: string;
  readonly spec: RollSpec;
}

/** 保存できる件数（あみだのテンプレートと同じ） */
export const MAX_PATTERNS = 20;
/** 名前の長さの上限（字） */
export const MAX_PATTERN_NAME = 20;

const INITIAL_PREFIX = 'initial:';

/** 保存が無いときの初めの札（今までのよく使う式 6 つ。名前は無い） */
export const INITIAL_PATTERNS: readonly Pattern[] = PRESETS.map((preset) => ({
  id: `${INITIAL_PREFIX}${preset.count}D${preset.sides}`,
  name: '',
  spec: { terms: [{ count: preset.count, sides: preset.sides, color: 'auto' }], modifier: 0 },
}));

/** 名前を整える。前後の空白を除き、{@link MAX_PATTERN_NAME} 字（コードポイント）までに切る */
export function normalizePatternName(raw: string): string {
  return [...raw.trim()].slice(0, MAX_PATTERN_NAME).join('');
}

/** パターンの式の字（`1D20+5`）。色は出さない */
export function patternExpr(pattern: Pattern): string {
  return formatExpr(pattern.spec);
}

/** 札の 1 つぶんの字。名前があれば「名前 式」、無ければ式だけ */
export function patternLabel(pattern: Pattern): string {
  return pattern.name === '' ? patternExpr(pattern) : `${pattern.name} ${patternExpr(pattern)}`;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** 保存の生の項目を読む。形・名前の長さ・式が合わなければ null（呼ぶ側は生のまま書き戻す） */
export function parsePattern(raw: unknown): Pattern | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string' || raw['id'] === '') return null;
  const name = raw['name'] === undefined ? '' : raw['name'];
  if (typeof name !== 'string' || [...name].length > MAX_PATTERN_NAME) return null;
  const valid = validateSpec(raw['spec'] as RollSpec);
  if (valid.isErr()) return null;
  const spec = valid.value;
  return {
    id: raw['id'],
    name,
    spec: { terms: spec.terms.map((t) => ({ count: t.count, sides: t.sides, color: t.color })), modifier: spec.modifier },
  };
}

export type PatternFailure = 'invalid' | 'full' | 'missing';
export type PatternsResult = { readonly ok: true; readonly items: readonly Pattern[] } | { readonly ok: false; readonly reason: PatternFailure };

interface PatternInput {
  readonly name: string;
  readonly spec: RollSpec;
}

/** 末尾に足す。式が合わなければ invalid・件数が上限なら full */
export function addPattern(items: readonly Pattern[], input: PatternInput, newId: () => string): PatternsResult {
  if (validateSpec(input.spec).isErr()) return { ok: false, reason: 'invalid' };
  if (items.length >= MAX_PATTERNS) return { ok: false, reason: 'full' };
  return { ok: true, items: [...items, { id: newId(), name: normalizePatternName(input.name), spec: input.spec }] };
}

/** 同じ位置のまま、名前と式を替える。ID が無ければ missing・式が合わなければ invalid */
export function updatePattern(items: readonly Pattern[], id: string, input: PatternInput): PatternsResult {
  if (!items.some((p) => p.id === id)) return { ok: false, reason: 'missing' };
  if (validateSpec(input.spec).isErr()) return { ok: false, reason: 'invalid' };
  return { ok: true, items: items.map((p) => (p.id === id ? { id, name: normalizePatternName(input.name), spec: input.spec } : p)) };
}

/** 1 件消す。ID が無ければ同じ参照を返す */
export function removePattern(items: readonly Pattern[], id: string): readonly Pattern[] {
  return items.some((p) => p.id === id) ? items.filter((p) => p.id !== id) : items;
}

/** 手を付けていない初めの札か（ID が初めの札で、式も初めのまま） */
function isUntouchedInitial(pattern: Pattern): boolean {
  const initial = INITIAL_PATTERNS.find((p) => p.id === pattern.id);
  return initial !== undefined && JSON.stringify(initial.spec) === JSON.stringify(pattern.spec);
}

/**
 * 画面に見せる順。使う人のもの（保存した・式を直した・名前を付けた）を前、手を付けていない初めの札を後ろにする。
 * それぞれの中は渡された並びのまま。端末の保存の並びは変えない。
 */
export function orderForDisplay(items: readonly Pattern[]): readonly Pattern[] {
  const untouched = (p: Pattern): boolean => p.name === '' && isUntouchedInitial(p);
  return [...items.filter((p) => !untouched(p)), ...items.filter(untouched)];
}

/**
 * 組んでいる式をこのパターンの式に置き換える（足し込まない）。色は保存したとおり。
 * 手を付けていない初めの札だけは、今のよく使う式と同じく、その面の覚えた色を使う。この画面で使った色の控えは残す。
 */
export function applyPattern(draft: Draft, pattern: Pattern): Draft {
  if (isUntouchedInitial(pattern)) {
    const term = pattern.spec.terms[0];
    if (term !== undefined) return applyPreset(draft, { count: term.count, sides: term.sides });
  }
  return { spec: pattern.spec, faceColors: draft.faceColors, usedColors: draft.usedColors };
}
