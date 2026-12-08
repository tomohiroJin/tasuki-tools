/**
 * 選ぶ画面（#735・設計 §4.3）。列（縦線）を横に並べ、上に持ち主の名前、下に行き先（伏せていれば「？」）を出す。
 *
 * - 割り振る人は、空いている列を押して選び、自分の列を押して外す。自分が持てる数（`quota`）に達したら空いている列は押せない
 * - **割り振る人でない人（始めた後に来た人・外された人）は見るだけ**（列を押せない）
 * - 「ランダムに当てはめる」「やり直す」は、あみだを開いている参加者なら誰でも押せる（設計 A11）
 * - 狭い幅では列の並びを横に送れる（`.amida-lines` の横のスクロール）
 */
import { claimableCount, type RoundView } from '@tasuki/amida-core';
import {
  FILL_BUTTON,
  NO_DUTY_LABEL,
  FREE_LINE,
  HIDDEN_DESTINATION,
  LINES_LABEL,
  PICKING_HEADING,
  PICKING_LEAD,
  RESET_BUTTON,
  VIEW_ONLY_TEXT,
  lineButtonLabel,
  remainingText,
  startedByText,
} from '../copy';

export interface PickingPanelProps {
  readonly round: RoundView;
  readonly selfId: string | null;
  readonly canOperate: boolean;
  onClaim(line: number): void;
  onUnclaim(line: number): void;
  onFill(): void;
  onReset(): void;
}

/** 列の下に出す行き先。伏せていれば（キーが無ければ）「？」、行き先の無い列は「お休み」 */
function bottomLabelOf(round: RoundView, line: number): string {
  if (round.destinations === undefined) return HIDDEN_DESTINATION;
  return round.destinations[line] ?? NO_DUTY_LABEL;
}

export function PickingPanel({ round, selfId, canOperate, onClaim, onUnclaim, onFill, onReset }: PickingPanelProps) {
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
  const nameOf = (id: string): string => round.members.find((member) => member.id === id)?.name ?? '';

  return (
    <section className="ui-panel ui-stack amida-picking" aria-labelledby="amida-picking-heading">
      <h2 id="amida-picking-heading">{PICKING_HEADING}</h2>
      <p className="ui-note">{startedByText(round.seq, round.startedBy.name)}</p>
      <p className="ui-note">{PICKING_LEAD}</p>
      <p className="ui-note amida-notice" aria-live="polite">
        {isMember ? remainingText(remaining) : VIEW_ONLY_TEXT}
      </p>
      <div className="amida-scroll">
        <ol className="amida-lines" aria-label={LINES_LABEL}>
          {round.lines.map((line, index) => {
            const own = line.owner !== null && line.owner === selfId;
            const free = line.owner === null;
            const ownerText = free ? FREE_LINE : nameOf(line.owner!);
            const bottom = bottomLabelOf(round, index);
            const pressable = canOperate && isMember && (own || (free && remaining > 0));
            return (
              <li key={index} className="amida-line-item">
                <button
                  type="button"
                  className={own ? 'amida-line amida-line--own' : free ? 'amida-line' : 'amida-line amida-line--taken'}
                  aria-label={lineButtonLabel(index + 1, ownerText, bottom)}
                  aria-pressed={own}
                  disabled={!pressable}
                  onClick={() => (own ? onUnclaim(index) : onClaim(index))}
                >
                  <span className="amida-line-owner">{ownerText}</span>
                  <span className="amida-line-bar" aria-hidden="true" />
                  <span className="amida-line-destination">{bottom}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="ui-actions">
        <button type="button" className="ui-button ui-button--secondary" disabled={!canOperate} onClick={onReset}>
          {RESET_BUTTON}
        </button>
        <button type="button" className="ui-button" disabled={!canOperate} onClick={onFill}>
          {FILL_BUTTON}
        </button>
      </div>
    </section>
  );
}
