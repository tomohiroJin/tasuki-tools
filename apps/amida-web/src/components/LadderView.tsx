/**
 * あみだの図（#735・設計 §4.4）。SVG で列・横線・上の名前・下の行き先と、全部の列を同時にたどる線を描く。
 *
 * - たどる線は CSS のアニメーション（`stroke-dashoffset`）で、長さは `durationMs`。**途中で入った人は経過の位置から描く**
 *   （負の `animation-delay` に、その回を最初に受け取ったときの経過を渡す。基準は `useRevealClock` が回ごとに 1 度だけ決める）
 * - 動きを減らす設定・演出が終わった後は、たどる線を描き終えた姿で置く（アニメーションを付けない）
 * - 図は目で追うためのもの。結果は表（`ResultTable`）が字で持つので、図の名前は短くする
 * - 狭い幅では横に送れる（`.amida-scroll`）
 */
import type { CSSProperties } from 'react';
import type { RoundView } from '@tasuki/amida-core';
import { NO_DUTY_LABEL, ladderLabel } from '../copy';
import { columnX, ladderBox, pathOf, rowY, shortLabel, traceLine } from '../ladder/geometry';

export interface LadderViewProps {
  readonly round: RoundView;
  /** 動かす（false なら描き終えた姿で置く） */
  readonly animate: boolean;
  /** 描き始めの経過（ms） */
  readonly initialElapsedMs: number;
}

export function LadderView({ round, animate, initialElapsedMs }: LadderViewProps) {
  const result = round.result;
  if (result === undefined) return null;
  const lineCount = round.lineCount;
  const box = ladderBox(lineCount, result.rows);
  const nameOf = (id: string | null): string => (id === null ? '' : (round.members.find((member) => member.id === id)?.name ?? ''));
  const timing = {
    '--amida-trace-ms': `${result.durationMs}ms`,
    '--amida-trace-delay': `${-initialElapsedMs}ms`,
  } as CSSProperties;

  return (
    <div className="amida-scroll">
      <svg
        className="amida-ladder"
        role="img"
        aria-label={ladderLabel(round.seq)}
        width={box.width}
        height={box.height}
        viewBox={`0 0 ${box.width} ${box.height}`}
        data-animate={animate ? 'true' : 'false'}
      >
        {round.lines.map((line, column) => (
          <g key={`col-${column}`}>
            <text className="amida-ladder-name" x={columnX(column)} y={box.top - 12} textAnchor="middle">
              {shortLabel(nameOf(line.owner))}
            </text>
            <line className="amida-ladder-rail" x1={columnX(column)} y1={box.top} x2={columnX(column)} y2={box.bottom} />
            <text className="amida-ladder-destination" x={columnX(column)} y={box.bottom + 22} textAnchor="middle">
              {shortLabel(round.destinations?.[column] ?? NO_DUTY_LABEL)}
            </text>
          </g>
        ))}
        {result.rungs.map((rung, i) => (
          <line
            key={`rung-${i}`}
            className="amida-ladder-rung"
            x1={columnX(rung.left)}
            y1={rowY(rung.row, box)}
            x2={columnX(rung.left + 1)}
            y2={rowY(rung.row, box)}
          />
        ))}
        {round.lines.map((_, start) => (
          <path
            key={`trace-${start}`}
            className={animate ? 'amida-ladder-trace amida-ladder-trace--moving' : 'amida-ladder-trace'}
            d={pathOf(traceLine(result.rungs, result.rows, lineCount, start).points)}
            pathLength={1}
            style={animate ? timing : undefined}
          />
        ))}
      </svg>
    </div>
  );
}
