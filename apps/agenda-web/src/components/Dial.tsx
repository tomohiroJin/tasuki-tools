/**
 * 懐中時計の盤（#429 spec §7.2〜§7.4・§7.7。モックの案 A「フェルトの盤」）。
 *
 * - **SVG は `aria-hidden`**。中央の文字（HTML を SVG の上に重ねる）も `aria-hidden` にし、同じ情報は
 *   見えない一文（`summaryText`）が持つ。盤の下の一行は見える文として読ませる
 * - 角度・長さは `dial-geometry` からだけ取る。ここでは半径と形だけを決める
 *   （SVG の小部品と半径は `dial-parts.tsx`。ここは重ねる順と中央の文字を持つ）
 * - 色は CSS のクラスで当てる（生の色を書かない）。グラデーションの `<stop>` も CSS の `stop-color`
 *   （roulette の `Wheel.tsx` と同じ。`scripts/audit-ui-components.mjs` は CSS の生の色を拾う）
 * - **動きを減らす設定でも針は消さない**（timer の `chrono-hand` と違い、針が押し巻きを読む要）。
 *   1 秒ごとの描き替えは手元の時計（`useLocalClock`）が受け持つ
 */
import { useId } from 'react';
import type { AgendaView } from '@tasuki/agenda-core';
import { centerLines, definedStepCount, driftTone, footerParts, roundBadge, summaryText } from '../agenda-view';
import { DIAL_CENTER as C, arcPath, overrunTrackDeg } from '../dial-geometry';
import { FOOTER_SEPARATOR, OVERRUN_LABEL, PAUSED_LABEL, TODAY_PLAN_LABEL, roundsShort, stepCountShort } from '../copy';
import { wallClockText } from '../platform/wall-clock';
import { TimeDigits } from './TimeDigits';
import {
  ActualRing,
  Crown,
  Defs,
  MinuteTicks,
  Needle,
  PlanRing,
  Plate,
  ProjectedEndMark,
  Projection,
  R_BEZEL,
  R_TRACK,
  SmallSeconds,
} from './dial-parts';

interface Props {
  view: AgendaView;
  wallNow: Date;
  reducedMotion: boolean;
  /** 時打ちの瞬間（縁を 1 度光らせる。光らせ方は Task 3.6） */
  striking?: boolean;
  /** 手元（300px 前後）か、映す表示（短い辺の 70vmin 前後）か */
  size?: 'hand' | 'stage';
}

function Readout({ view }: { view: AgendaView }) {
  const lines = centerLines(view);
  const paused = view.phase === 'paused';
  const round = roundBadge(view);
  return (
    <div className="dial-face" aria-hidden="true">
      <div className="dial-readout">
        {(lines.isOverrun || paused || round !== '') && (
          <div className="dial-tags">
            {round !== '' && <span className="dial-tag dial-tag--round">{round}</span>}
            {lines.isOverrun && <span className="dial-tag dial-tag--overrun">{OVERRUN_LABEL}</span>}
            {paused && <span className="dial-tag dial-tag--paused">{PAUSED_LABEL}</span>}
          </div>
        )}
        <div className="dial-name">
          {/* 開始前は「今日の進行」と「n ステップ」を折り返さない塊にし、間の空白でだけ折る（小さな盤で「ステッ／プ」と割れない） */}
          {view.phase === 'idle' ? (
            <>
              <span className="dial-name-chunk">{TODAY_PLAN_LABEL}</span>{' '}
              <span className="dial-name-chunk">{stepCountShort(definedStepCount(view))}</span>
              {view.rounds >= 2 && (
                <>
                  {' '}
                  <span className="dial-name-chunk">{roundsShort(view.rounds)}</span>
                </>
              )}
            </>
          ) : (
            lines.name
          )}
        </div>
        <div className={lines.style === 'h:mm:ss' ? 'dial-time dial-time--hms' : 'dial-time'}>
          <TimeDigits text={lines.primary} />
        </div>
        <div className={`dial-drift is-${driftTone(view)}`}>{lines.drift}</div>
      </div>
    </div>
  );
}

export function Dial({ view, wallNow, reducedMotion, striking = false, size = 'hand' }: Props) {
  // 同じ画面に盤が 2 つ（組む画面のプレビューと進行）並んでも id が重ならないように。useId の記号は url() で使わない
  const id = `dial${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const brass = `url(#${id}-brass)`;
  const lines = centerLines(view);
  const started = view.phase !== 'idle';
  const classes = [
    'dial',
    `dial--${size}`,
    lines.isOverrun ? 'is-overrun' : '',
    view.phase === 'paused' ? 'is-paused' : '',
    reducedMotion ? 'dial--reduced' : '',
    striking ? 'dial--striking' : '',
  ].filter(Boolean);
  const footer = footerParts(view, wallNow, wallClockText);
  return (
    <figure className={classes.join(' ')}>
      <div className="dial-watch">
        <svg className="dial-svg" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
          <Defs id={id} />
          <Crown brass={brass} />
          <circle className="dial-bezel" cx={C} cy={C} r={R_BEZEL + 6} fill={brass} />
          <circle className="dial-dial" cx={C} cy={C} r={R_BEZEL - 1} fill={`url(#${id}-face)`} />
          {lines.isOverrun && <circle className="dial-overrun-tint" cx={C} cy={C} r={R_BEZEL - 1} />}
          <MinuteTicks />
          <PlanRing view={view} hatch={`url(#${id}-hatch)`} />
          <ActualRing view={view} />
          {overrunTrackDeg(view) > 0 && <path className="dial-overrun-track" d={arcPath(R_TRACK, 0, overrunTrackDeg(view))} />}
          {started && <Projection view={view} />}
          <SmallSeconds view={view} brass={brass} />
          <Needle view={view} />
          <Plate id={id} overrun={lines.isOverrun} />
        </svg>
        <Readout view={view} />
      </div>
      {footer.end !== '' && (
        <figcaption className="dial-footer">
          {footer.next !== '' && `${footer.next}${FOOTER_SEPARATOR}`}
          <span className="dial-footer-end">
            {started && <ProjectedEndMark view={view} />}
            {footer.end}
          </span>
        </figcaption>
      )}
      <p className="ui-visually-hidden">{summaryText(view)}</p>
    </figure>
  );
}
