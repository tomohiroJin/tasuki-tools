import type { Grouping, RouletteMode } from '@tasuki/roulette-core';
import { GROUPS_NOTE, MODE_GROUPS, MODE_HEADING, MODE_ONCE, MODE_ORDER, MODE_PRESS, ONCE_NOTE, ORDER_NOTE, ORDER_RESET_BUTTON, PRESS_NOTE } from '../copy';
import { GroupingPicker } from './GroupingPicker';
import { PickCountPicker } from './PickCountPicker';

const MODES: readonly { mode: RouletteMode; label: string }[] = [
  { mode: 'once', label: MODE_ONCE },
  { mode: 'order', label: MODE_ORDER },
  { mode: 'press', label: MODE_PRESS },
  { mode: 'groups', label: MODE_GROUPS },
];

const NOTE: Record<RouletteMode, string> = { once: ONCE_NOTE, order: ORDER_NOTE, press: PRESS_NOTE, groups: GROUPS_NOTE };

interface Props {
  mode: RouletteMode;
  /** 操作を受け付けない間（切断中・回転中） */
  locked: boolean;
  /** 順番に回す回の途中（決め方を変えられない・#401 順番に回す T8） */
  inRound: boolean;
  onMode: (mode: RouletteMode) => void;
  /** 1 回で決めるとき: 選ぶ人数 */
  pickCount: number;
  onPickCount: (count: number) => void;
  /** 順番に回すとき: 進み具合と、最初からやり直せるか */
  orderProgress: string;
  canResetOrder: boolean;
  onResetOrder: () => void;
  /** 組に分けるとき: 分け方（ほかの決め方では null） */
  grouping: Grouping | null;
  poolCount: number;
  onGrouping: (grouping: Grouping) => void;
}

/**
 * 脇の「決め方」（#401 順番に回す T9・spec §5.4）。見出し → 決め方のボタン → 選んだ決め方の説明・設定・進み具合。
 * **選んだ決め方のものだけを出す**（設定と進み具合が入る人の一覧の上下に散らばっていた）。
 * ボタンは選ぶ人数と同じ副のボタン（`--sm`）に `aria-pressed`。決め方が 3 つ以上（#401 押して止める・#940 組に分ける）なので、どの幅でも縦 1 列に並べる。
 * 押して止めるときは 1 人だけを決めるので、選ぶ人数も出さない。
 */
export function ModePanel({
  mode,
  locked,
  inRound,
  onMode,
  pickCount,
  onPickCount,
  orderProgress,
  canResetOrder,
  onResetOrder,
  grouping,
  poolCount,
  onGrouping,
}: Props) {
  return (
    <section className="ui-panel roulette-mode" aria-labelledby="roulette-mode-heading">
      <h2 id="roulette-mode-heading">{MODE_HEADING}</h2>
      <div className="roulette-pick-options roulette-mode-options" role="group" aria-labelledby="roulette-mode-heading">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            className="ui-button ui-button--secondary ui-button--sm"
            aria-pressed={mode === m.mode}
            // 回の途中は変えられない（サーバーも拒む）。選んでいる方は押しても何も起きない
            disabled={locked || (inRound && mode !== m.mode)}
            onClick={() => onMode(m.mode)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="roulette-mode-body">
        <p className="roulette-mode-note">{NOTE[mode]}</p>
        {mode === 'groups' && grouping !== null ? (
          <GroupingPicker value={grouping} poolCount={poolCount} disabled={locked} onPick={onGrouping} />
        ) : mode === 'press' ? null : mode === 'order' ? (
          <div className="roulette-foot">
            <p>{orderProgress}</p>
            <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={locked || !canResetOrder} onClick={onResetOrder}>
              {ORDER_RESET_BUTTON}
            </button>
          </div>
        ) : (
          <PickCountPicker value={pickCount} disabled={locked} onPick={onPickCount} />
        )}
      </div>
    </section>
  );
}
