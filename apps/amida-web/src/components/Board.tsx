/**
 * あみだの盤（#764）。縦線・横線を SVG で描き、上の名前・下の行き先を象牙の札（ボタン）で重ねる。
 *
 * - **盤は舞台いっぱいに置き、横には送らない。** 列が取れる幅では縦の盤、取れなければ横倒し（`ladder/geometry.ts` の `layoutBoard`）。
 *   高さが足りない時（札の帯を取ると縦線が下限を割る時）も横倒しへ落ちる
 *   舞台の大きさは `ResizeObserver` で測る
 * - 3 つの見せ方（`mode`）: 選ぶ（縦線と横線は全員に見える・下の行き先は、伏せる回は伏せた札・伏せない回は行き先の札で、押すとその道を示す）・たどる（全員の道を同時に描く・自分の道を太く）・
 *   結果（名前か行き先を押すと、その人の道を太い線・暗い縁・始まりの ●・終わりの ◆ で示す。色だけに頼らない）
 * - SVG は読み上げに出さない（`aria-hidden`）。中身は札・知らせ・一覧が字で持つ
 * - 札は名前の並びと行き先の並びを、それぞれ 1 つのタブ止まりにして、矢印で動かす（縦の盤は ←→・横倒しは ↑↓）
 * - 横倒しで行が舞台に収まらないときは、選んだ道の始まりと終わりが見えるよう舞台を送る
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import type { RoundView } from '@tasuki/amida-core';
import {
  FREE_LINE,
  HIDDEN_DESTINATION,
  HIDDEN_FOOT_LABEL,
  DESTINATIONS_LIST_LABEL,
  LINES_LABEL,
  NAMES_LIST_LABEL,
  NO_DUTY_LABEL,
  footTraceLabel,
  headTraceLabel,
  ladderLabel,
  lineButtonLabel,
} from '../copy';
import { layoutBoard, pathD, rungLevel, scrollTarget, toPoint, traceLine, verticalLength, type BoardLayout } from '../ladder/geometry';

export type BoardMode = 'picking' | 'tracing' | 'result';

export interface BoardProps {
  readonly round: RoundView;
  readonly mode: BoardMode;
  readonly selfId: string | null;
  /** 道を示している列（結果の段・伏せない回の選ぶ段） */
  readonly selectedLine: number | null;
  /** 名前か行き先を押した（`null` で外す）。結果の段と、伏せない回の選ぶ段（下の札） */
  onSelect(line: number | null): void;
  /** 選ぶ: その列を押せるか */
  canPress(line: number): boolean;
  /** 選ぶ: 空いている列を取る・自分の列を外す */
  onPress(line: number): void;
  /** たどる演出を動かす */
  readonly animate: boolean;
  /** 描き始めの経過（ms） */
  readonly initialElapsedMs: number;
  /** 下の位置ごとの行き先（出すときだけ。`null` は行き先の無い位置。`null` 全体なら伏せた札） */
  readonly bottoms: readonly (string | null)[] | null;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** 測れない環境（試験）の既定の大きさ */
const FALLBACK: Size = { width: 720, height: 384 };

