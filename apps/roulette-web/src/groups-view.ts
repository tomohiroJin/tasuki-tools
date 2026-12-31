/**
 * 組に分ける（#940）の画面の判断（`docs/adr/0015` MUST 1）。React にも I/O にも依存しない。
 * 盤は使わないので、舞台の一言・ボタン・札はここが決める。
 */
import { MAX_WHEEL, groupSizesOf, type Grouping, type RouletteView } from '@tasuki/roulette-core';
import {
  GROUPS_AGAIN_BUTTON,
  GROUPS_BUTTON,
  GROUPS_IDLE,
  GROUPS_REPEATED,
  GROUPS_TOO_MANY_TEXT,
  groupSpokenText,
  groupsDoneText,
  groupsSpunByText,
  groupsTooFewText,
} from './copy';

/** 分けた組（名前だけ・引いた時点のもの） */
export interface GroupsStage {
  button: { label: string; disabled: boolean };
  caption: string;
  /** 読み上げにだけ足す文（誰がどの組か） */
  captionHidden: string;
  /** 札に出す組。まだ分けていなければ null */
  result: { seq: number; groups: { id: string; name: string }[][] } | null;
}

/** この分け方で分けられる最少の人数（2 組以上・どの組も 2 人以上） */
export function minPeopleFor(grouping: Grouping): number {
  let n = 1;
  while (n < MAX_WHEEL && groupSizesOf(n, grouping) === null) n++;
  return n;
}

export function groupsStageOf(input: {
  view: RouletteView;
  poolCount: number;
  operable: boolean;
  /** 分けた直後で、次を引けない間 */
  holding: boolean;
}): GroupsStage {
  const { view, poolCount, operable, holding } = input;
  const grouping = view.grouping ?? { by: 'size' as const, value: 2, result: null };
  const result = grouping.result;
  const tooFew = groupSizesOf(poolCount, grouping) === null;
  const tooMany = poolCount > MAX_WHEEL;
  const button = { label: result === null ? GROUPS_BUTTON : GROUPS_AGAIN_BUTTON, disabled: !operable || holding || tooFew || tooMany };
  // 分けられない理由。結果が出た後も添える（ボタンが押せない理由が分からなくならない）
  const reason = tooMany ? GROUPS_TOO_MANY_TEXT : tooFew ? groupsTooFewText(minPeopleFor(grouping)) : null;
  if (result === null) return { button, caption: reason ?? GROUPS_IDLE, captionHidden: '', result };
  const caption = [groupsDoneText(result.groups.length), result.repeated > 0 ? GROUPS_REPEATED : null, reason]
    .filter((text) => text !== null)
    .join('。');
  const spoken = result.groups.map((g, i) => groupSpokenText(i + 1, ...g.map((e) => e.name)));
  return {
    button,
    caption,
    captionHidden: `。${[groupsSpunByText(result.spunBy), ...spoken].join('。')}`,
    result: { seq: result.seq, groups: result.groups },
  };
}
