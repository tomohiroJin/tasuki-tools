// 公開後の結果表示（平均・最頻値。FR-010）と、見積もりが割れたときの促し（#405・FR-010a）
// 各自の票は場の席の札がめくれて見せる（#348）。ここは集計だけを持つ
import { useEffect, useState, type CSSProperties } from 'react';
import type { RoundStats } from '@tasuki/poker-core';
import { cardLabel } from '../card-label';
import { EFFECT_COPY, announcementOf, type ResultsEffect } from '../effect-copy';
import type { SpreadPrompt } from '../room-view';

interface Props {
  stats: RoundStats;
  /** 席の数。集計を最後の札のめくりの後に出すための待ち時間に使う */
  seatCount: number;
  /**
   * 席の札がめくれる公開か（投票中から公開を見届けた）。`false`（再読み込み・途中入室などで最初から公開済み）では
   * 札はめくれないので、集計を待たせない
   */
  afterFlip: boolean;
  /** 見積もりが割れたときの最大と最小を出した人（割れていなければ null） */
  spread: SpreadPrompt | null;
  /**
   * 開票の演出（#639）。出さないなら null（省略も同じ）。公開を投票中から見届けたときだけ渡す
   * （再読み込み・途中入室で最初から公開済みのときは出さない。毎回の開票で結果の節が作り直されるので、再投票でも毎回動く）
   */
  effect?: ResultsEffect | null;
  /** 演出の添え書き（連続の「N 回続けて」ほか）。無ければ null（省略も同じ）。読み上げは題と続けて読む（#670） */
  effectSub?: string | null;
}

/** 平均は小数 1 桁に丸めて表示（core は生値を返す。data-model 集計ルール） */
function formatAverage(average: number | null): string {
  if (average === null) return '—（算出不能）';
  return String(Math.round(average * 10) / 10);
}

/**
 * 割れたときの促しの決まった文言（#405）。名指しが責めに聞こえないよう、「理由を説明してください」ではなく
 * 「どう見たかを話してもらう」誘いの形にする。「考」は書体の常用の層に無いので使わない（「札」「小」「聞」は、いまは常用の層にある。2026-12-06 に実測。この文言は変えていない）。
 * 名前は利用者の入力なので、常用の層の判定はこの決まった文言だけに当てる（テスト U9）。
 */
export const SPREAD_COPY = {
  lead: '見積もりが割れました。いちばん上の ',
  played: ' を出した ',
  between: ' と、いちばん下の ',
  tail: ' に、どう見たかを話してもらいませんか。',
} as const;

/** 名前は途中で折り返さない（「き／い」と割れると誰の名前か読めない）。1 人ずつ塊にする */
function Names({ names }: { names: readonly string[] }) {
  return names.map((name, i) => (
    <span key={i}>
      {i > 0 && '・'}
      <span className="results-spread-name">{name}</span>
    </span>
  ));
}

function SpreadNote({ spread: { high, low } }: { spread: SpreadPrompt }) {
  return (
    <p className="results-spread">
      {SPREAD_COPY.lead}
      {cardLabel(high.card)}
      {SPREAD_COPY.played}
      <Names names={high.names} />
      {SPREAD_COPY.between}
      {cardLabel(low.card)}
      {SPREAD_COPY.played}
      <Names names={low.names} />
      {SPREAD_COPY.tail}
    </p>
  );
}

/**
 * 演出の読み上げを入れるまでの待ち（ms）。集計と同じ待ち（札が順にめくれる公開では最後の札がめくれた後。
 * CSS の `.results--after-flip .stats` と同じ式）。動きを減らす設定では札はめくれないので待たない。
 */
export function effectAnnounceDelay(seatCount: number, afterFlip: boolean): number {
  return afterFlip ? Math.min(seatCount - 1, 8) * 90 + 450 : 0;
}

export function Results({ stats, seatCount, afterFlip, spread, effect = null, effectSub = null }: Props) {
  // 読み上げの知らせは、結果の節と一緒に空で挿入しておき、待ちの後に文言を入れる（中身を持って挿入された live region は読まれないことがある）
  const [announced, setAnnounced] = useState<string>('');
  useEffect(() => {
    if (!effect) {
      setAnnounced('');
      return undefined;
    }
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setAnnounced(announcementOf(effect, effectSub)), reduced ? 0 : effectAnnounceDelay(seatCount, afterFlip));
    return () => clearTimeout(timer);
  }, [effect, effectSub, seatCount, afterFlip]);
  return (
    <section
      className={`results${afterFlip ? ' results--after-flip' : ''}`}
      style={{ '--seat-count': seatCount } as CSSProperties}
    >
      <h2>結果</h2>
      {/* 演出の帯（#639）。見た目だけで、操作は受け付けたまま（ポインタ・フォーカスを奪わない）。読み上げからは隠し、
          読み上げは下の status 1 つだけが受け持つ（二重に読ませない）。動きを減らす設定では動かず、色と文言が残る */}
      {effect && (
        <p className="results-effect" data-effect={effect} aria-hidden="true">
          <span className="results-effect-title">{EFFECT_COPY[effect]}</span>
          {effectSub !== null && <span className="results-effect-sub">{effectSub}</span>}
        </p>
      )}
      <p className="ui-visually-hidden results-effect-live" role="status">
        {announced}
      </p>
      <dl className="stats">
        <div>
          <dt>平均</dt>
          <dd>{formatAverage(stats.average)}</dd>
        </div>
        <div>
          <dt>最頻値</dt>
          <dd>{stats.modes.length === 0 ? '—' : stats.modes.map(cardLabel).join(' / ')}</dd>
        </div>
      </dl>
      {spread && <SpreadNote spread={spread} />}
    </section>
  );
}