function useBoxSize(ref: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const read = (): void => {
      setSize((current) => (current.width === el.clientWidth && current.height === el.clientHeight ? current : { width: el.clientWidth, height: el.clientHeight }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** 字の大きさの倍率（ブラウザの字の大きさ ÷ 16px）。札の大きさを字に合わせる */
function fontScale(): number {
  const px = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(px) && px > 0 ? px / 16 : 1;
}

/** 縦書きのとき、数字は横に組む（「朝会の進行 12」の 12 を 1 字分に） */
function DestinationText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\d+)/).map((part, i) =>
        part === '' ? null : /^\d+$/.test(part) ? (
          <span key={i} className="tcu">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** 名前の並び・行き先の並びの「1 つのタブ止まり」と矢印の移動 */
function useRoving(orient: 'v' | 'h', enabled: readonly boolean[], preferred: number | null) {
  const [current, setCurrent] = useState<number | null>(null);
  const firstEnabled = enabled.findIndex(Boolean);
  const wanted = current ?? preferred;
  const stop = wanted !== null && enabled[wanted] === true ? wanted : firstEnabled;
  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>): void => {
    const forward = orient === 'v' ? 'ArrowRight' : 'ArrowDown';
    const backward = orient === 'v' ? 'ArrowLeft' : 'ArrowUp';
    if (![forward, backward, 'Home', 'End'].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (items.length === 0 || at < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, at + (event.key === forward ? 1 : -1)));
    event.preventDefault();
    items[next]?.focus();
  };
  return { stop, onFocusItem: (index: number) => setCurrent(index), onKeyDown };
}

export function Board({ round, mode, selfId, selectedLine, onSelect, canPress, onPress, animate, initialElapsedMs, bottoms }: BoardProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const measured = useBoxSize(hostRef);
  const count = round.lineCount;
  const rows = round.ladder.rows;
  const width = measured.width > 0 ? measured.width : FALLBACK.width;
  const height = measured.height > 0 ? measured.height : FALLBACK.height;
  const measuredWidth = measured.width;
  const nameOf = (id: string | null): string => (id === null ? FREE_LINE : (round.members.find((member) => member.id === id)?.name ?? ''));
  const revealed = mode === 'result';
  // 下の札に行き先を出すか。**呼び出し側が決める**: 伏せない回は選ぶ段から（`slots`）、伏せる回は結果の段だけ（#784）。
  // たどる間は、出していても押せない札にする（追う道は自分の道）
  const showFeet = bottoms !== null;
  const tracing = mode === 'tracing';
  // 縦書きにする札の長さ（最長の名前・行き先）。細い列の札を、字が欠けない高さにする
  // 名前の札は、持ち主が決まっていく間も札の高さが変わらないよう、全員の名前（と空きの札）のうち最長で決める（向きも段で変わらない）
  const headLength = Math.max(verticalLength(FREE_LINE), ...round.members.map((member) => verticalLength(member.name)));
  const footLength = showFeet ? Math.max(1, ...bottoms.map((text) => verticalLength(text ?? NO_DUTY_LABEL))) : verticalLength(HIDDEN_DESTINATION);
  const layout: BoardLayout = useMemo(
    () => layoutBoard({ width, height, count, scale: measuredWidth > 0 ? fontScale() : 1, headLength, footLength, rows }),
    // 字の大きさの設定が変わると舞台の高さ（rem）も変わり、測り直される
    [width, height, count, measuredWidth, headLength, footLength, rows],
  );
  const traces = useMemo(
    () => Array.from({ length: count }, (_, line) => traceLine(round.ladder.rungs, rows, count, line)),
    [round.ladder.rungs, rows, count],
  );
  // 道を示せるのは、選ぶ段（伏せない回の下の札から）と結果の段
  const selected = tracing ? null : selectedLine;
  const selectedEnd = selected === null ? -1 : traces[selected]!.end;
  // たどる局面で追う 1 本（自分の道・無ければ最後に選んだ道）。ほかの道は抑える
  const focus = mode === 'tracing' ? selectedLine : null;

  // 横倒しで舞台に収まらないとき、選んだ道の始まりと終わりが見えるよう送る
  // なぞる間は、追う道（自分の道）の光と玉が見える所へ送る（結果の段で選んだ道と同じ決め）
  const follow = selected ?? focus;
  const followEnd = follow === null ? -1 : traces[follow]!.end;
  useEffect(() => {
    const host = hostRef.current;
    if (host === null || follow === null) return;
    host.scrollTop = scrollTarget(layout, host.clientHeight || height, follow, followEnd);
  }, [layout, follow, followEnd, height]);

  const headEnabled = round.lines.map((_, line) => (revealed ? true : canPress(line)));
  const footEnabled = Array.from({ length: count }, () => showFeet && !tracing);
  const headRoving = useRoving(layout.orient, headEnabled, (revealed ? selected : null) ?? round.lines.findIndex((line) => line.owner === selfId && selfId !== null));
  const footRoving = useRoving(layout.orient, footEnabled, selectedEnd >= 0 ? selectedEnd : null);

  const traceStyle = { '--amida-trace-ms': `${round.result?.durationMs ?? 0}ms`, '--amida-trace-delay': `${-initialElapsedMs}ms` } as CSSProperties;
  const markSize = Math.max(6, Math.min(11, layout.colSize / 6));
  const slot = (index: number, size: number, edge: 'head' | 'foot'): CSSProperties => {
    const across = layout.colPos(index) - layout.colSize / 2;
    if (layout.orient === 'v') {
      return edge === 'head'
        ? { insetInlineStart: across, inlineSize: layout.colSize, insetBlockStart: 0, blockSize: size }
        : { insetInlineStart: across, inlineSize: layout.colSize, insetBlockEnd: 0, blockSize: size };
    }
    return edge === 'head'
      ? { insetBlockStart: across, blockSize: layout.colSize, insetInlineStart: 0, inlineSize: size }
      : { insetBlockStart: across, blockSize: layout.colSize, insetInlineEnd: 0, inlineSize: size };
  };

  const onBoardKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && !tracing && selected !== null) onSelect(null);
  };

  const boardStyle = {
    inlineSize: layout.width,
    blockSize: layout.height,
    '--col': `${layout.colSize}px`,
  } as CSSProperties;

  return (
    <div className="amida-board-host" ref={hostRef}>
      <div className={`bd bd--${layout.orient}`} role="group" aria-label={ladderLabel(round.seq)} data-state={mode} data-narrow={layout.narrow ? 'true' : 'false'} data-fold={layout.footFolded ? 'true' : 'false'} data-tight={layout.tight ? 'true' : 'false'} data-picked={selected === null ? 'false' : 'true'} style={boardStyle} onKeyDown={onBoardKeyDown}>
        <svg
          className="bd-svg"
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          aria-hidden="true"
          focusable="false"
          data-animate={animate ? 'true' : 'false'}
          style={traceStyle}
        >
          <g className="bd-rails">
            {round.lines.map((_, column) => {
              const [x1, y1] = toPoint(layout, rows, [column, 0]);
              const [x2, y2] = toPoint(layout, rows, [column, rows + 1]);
              return <line key={`rail-${column}`} className="bd-rail" x1={x1} y1={y1} x2={x2} y2={y2} />;
            })}
            {round.ladder.rungs.map((rung, i) => {
              const level = rungLevel(rung);
              const [x1, y1] = toPoint(layout, rows, [rung.left, level]);
              const [x2, y2] = toPoint(layout, rows, [rung.left + 1, level]);
              return <line key={`rung-${i}`} className="bd-rung" x1={x1} y1={y1} x2={x2} y2={y2} />;
            })}
          </g>
          <g className="bd-traces">
            {mode === 'tracing' &&
              orderedForTracing(round.lines.length, focus).map((line) => {
                const mine = focus === line;
                const d = pathD(layout, rows, traces[line]!.points);
                const tone = mine ? ' bd-trace--mine' : focus !== null ? ' bd-trace--dim' : '';
                return (
                  <g key={`run-${line}`}>
                    {mine && <path className={`bd-trace bd-trace--run bd-trace--halo${animate ? ' bd-trace--halo-moving' : ''}`} d={d} pathLength={1} />}
                    <path className={`bd-trace bd-trace--run${animate ? ' bd-trace--moving' : ''}${tone}`} d={d} pathLength={1} />
                    {mine && animate && <circle className="bd-bead" cx={0} cy={0} r={Math.max(6, Math.min(10, layout.colSize / 7))} style={{ offsetPath: `path('${d}')` }} />}
                  </g>
                );
              })}
            {selected !== null && (
              <>
                <path className="bd-trace bd-trace--under" d={pathD(layout, rows, traces[selected]!.points)} />
                <path className="bd-trace bd-trace--picked" d={pathD(layout, rows, traces[selected]!.points)} />
                <circle className="bd-mark bd-mark--start" cx={toPoint(layout, rows, traces[selected]!.points[0]!)[0]} cy={toPoint(layout, rows, traces[selected]!.points[0]!)[1]} r={markSize} />
                <MarkEnd layout={layout} rows={rows} point={traces[selected]!.points.at(-1)!} size={markSize} />
              </>
            )}
          </g>
        </svg>

        <ol className="bd-heads" aria-label={revealed ? NAMES_LIST_LABEL : LINES_LABEL} onKeyDown={headRoving.onKeyDown}>
          {round.lines.map((line, index) => {
            const own = selfId !== null && line.owner === selfId;
            const free = line.owner === null;
            const name = nameOf(line.owner);
            const picked = revealed && selected === index;
            return (
              <li key={index} className="bd-head-item" style={slot(index, layout.head, 'head')}>
                <button
                  type="button"
                  className={`bd-head${free ? ' is-free' : ''}${own ? ' is-own' : ''}${picked ? ' is-picked' : ''}`}
                  aria-label={revealed ? headTraceLabel(name) : lineButtonLabel(index + 1, name)}
                  aria-pressed={revealed ? picked : own}
                  disabled={!headEnabled[index]}
                  tabIndex={headRoving.stop === index ? 0 : -1}
                  onFocus={() => headRoving.onFocusItem(index)}
                  onClick={() => (revealed ? onSelect(picked ? null : index) : onPress(index))}
                >
                  <span className="bd-head-no" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="bd-head-name">{name}</span>
                  {own && (
                    <span className="bd-head-tag" aria-hidden="true">
                      自分
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>

        <ol className="bd-feet" aria-label={DESTINATIONS_LIST_LABEL} onKeyDown={footRoving.onKeyDown}>
          {Array.from({ length: count }, (_, position) => {
            const style = slot(position, layout.foot, 'foot');
            if (!showFeet) {
              return (
                <li key={position} className="bd-foot-item" style={style}>
                  <span className="bd-foot is-down" role="img" aria-label={HIDDEN_FOOT_LABEL}>
                    {HIDDEN_DESTINATION}
                  </span>
                </li>
              );
            }
            const destination = bottoms[position] ?? null;
            const text = destination ?? NO_DUTY_LABEL;
            if (tracing) {
              return (
                <li key={position} className="bd-foot-item" style={style}>
                  <span className={`bd-foot${destination === null ? ' is-rest' : ''}`}>
                    <span className="bd-foot-name">
                      <DestinationText text={text} />
                    </span>
                  </span>
                </li>
              );
            }
            const picked = position === selectedEnd;
            const lineHere = traces.findIndex((t) => t.end === position);
            return (
              <li key={position} className="bd-foot-item" style={style}>
                <button
                  type="button"
                  className={`bd-foot${destination === null ? ' is-rest' : ''}${picked ? ' is-picked' : ''}`}
                  aria-label={footTraceLabel(text)}
                  aria-pressed={picked}
                  tabIndex={footRoving.stop === position ? 0 : -1}
                  onFocus={() => footRoving.onFocusItem(position)}
                  onClick={() => onSelect(picked ? null : lineHere)}
                >
                  {(picked || layout.footFolded) && (
                    <span className="bd-foot-mark" aria-hidden="true">
                      {picked ? '◆' : '◇'}
                    </span>
                  )}
                  <span className="bd-foot-name">
                    <DestinationText text={text} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** 開く演出では、追う 1 本を最後に描く（上に重なる） */
function orderedForTracing(count: number, focus: number | null): number[] {
  const top = (line: number): number => (line === focus ? 1 : 0);
  return Array.from({ length: count }, (_, line) => line).sort((a, b) => top(a) - top(b));
}

function MarkEnd({ layout, rows, point, size }: { layout: BoardLayout; rows: number; point: readonly [number, number]; size: number }) {
  const [x, y] = toPoint(layout, rows, point);
  return <rect className="bd-mark bd-mark--end" x={x - size} y={y - size} width={size * 2} height={size * 2} transform={`rotate(45 ${x} ${y})`} />;
}
