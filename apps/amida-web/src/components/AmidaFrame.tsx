/**
 * あみだの 1 つの枠（#764）。入れる・選ぶ・開く・結果のどの段も、同じ骨組み（進み具合・見出しの行・舞台）で描く。
 *
 * - **段の間で枠の高さを動かさない。** 枠の高さは「進み具合 + 見出しの行 + 舞台」で、舞台の高さは画面の高さから決める（CSS の `.amida-stage`）。
 *   知らせと帯は**舞台の中の下の帯（`.amida-strip`）**に置き、文の長さ・ボタンの折り返し・文字の拡大で伸びても、枠でなく盤の高さが吸う
 * - 見出しと道具の幅は段で違う（折り返しが段で変わると見出しの行の高さが跳ねる）ので、いちばん広い段の字の幅を見えない写し（`.amida-ghost`）で
 *   同じ場所に重ねて確保する。写しは `aria-hidden`・字は擬似要素（`data-t`）なので、読み上げにも検索にも出ない
 * - 用意の段だけ、狭い幅（40rem 未満）ではページを自然に伸ばす（ソフトキーボードと文字の拡大で窮屈になるため）。帯は流れの中に置き、
 *   舞台を覆わない（用意の段の「始める」だけ、下端に留まる帯）
 * - 知らせ（`role="status"`）は枠に 1 つだけ。選んだ人の道・残りの数・手直しの知らせ・コピーの結果は、すべてここに出す
 */
import type { ReactNode } from 'react';
import { CLEAR_ALL, REVEALED_HEADING, RESET_BUTTON, SETUP_HEADING, STEPS_LABEL, STEP_LABELS, TEMPLATE_TOGGLE, TRACING_HEADING, PICKING_HEADING, VIEW_LADDER, VIEW_LIST } from '../copy';

export type AmidaStep = 'setup' | 'picking' | 'tracing' | 'result';

const ORDER: readonly AmidaStep[] = ['setup', 'picking', 'tracing', 'result'];

/** 段の見出しのうち、いちばん字数の多いもの（見出しの幅の確保に使う） */
const LONGEST_HEADING = [SETUP_HEADING, PICKING_HEADING, TRACING_HEADING, REVEALED_HEADING].reduce((a, b) => (b.length > a.length ? b : a));

export function Steps({ step }: { step: AmidaStep }) {
  const now = ORDER.indexOf(step);
  return (
    <ol className="amida-steps" aria-label={STEPS_LABEL}>
      {STEP_LABELS.map((label, index) => (
        <li key={label} className={`amida-step${index < now ? ' is-done' : ''}${index === now ? ' is-now' : ''}`} aria-current={index === now ? 'step' : undefined}>
          <span className="amida-step-no" aria-hidden="true">
            {index + 1}
          </span>
          <span className="amida-step-label" data-t={label}>
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 見出しの行の右の道具のうち、いちばん広い段（結果の切り替え・用意の 2 つの道具）の見えない写し */
function ToolsGhost() {
  return (
    <>
      <span className="amida-ghost amida-head-tools-ghost" aria-hidden="true">
        <span className="amida-views">
          <span className="amida-view" data-t={VIEW_LADDER} />
          <span className="amida-view" data-t={VIEW_LIST} />
        </span>
        <span className="ui-button ui-button--quiet ui-button--sm" data-t={RESET_BUTTON} />
      </span>
      <span className="amida-ghost amida-head-tools-ghost" aria-hidden="true">
        <span className="ui-button ui-button--quiet ui-button--sm" data-t={TEMPLATE_TOGGLE} />
        <span className="ui-button ui-button--quiet ui-button--sm" data-t={CLEAR_ALL} />
      </span>
    </>
  );
}

export interface AmidaFrameProps {
  readonly step: AmidaStep;
  readonly heading: string;
  readonly headingId: string;
  /** 見出しの行の右の道具（やり直す・切り替え・テンプレートなど） */
  readonly tools?: ReactNode;
  readonly stageId?: string;
  readonly stageRole?: 'tabpanel' | undefined;
  readonly stageLabelledBy?: string | undefined;
  readonly children: ReactNode;
  /** 知らせ（枠に 1 つ） */
  readonly readout: ReactNode;
  readonly readoutId?: string;
  /** `hint`: 説明の文（結果の宣言と同じ太さ・大きさにしない） */
  readonly readoutTone?: 'hint' | undefined;
  /** 帯の操作 */
  readonly actions: ReactNode;
  /**
   * 帯の操作の見えない写し（いちばん操作の多い段のもの）。同じ場所に重ねて、操作の数が段で変わっても帯の高さが同じになる
   * （結果の段だけボタンが 3 つで、狭い幅で折り返して帯が伸び、盤が縮んでいた）。用意の段は渡さない
   */
  readonly actionsGhost?: ReactNode;
  /**
   * 帯の中の、全幅の 1 行（広い幅（64rem 以上）の持ち帰りの帯。#784）。選ぶ段は同じ大きさの見えない写しを渡し、段の間で帯の高さを同じにする。
   * 狭い幅では渡さない（持ち帰りの帯は枠の下に置く）
   */
  readonly stripExtra?: ReactNode;
}

export function AmidaFrame({ step, heading, headingId, tools, stageId, stageRole, stageLabelledBy, children, readout, readoutId, readoutTone, actions, actionsGhost, stripExtra }: AmidaFrameProps) {
  const actionsClass = `ui-actions amida-actions${step === 'setup' ? ' ui-actions--dock' : ''}`;
  return (
    <section className="amida-frame" aria-labelledby={headingId} data-step={step}>
      <Steps step={step} />
      <div className="ui-section-head amida-frame-head">
        <div className="amida-stack amida-head-title">
          <h2 id={headingId}>{heading}</h2>
          <span className="amida-ghost" aria-hidden="true" data-t={LONGEST_HEADING} />
        </div>
        <div className="amida-stack amida-head-tools">
          <div className="amida-head-tools-real">{tools}</div>
          <ToolsGhost />
        </div>
      </div>
      <div className="amida-stage" id={stageId} role={stageRole} aria-labelledby={stageRole === undefined ? undefined : stageLabelledBy}>
        <div className="amida-stage-main">{children}</div>
        <div className="amida-strip">
          <p className="amida-readout" role="status" id={readoutId} data-tone={readoutTone}>
            {readout}
          </p>
          {actionsGhost === undefined ? (
            <div className={actionsClass}>{actions}</div>
          ) : (
            <div className="amida-stack">
              <div className={actionsClass}>{actions}</div>
              <div className={`${actionsClass} amida-ghost`} aria-hidden="true">
                {actionsGhost}
              </div>
            </div>
          )}
          {stripExtra !== undefined && <div className="amida-strip-extra">{stripExtra}</div>}
        </div>
      </div>
    </section>
  );
}
