/**
 * 選ぶ画面（#735 設計 §4.3・#764）。盤に縦線と横線を全員へ見せ、上の名前の札で列を選ぶ。下の行き先は開くまで伏せた札（「？」）。
 *
 * - 割り振る人は、空いている列の札を押して選び、自分の列の札を押して外す。自分が持てる数（`claimableCount`）に達したら空いている列は押せない
 * - **割り振る人でない人（始めた後に来た人・外された人）は見るだけ**（札を押せない）
 * - 「のこりをランダムに決める」「やり直す」は、あみだを開いている参加者なら誰でも押せる（設計 A11）
 * - **伏せない回**は、選ぶ段から各縦線の下に行き先が並ぶ（`slots` から）。下の札を押すと、その行き先に着く道を太い線・● / ◆ で示す（#784）。
 *   **伏せる回**は、下の札は「？」のまま、行き先の名前の並びだけを知らせに出す（どの縦線かは開くまで分からない）
 */
import { useId, useState, type KeyboardEvent } from 'react';
import { claimableCount, type RoundView } from '@tasuki/amida-core';
import { FILL_BUTTON, FREE_LINE, NO_DUTY_LABEL, PICKING_HEADING, POOL_BUTTON, POOL_NOTE, RESET_BUTTON, VIEW_ONLY_TEXT, remainingText, startedByText, traceReadoutText } from '../copy';
import { traceLine } from '../ladder/geometry';
import { AmidaFrame } from './AmidaFrame';
import { Board } from './Board';
import { useWideLayout } from '../hooks/use-wide-layout';
import { ResultActionsGhost, ResultTakeawayGhost } from './ResultExport';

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

/** Esc で行き先の一覧を閉じる（開いた札へフォーカスを戻す） */
function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>): void {
  if (event.key !== 'Escape' || !event.currentTarget.open) return;
  event.preventDefault();
  event.currentTarget.open = false;
  event.currentTarget.querySelector('summary')?.focus();
}

export function PickingPanel({ round, selfId, canOperate, onClaim, onUnclaim, onFill, onReset }: PickingPanelProps) {
  const headingId = useId();
  const wide = useWideLayout();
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
  // 伏せる回は名前の一覧を脇（見出しの行の札から開く一覧）に出す。伏せない回は縦線の下に並ぶので出さない。
  // 知らせに入れると、行き先の多い回で知らせが伸びて盤が縮み、段の間で盤の高さが動く
  const pool = round.hidden ? round.destinations.map((name) => name ?? NO_DUTY_LABEL) : null;
  const bottoms = bottomsOf(round);
  const [traced, setTraced] = useState<{ readonly seq: number; readonly line: number | null }>({ seq: round.seq, line: null });
  const selectedLine = traced.seq === round.seq ? traced.line : null;
  // 下の札を押したときの知らせ（結果の段と同じ「名前（N 列目）→ 行き先」）。選ぶ前に、どの列がどの行き先に着くかが字でも分かる
  const tracedText = (() => {
    if (bottoms === null || selectedLine === null) return null;
    const end = traceLine(round.ladder.rungs, round.ladder.rows, round.lineCount, selectedLine).end;
    const owner = round.lines[selectedLine]?.owner ?? null;
    const name = owner === null ? FREE_LINE : (round.members.find((member) => member.id === owner)?.name ?? FREE_LINE);
    return traceReadoutText(name, selectedLine + 1, bottoms[end] ?? NO_DUTY_LABEL);
  })();

  return (
    <AmidaFrame
      step="picking"
      heading={PICKING_HEADING}
      headingId={headingId}
      tools={
        <>
          {pool !== null && (
            <details className="amida-pool" onKeyDown={closeOnEscape}>
              <summary className="ui-button ui-button--quiet ui-button--sm">{POOL_BUTTON}</summary>
              <div className="amida-pool-panel">
                <p className="ui-note">{POOL_NOTE}</p>
                <ol className="amida-pool-list">
                  {pool.map((name, index) => (
                    <li key={index}>{name}</li>
                  ))}
                </ol>
              </div>
            </details>
          )}
          <button type="button" className="ui-button ui-button--quiet ui-button--sm" disabled={!canOperate} onClick={onReset}>
            {RESET_BUTTON}
          </button>
        </>
      }
      readout={
        <>
          <span>{startedByText(round.seq, round.startedBy.name)}</span>
          <span>{isMember ? remainingText(remaining) : VIEW_ONLY_TEXT}</span>
          {tracedText !== null && <span className="amida-traced">{tracedText}</span>}
        </>
      }
      actions={
        <button type="button" className="ui-button" disabled={!canOperate} onClick={onFill}>
          {FILL_BUTTON}
        </button>
      }
      actionsGhost={<ResultActionsGhost />}
      stripExtra={wide ? <ResultTakeawayGhost /> : undefined}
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
