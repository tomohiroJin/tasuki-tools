import { useId, type CSSProperties, type ReactNode } from 'react';
import { DiceProp } from '../DiceProp.js';
import type { OFF_HAND_TOOLS, Tool } from '../tools.js';
import { ToolMark } from '../ToolMark.js';
import { presenceLabel } from './presence.js';
import type { ZoneId } from './zones.js';
import type { ZoneContent } from './table-layout.js';

type PropTool = (typeof OFF_HAND_TOOLS)[number];

export interface TableZonesProps {
  /** 行き先に付けるルームコード（渡されたものから作る。URL の値は使わない）。 */
  readonly code: string;
  /** 区画ごとの札と小道具（`tableLayout` の結果）。 */
  readonly zones: readonly ZoneContent<Tool, PropTool>[];
  /** 道具 ID ごとの在席の人数（`presenceCounts` の結果）。0 人・無いものは何も描かない。 */
  readonly presence: ReadonlyMap<string, number>;
  /**
   * 区画の末尾（札の一覧と小道具の後ろ）に置く入口（#766。「記録する」の持ち帰りの入口）。区画の割り当ては持たず、渡された区画の末尾に置くだけ。
   * 札の一覧の外に置く（札の割り方・配る演出に巻き込まない）。
   */
  readonly foot?: { readonly zone: ZoneId; readonly node: ReactNode } | null;
}

/**
 * 在席のチップ（#766）。札・小道具の右に、いつも場所を空けておいて座らせる（0 人のときも空ける）ので、在席で札の高さも字の折り返しも変わらない。
 * 見える印（数と「人」）は読み上げから隠し、読み上げは「N 人がいます」の文（札のリンクの名前に含まれる・見えない）が受け持つ。
 */
function PresenceChip({ count }: { readonly count: number }) {
  const label = presenceLabel(count);
  if (label === null) return null;
  return (
    <>
      <span className="presence-chip" aria-hidden="true">
        <b>{count}</b>
        <small>人</small>
      </span>
      <span className="ui-visually-hidden">{label}</span>
    </>
  );
}

/**
 * 道具を選ぶ区画の中身（#739）。会の場面ごとの区画に、札と小道具を並べる。受け取って描くだけで、並べ方・数え方の判断は持たない。
 *
 * 外側の一覧の名前「ツール」を残す（E2E が「選択画面に着いた」目印に使う）。区画の中の札の一覧は、区画の見出しで名付ける。
 * 小道具は、その区画の札の一覧の**外・直後**に置く（札の割り方・配る演出に巻き込まない・#725）。
 * 配る順（`--hand-index`）は区画をまたいで通しで数える。
 */
export function TableZones({ code, zones, presence, foot = null }: TableZonesProps) {
  const baseId = useId();
  let dealt = 0;
  return (
    <ul className="table-zones" aria-label="ツール">
      {zones.map(({ zone, cards, props }) => {
        const first = dealt;
        dealt += cards.length;
        const titleId = `${baseId}-${zone.id}`;
        return (
          <li key={zone.id} className="table-zone" data-zone={zone.id}>
            <h3 className="table-zone-title" id={titleId}>{zone.title}</h3>
            <ul className="hand" aria-labelledby={titleId}>
              {cards.map((tool, index) => {
                return (
                  <li key={tool.href} style={{ '--hand-index': String(first + index) } as CSSProperties}>
                    <a className="card tool-card" href={`${tool.href}?room=${encodeURIComponent(code)}`} data-label={tool.pip}>
                      <ToolMark kind={tool.mark} />
                      <span className="tool-name">{tool.name}</span>
                      <span className="tool-summary">{tool.summary}</span>
                      <PresenceChip count={presence.get(tool.id) ?? 0} />
                    </a>
                  </li>
                );
              })}
            </ul>
            {props.map((tool) => {
              return (
                // 包み（`.hub-prop-slot`）は動かない。持ち上げは包みの `:hover` で決める（小道具そのものの `:hover` だと、下端のすぐ内側のポインタが外れて揺れ続けうる・#766 の 13 回目）
                <div key={tool.id} className="hub-prop-slot">
                  <a className="hub-prop" href={`${tool.href}?room=${encodeURIComponent(code)}`}>
                    <DiceProp />
                    <span className="hub-prop-text">
                      <span className="hub-prop-name">{tool.name}</span>
                      <span className="hub-prop-summary">{tool.summary}</span>
                    </span>
                    <PresenceChip count={presence.get(tool.id) ?? 0} />
                  </a>
                </div>
              );
            })}
            {foot !== null && foot.zone === zone.id && foot.node}
          </li>
        );
      })}
    </ul>
  );
}
