/**
 * 選ぶ画面（#735 設計 §4.3・#764）。盤に縦線と横線を全員へ見せ、上の名前の札で列を選ぶ。下の行き先は開くまで伏せた札（「？」）。
 *
 * - 割り振る人は、空いている列の札を押して選び、自分の列の札を押して外す。自分が持てる数（`claimableCount`）に達したら空いている列は押せない
 * - **割り振る人でない人（始めた後に来た人・外された人）は見るだけ**（札を押せない）
 * - 「のこりをランダムに決める」「やり直す」は、あみだを開いている参加者なら誰でも押せる（設計 A11）
 * - **伏せない回**は、選ぶ段から各縦線の下に行き先が並ぶ（`slots` から）。下の札を押すと、その行き先に着く道を太い線・● / ◆ で示す（#784）。
 *   **伏せる回**は、下の札は「？」のまま、行き先の名前の並びだけを知らせに出す（どの縦線かは開くまで分からない）
 */
import { useId, useState } from 'react';
import { claimableCount, type RoundView } from '@tasuki/amida-core';
import { FILL_BUTTON, NO_DUTY_LABEL, PICKING_HEADING, RESET_BUTTON, VIEW_ONLY_TEXT, poolText, remainingText, startedByText } from '../copy';
import { AmidaFrame } from './AmidaFrame';
import { Board } from './Board';
import { ResultActionsGhost } from './ResultExport';

export interface PickingPanelProps {
  readonly round: RoundView;
  readonly selfId: string | null;
  readonly canOperate: boolean;
  onClaim(line: number): void;
  onUnclaim(line: number): void;
  onFill(): void;
  onReset(): void;
}

/** 縦線の下の行き先（伏せない回だけ。`slots[下の位置]` = 行き先の番号）。伏せる回は `null`（札をかぶせたまま） */
export function bottomsOf(round: RoundView): (string | null)[] | null {
  return round.slots === undefined ? null : round.slots.map((destination) => round.destinations[destination] ?? null);
}

export function PickingPanel({ round, selfId, canOperate, onClaim, onUnclaim, onFill, onReset }: PickingPanelProps) {
  const headingId = useId();
  const isMember = selfId !== null && round.members.some((member) => member.id === selfId);
  // あと選べる数はサーバーと同じ式（枠と、ほかの人の取り分を空きに残すこと。amida-core の claimableCount）
  const remaining =
    selfId === null
      ? 0
      : claimableCount(
          round.lines.map((line) => line.owner),
          round.members.map((member) => member.id),
          selfId,
        );
  const canPress = (line: number): boolean => {
    const owner = round.lines[line]?.owner ?? null;
    return canOperate && isMember && (owner === selfId || (owner === null && remaining > 0));
  };
  const onPress = (line: number): void => (round.lines[line]?.owner === selfId ? onUnclaim(line) : onClaim(line));
  // 伏せる回は名前の一覧を知らせに出す。伏せない回は縦線の下に並ぶので出さない
  const pool = round.hidden ? round.destinations.map((name) => name ?? NO_DUTY_LABEL).join('・') : null;
  const bottoms = bottomsOf(round);
  const [traced, setTraced] = useState<{ readonly seq: number; readonly line: number | null }>({ seq: round.seq, line: null });
  const selectedLine = traced.seq === round.seq ? traced.line : null;

  return (
    <AmidaFrame
      step="picking"
      heading={PICKING_HEADING}
      headingId={headingId}
      tools={
        <button type="button" className="ui-button ui-button--quiet ui-button--sm" disabled={!canOperate} onClick={onReset}>
          {RESET_BUTTON}
        </button>
      }
      readout={
        <>
          <span>{startedByText(round.seq, round.startedBy.name)}</span>
          <span>{isMember ? remainingText(remaining) : VIEW_ONLY_TEXT}</span>
          {pool !== null && <span className="amida-pool">{poolText(pool)}</span>}
        </>
      }
      actions={
        <button type="button" className="ui-button" disabled={!canOperate} onClick={onFill}>
          {FILL_BUTTON}
        </button>
      }
      actionsGhost={<ResultActionsGhost />}
    >
      <Board
        round={round}
        mode="picking"
        selfId={selfId}
        selectedLine={selectedLine}
        onSelect={(line) => setTraced({ seq: round.seq, line })}
        canPress={canPress}
        onPress={onPress}
        animate={false}
        initialElapsedMs={0}
        bottoms={bottoms}
      />
    </AmidaFrame>
  );
}
