/**
 * あみだの 1 つの枠（#764）。入れる・選ぶ・開く・結果のどの段も、同じ骨組み（進み具合・見出しの行・舞台・知らせ・帯）で描く。
 *
 * - **段の間で枠の高さを動かさない。** 舞台の高さは画面の高さから決め（CSS の `.amida-stage`）、見出しの行・知らせ・帯は常に同じ高さにする。
 *   用意の段だけ、狭い幅（40rem 未満）ではページを自然に伸ばす（ソフトキーボードと文字の拡大で窮屈になるため）
 * - 知らせ（`role="status"`）は枠に 1 つだけ。選んだ人の道・残りの数・手直しの知らせ・コピーの結果は、すべてここに出す
 */
import type { ReactNode } from 'react';
import { STEPS_LABEL, STEP_LABELS } from '../copy';

export type AmidaStep = 'setup' | 'picking' | 'tracing' | 'result';

const ORDER: readonly AmidaStep[] = ['setup', 'picking', 'tracing', 'result'];

export function Steps({ step }: { step: AmidaStep }) {
  const now = ORDER.indexOf(step);
  return (
    <ol className="amida-steps" aria-label={STEPS_LABEL}>
      {STEP_LABELS.map((label, index) => (
        <li key={label} className={`amida-step${index < now ? ' is-done' : ''}${index === now ? ' is-now' : ''}`} aria-current={index === now ? 'step' : undefined}>
          <span className="amida-step-no" aria-hidden="true">
            {index + 1}
          </span>
          <span className="amida-step-label">{label}</span>
        </li>
      ))}
    </ol>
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
  /** 長い案内文のとき真。小さく細い字で出す（太い大きな字は 3.5rem に収まらない） */
  readonly readoutQuiet?: boolean;
  /** 帯の操作 */
  readonly actions: ReactNode;
}

export function AmidaFrame({ step, heading, headingId, tools, stageId, stageRole, stageLabelledBy, children, readout, readoutId, readoutQuiet, actions }: AmidaFrameProps) {
  return (
    <section className="amida-frame" aria-labelledby={headingId} data-step={step}>
      <Steps step={step} />
      <div className="ui-section-head amida-frame-head">
        <h2 id={headingId}>{heading}</h2>
        <div className="amida-head-tools">{tools}</div>
      </div>
      <div className="amida-stage" id={stageId} role={stageRole} aria-labelledby={stageRole === undefined ? undefined : stageLabelledBy}>
        {children}
      </div>
      <p className={`amida-readout${readoutQuiet === true ? ' is-quiet' : ''}`} role="status" id={readoutId}>
        {readout}
      </p>
      <div className="ui-actions ui-actions--dock amida-actions">{actions}</div>
    </section>
  );
}
