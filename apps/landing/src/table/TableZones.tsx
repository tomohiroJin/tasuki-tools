import { useId, type CSSProperties } from 'react';
import { handPlacements, type HandPlacement } from '../hand-rows.js';
import { DiceProp } from '../DiceProp.js';
import type { OFF_HAND_TOOLS, Tool } from '../tools.js';
import { ToolMark } from '../ToolMark.js';
import { presenceLabel } from './presence.js';
import type { ZoneContent } from './table-layout.js';

type PropTool = (typeof OFF_HAND_TOOLS)[number];

export interface TableZonesProps {
  /** 行き先に付けるルームコード（渡されたものから作る。URL の値は使わない）。 */
  readonly code: string;
  /** 区画ごとの札と小道具（`tableLayout` の結果）。 */
  readonly zones: readonly ZoneContent<Tool, PropTool>[];
  /** 道具 ID ごとの在席の人数（`presenceCounts` の結果）。0 人・無いものは何も描かない。 */
  readonly presence: ReadonlyMap<string, number>;
}

/**
 * 道具を選ぶ区画の中身（#739）。会の場面ごとの区画に、札と小道具を並べる。受け取って描くだけで、並べ方・数え方の判断は持たない。
 *
 * 外側の一覧の名前「ツール」を残す（E2E が「選択画面に着いた」目印に使う）。区画の中の札の一覧は、区画の見出しで名付ける。
 * 小道具は、その区画の札の一覧の**外・直後**に置く（札の割り方・配る演出に巻き込まない・#725）。
 * 札の置き場所（`--hand-start-N`）は区画の枚数で割る。配る順（`--hand-index`）は区画をまたいで通しで数える。
 */
export function TableZones({ code, zones, presence }: TableZonesProps) {
  const baseId = useId();
  let dealt = 0;
  return (
    <ul className="table-zones" aria-label="ツール">
      {zones.map(({ zone, cards, props }) => {
        const placements = handPlacements(cards.length);
        const first = dealt;
        dealt += cards.length;
        const titleId = `${baseId}-${zone.id}`;
        return (
          <li key={zone.id} className="table-zone" data-zone={zone.id}>
            <h3 className="table-zone-title" id={titleId}>{zone.title}</h3>
            <ul className="hand" aria-labelledby={titleId}>
              {cards.map((tool, index) => {
                const label = presenceLabel(presence.get(tool.id) ?? 0);
                return (
                  <li key={tool.href} style={placementStyle(placements[index], first + index)}>
                    <a className="card tool-card" href={`${tool.href}?room=${encodeURIComponent(code)}`} data-label={tool.pip}>
                      <ToolMark kind={tool.mark} />
                      <span className="tool-name">{tool.name}</span>
                      <span className="tool-summary">{tool.summary}</span>
                      {label !== null && <span className="tool-presence">{label}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
            {props.map((tool) => {
              const label = presenceLabel(presence.get(tool.id) ?? 0);
              return (
                <a key={tool.id} className="hub-prop" href={`${tool.href}?room=${encodeURIComponent(code)}`}>
                  <DiceProp />
                  <span className="hub-prop-text">
                    <span className="hub-prop-name">{tool.name}</span>
                    <span className="hub-prop-summary">{tool.summary}</span>
                    {label !== null && <span className="hub-prop-presence">{label}</span>}
                  </span>
                </a>
              );
            })}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 札 1 枚の置き場所を CSS 変数にする。段の頭でない札は変数を持たない（CSS 側の既定の `auto` で前の札の隣に置かれる）。
 * `--hand-index` は配る順（演出の遅れ）に使う。
 */
function placementStyle(placement: HandPlacement | undefined, index: number): CSSProperties {
  const style: Record<string, string> = { '--hand-index': String(index) };
  if (placement?.start2 != null) style['--hand-start-2'] = String(placement.start2);
  if (placement?.start3 != null) style['--hand-start-3'] = String(placement.start3);
  return style as CSSProperties;
}
