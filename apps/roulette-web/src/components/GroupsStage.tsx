import { GROUPS_LIST_LABEL, STAGE_HEADING, groupHeading, groupsTopicNoteText } from '../copy';
import type { GroupsStage as GroupsStageView } from '../groups-view';
import { SpinControls } from './SpinControls';

/**
 * 組に分けるときの舞台（#940）。盤は回さず、組ごとの札を並べる。
 *
 * - 読み上げは一言（`role="status"`）が持つ（誰がどの組かは、目に出さない文で足す）。札は普通の列として読める
 * - 札の列は結果ごとに作り直すので、短い演出（CSS。動きを減らす設定では無し）が毎回かかる
 * - 回すの並びは舞台の直下の最後の子に置く（`--dock` は親の中でだけ留まる）
 */
export function GroupsStage({ stage, topicTitle, onDraw }: { stage: GroupsStageView; topicTitle: string | null; onDraw: () => void }) {
  return (
    <section className="ui-workspace-main ui-stack roulette-groups" aria-labelledby="roulette-stage-heading">
      <h2 id="roulette-stage-heading" className="ui-visually-hidden">
        {STAGE_HEADING}
      </h2>
      {topicTitle !== null && <p className="roulette-topic">{groupsTopicNoteText(topicTitle)}</p>}
      {stage.result !== null && (
        <ol key={stage.result.seq} className="roulette-groups-list" aria-label={GROUPS_LIST_LABEL}>
          {stage.result.groups.map((group, i) => (
            <li key={i} className="roulette-groups-card">
              <h3>{groupHeading(i + 1)}</h3>
              <ul>
                {group.map((e) => (
                  <li key={e.id}>{e.name}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      <p className="roulette-caption" role="status">
        {stage.caption}
        {stage.captionHidden !== '' && <span className="ui-visually-hidden">{stage.captionHidden}</span>}
      </p>
      <SpinControls label={stage.button.label} disabled={stage.button.disabled} onSpin={onDraw} />
    </section>
  );
}
