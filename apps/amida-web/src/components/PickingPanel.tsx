/**
 * 選ぶ画面（#735 設計 §4.3・#764）。盤に縦線と横線を全員へ見せ、上の名前の札で列を選ぶ。下の行き先は開くまで伏せた札（「？」）。
 *
 * - 割り振る人は、空いている列の札を押して選び、自分の列の札を押して外す。自分が持てる数（`claimableCount`）に達したら空いている列は押せない
 * - **割り振る人でない人（始めた後に来た人・外された人）は見るだけ**（札を押せない）
 * - 「のこりをランダムに決める」「やり直す」は、あみだを開いている参加者なら誰でも押せる（設計 A11）
 * - 伏せない回は、下の札は伏せたまま、行き先の名前の並びを知らせに出す（どの位置かは開くまで無い）
 */
import { useId } from 'react';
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
  const pool = round.destinations === undefined ? null : round.destinations.map((name) => name ?? NO_DUTY_LABEL).join('・');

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
        selectedLine={null}
        onSelect={() => undefined}
        canPress={canPress}
        onPress={onPress}
        animate={false}
        initialElapsedMs={0}
        bottoms={null}
      />
    </AmidaFrame>
  );
}
