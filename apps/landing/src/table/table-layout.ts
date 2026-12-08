import { ZONES, type ZoneId } from './zones.js';

/** 区画の中身（札と小道具）。札・小道具の型は呼び出し側のものをそのまま通す。 */
export interface ZoneContent<C, P> {
  readonly zone: (typeof ZONES)[number];
  readonly cards: readonly C[];
  readonly props: readonly P[];
}

/**
 * 札と小道具を区画へ割る（#739）。純粋な関数で、`TOOLS`・`OFF_HAND_TOOLS` を直接読まず、受け取る。
 *
 * - 区画の並びは `ZONES` の順（札に最初に出た順にしない）。区画の中の並びは渡された並びのまま
 * - 札も小道具も 1 つも無い区画は出さない（見出しだけの空の区画を描かない）
 * - 小道具は、その `zone` の区画の `props` にだけ入る
 */
export function tableLayout<C extends { readonly zone: ZoneId }, P extends { readonly zone: ZoneId }>(
  cards: readonly C[],
  props: readonly P[],
): { readonly zones: readonly ZoneContent<C, P>[] } {
  const zones = ZONES.map((zone) => ({
    zone,
    cards: cards.filter((card) => card.zone === zone.id),
    props: props.filter((prop) => prop.zone === zone.id),
  })).filter((content) => content.cards.length > 0 || content.props.length > 0);
  return { zones };
}
