/**
 * 最近のメンツ（#672）の画面の判断。React にも I/O にも依存しない。
 * 残す中身はいまの状態（ゲストの名前・決め方・選ぶ人数）から作り、戻すときは、いまの状態と違うものだけを直す。
 */
import { MAX_PICK, type RouletteMode, type RouletteView } from '@tasuki/roulette-core';
import { MODE_NAME } from './result-markdown';
import { RECENT_MODE_KEPT_TEXT, recentSettingText } from './copy';
import { modeOf, pickCountOf } from './roulette-view';

/**
 * 最近のメンツの 1 件。形はここ（純粋判断）が持ち、保存の層（`storage/recent.ts`・端末 I/O）が読んで同じ名前で出し直す
 * （純粋判断は端末 I/O を読まない。層の向き・#723）。
 */
export interface RecentGroup {
  readonly id: string;
  /** 最後に回した時刻（壁時計の ms）。並びと表示にだけ使う */
  readonly usedAtMs: number;
  /** 回したときのゲストの名前（正規化済み・並びのまま） */
  readonly names: readonly string[];
  /** 選ぶ人数（1〜MAX_PICK） */
  readonly pickCount: number;
  /** 決め方 */
  readonly method: RouletteMode;
}

/** 同じ中身かを比べる部分 */
export type RecentContent = Pick<RecentGroup, 'names' | 'pickCount' | 'method'>;

/**
 * 回したときに残す中身。ゲストがいなければ戻す名前が無いので残さない（null）。外した人・名簿の人（参加者）は覚えない（外したゲストは名前の列に入れない。全員外していれば残さない）。
 * 選ぶ人数は 1 回で決めるときだけ意味がある（順番に回す・止めて決めるは 1 人ずつ）ので、ほかは 1 に揃えて、同じ中身を同じ項目にまとめる。
 */
export function recentContentOf(view: RouletteView): RecentContent | null {
  const excluded = new Set(view.excluded);
  const names = view.guests.filter((g) => !excluded.has(g.id)).map((g) => g.name);
  if (names.length === 0) return null;
  const method = modeOf(view);
  const pick = Math.min(Math.max(Math.trunc(pickCountOf(view)), 1), MAX_PICK);
  return { names, method, pickCount: method === 'once' ? pick : 1 };
}

/**
 * いま届いた状態が、新しく回し始めた回転か（最近のメンツに残す時）。
 * 回転の通し番号が前に見たものと違えば新しい回転。**入った直後にもう終わっている回転は、いま回したものではない**ので残さない
 * （再読み込みで時刻だけ新しくなるのを避ける）。`handledSeq` は最後に見た通し番号（まだ何も見ていなければ undefined）。
 */
export function startedSpinSeq(view: RouletteView | null, handledSeq: number | null | undefined): number | null {
  const spin = view?.spin ?? null;
  if (spin === null) return null;
  if (spin.seq === handledSeq) return null;
  // 押して止める回転は、押して早く止めても durationMs が 30 秒のまま。止まっていれば終わった回転として扱う
  const finished = spin.elapsedMs >= spin.durationMs || (spin.press?.stop ?? null) !== null;
  if (handledSeq === undefined && finished) return null;
  return spin.seq;
}

/**
 * いま届いた組が、新しく分けたものか（#940）。扱いは回転（`startedSpinSeq`）と同じ: 通し番号が前に見たものと違えば新しい。
 * **初めて組に分ける状態を見たときだけ**、終わっている結果（次を引けない時間が過ぎている）は残さない。
 * `handledSeq` は最後に見た通し番号（組に分ける状態をまだ見ていなければ undefined・見たが結果が無ければ null）。
 */
export function startedGroupSeq(view: RouletteView, handledSeq: number | null | undefined): number | null {
  const result = view.grouping?.result ?? null;
  if (result === null || result.seq === handledSeq) return null;
  if (handledSeq === undefined && result.elapsedMs >= result.durationMs) return null;
  return result.seq;
}

/** 札の脇に出す、決め方と選ぶ人数（1 回で決めるときだけ人数を添える） */
export function recentSettingOf(group: Pick<RecentGroup, 'method' | 'pickCount'>): string {
  return recentSettingText(MODE_NAME[group.method], group.method === 'once' ? group.pickCount : null);
}

/** 順番に回す回の途中で、残した決め方が違うために決め方を戻さなかったとき、入れた知らせの末尾に添える（。で区切る） */
export function modeKeptText(notice: string, group: Pick<RecentGroup, 'method'>, view: RouletteView, inRound: boolean): string {
  if (!inRound || group.method === modeOf(view)) return notice;
  return notice === '' ? RECENT_MODE_KEPT_TEXT : `${notice}。${RECENT_MODE_KEPT_TEXT}`;
}

/** 戻すときに、名前のほかに直す設定。null は直さない */
export interface RestoreSettings {
  mode: RouletteMode | null;
  pickCount: number | null;
}

/**
 * 決め方・選ぶ人数を戻す計画（既存の `roulette.mode.set`・`roulette.pick.set` で戻す。新しい通信は作らない）。
 * **順番に回す回の途中は決め方を戻さない**（サーバーも拒む。名前と人数だけ戻す）。
 * 選ぶ人数は、残した決め方が 1 回で決めるときだけ（ほかの決め方は 1 人ずつで、人数に意味が無い）。
 */
export function restoreSettingsOf(group: Pick<RecentGroup, 'method' | 'pickCount'>, view: RouletteView, inRound: boolean): RestoreSettings {
  const mode = group.method !== modeOf(view) && !inRound ? group.method : null;
  const pickCount = group.method === 'once' && pickCountOf(view) !== group.pickCount ? group.pickCount : null;
  return { mode, pickCount };
}
