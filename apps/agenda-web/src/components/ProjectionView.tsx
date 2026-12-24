/**
 * 映す表示（#429 spec §7.5 判断 J13）。会議のスクリーンに盤を大きく映す。
 *
 * - 残すもの: 盤（短い辺の 70vmin 前後）・ステップの名前・残り／オーバー・予定より ±n 分・次のステップ・終了見込み
 * - 落とすもの: 進行表・保存・延長のボタン・在席
 * - キーボード: Space ＝ 一時停止／再開・→ ＝ 次へ・← ＝ 取り消し（窓の中）／ひとつ前の済んだステップへ（窓の外・#771）・Esc ＝ 抜ける。マウスを動かしたときだけ薄い操作帯を 3 秒出す
 * - 第 1 段は CSS の段組みの切り替えだけ（全画面表示 API と Wake Lock は第 2 段）
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AgendaView } from '@tasuki/agenda-core';
import { useMeasuredBlockSize } from '../hooks/use-measured-block-size';
import { useProjectionClearance } from '../hooks/use-projection-clearance';
import { backTargetId, driftShort, driftTone, nextStepName, projectedEndClock } from '../agenda-view';
import { wallClockText } from '../platform/wall-clock';
import {
  DRIFT_LABEL,
  NEXT_BUTTON,
  NEXT_STEP_LABEL,
  PAUSE_BUTTON,
  PROJECTED_END_LABEL,
  PROJECT_EXIT_BUTTON,
  PROJECT_KEYS_HINT,
  PROJECT_UNDO_HINT,
  RESUME_BUTTON,
} from '../copy';
import { Dial } from './Dial';
import { ProjectedEndMark } from './dial-parts';
import { UndoNotice } from './UndoNotice';

/** マウスを動かしてから操作帯を出しておく長さ */
export const STRIP_SHOWN_MS = 3000;

interface Props {
  view: AgendaView;
  wallNow: Date;
  reducedMotion: boolean;
  striking: boolean;
  canOperate: boolean;
  onNext: (stepId: string, seq: number) => void;
  onPause: () => void;
  onResume: () => void;
  /** ← の取り消し（取り消しの窓の中。手元の帯の「取り消す」と同じ値） */
  onUndo: (toId: string | null, seq: number) => void;
  /** ← の戻り（窓の外。ひとつ前の済んだステップへ・押した時点の通番を載せる） */
  onBack: (toId: string, seq: number) => void;
  onExit: () => void;
  /** 取り消したと知らせている間（ルームの画面が前の盤と比べて決める。手元の画面と同じ） */
  undone?: boolean;
  /** 済んだステップへ戻ったと知らせている間、戻り先の名前 */
  returnedTo?: string | null;
  /** 盤の隅の音の切り替え（映しているだけの画面でも鳴らせるように常に置く） */
  soundToggle: ReactNode;
  /** 接続の告知の帯（映している間は全面を覆うこの表示の中の上端に置く。外に出すと覆われて見えない） */
  banner?: ReactNode;
}

/** 修飾キーつきはブラウザと OS の操作（Ctrl+→ など）に残す */
const hasModifier = (e: KeyboardEvent): boolean => e.altKey || e.ctrlKey || e.metaKey;

function useStrip(): { shown: boolean; reveal: () => void } {
  const [shownAt, setShownAt] = useState<number | null>(null);
  useEffect(() => {
    if (shownAt === null) return;
    const timer = setTimeout(() => setShownAt(null), STRIP_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [shownAt]);
  // 動かすたびに 3 秒を張り直す（同じ値だと effect が走らないので、数を進める）
  return { shown: shownAt !== null, reveal: () => setShownAt((n) => (n ?? 0) + 1) };
}

export function ProjectionView({
  view,
  wallNow,
  reducedMotion,
  striking,
  undone = false,
  returnedTo = null,
  canOperate,
  onNext,
  onPause,
  onResume,
  onUndo,
  onBack,
  onExit,
  soundToggle,
  banner,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  // 操作帯の実際の高さを測って `--projection-strip-height` へ入れる（出ていない間も場所を空ける形なので、帯は常に描かれていて測れる）
  const stripRef = useRef<HTMLDivElement>(null);
  useMeasuredBlockSize(stripRef, '--projection-strip-height');
  const bodyRef = useRef<HTMLDivElement>(null);
  // 上端の枠（接続の帯が出ている間だけ高さを持つ）の高さを測る。知らせは枠の外に置くので、帯が出ている間はその下へ寄せる
  const topRef = useRef<HTMLDivElement>(null);
  useMeasuredBlockSize(topRef, '--projection-top-height');
  const { shown, reveal } = useStrip();
  // 帯に中身の下端が隠れる量だけ、帯が出ている間の余白を取る（隠れないときは 0 で、帯の出し入れで盤が動かない）
  useProjectionClearance(rootRef, bodyRef, stripRef, shown);
  const hasNotice = view.undo !== null || undone || returnedTo !== null;
  const paused = view.phase === 'paused';
  const active = view.phase === 'running' || paused;

  // キーは最新の盤で読む（押した瞬間のいまのステップ）
  const latest = useRef({ view, canOperate, onNext, onPause, onResume, onExit, onUndo, onBack });
  latest.current = { view, canOperate, onNext, onPause, onResume, onExit, onUndo, onBack };

  useEffect(() => {
    rootRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      const cur = latest.current;
      if (hasModifier(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        cur.onExit();
        return;
      }
      // Space は映す表示の中ではいつも一時停止／再開。押せる部品にフォーカスがあっても、その部品を押させない
      if (e.key === ' ') e.preventDefault();
      if (!cur.canOperate || e.repeat) return;
      const id = cur.view.currentId;
      if (e.key === 'ArrowRight' && id !== null) {
        e.preventDefault();
        cur.onNext(id, cur.view.advanceSeq);
      } else if (e.key === 'ArrowLeft') {
        // ← は取り消しの窓の中なら取り消し（手元の帯の「取り消す」と同じ値）、窓の外ならひとつ前の済んだステップへ（確認は挟まない。
        // 映す表示は一手で操作する場で、失うのはいまのステップの経過だけ。戻した後は一時停止で、→ でもう一度進められる）。戻る先が無ければ何もしない
        const undo = cur.view.undo;
        const backTo = undo === null ? backTargetId(cur.view) : null;
        if (undo !== null) {
          e.preventDefault();
          cur.onUndo(undo.toId, undo.seq);
        } else if (backTo !== null) {
          e.preventDefault();
          cur.onBack(backTo, cur.view.advanceSeq);
        }
      } else if (e.key === ' ') {
        if (cur.view.phase === 'paused') cur.onResume();
        else if (cur.view.phase === 'running') cur.onPause();
      }
    };
    // ボタンの Space による押下は keyup で起きるブラウザがあるので、そちらも止める
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key === ' ' && !hasModifier(e)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  /** 操作帯のボタンを押したら、フォーカスを表示の根に戻す（帯が出たまま残らず、Space が同じボタンを押し直さない） */
  const thenRefocus =
    (action: () => void) =>
    (): void => {
      action();
      rootRef.current?.focus();
    };

  const following = nextStepName(view);
  return (
    <div ref={rootRef} className="projection" data-hides-site-footer tabIndex={-1} onMouseMove={reveal}>
      <div ref={topRef} className="projection-top">{banner}</div>
      <div className="projection-corner">{soundToggle}</div>
      <div ref={bodyRef} className="projection-body">
        <div className="projection-dial">
          <Dial view={view} wallNow={wallNow} reducedMotion={reducedMotion} striking={striking} size="stage" />
        </div>
        {active && (
          <dl className="projection-side">
            <div className="projection-item">
              <dt>{DRIFT_LABEL}</dt>
              <dd className={`projection-drift is-${driftTone(view)}`}>{driftShort(view)}</dd>
            </div>
            {following !== '' && (
              <div className="projection-item">
                <dt>{NEXT_STEP_LABEL}</dt>
                <dd className="projection-next">{following}</dd>
              </div>
            )}
            <div className="projection-item">
              <dt>
                {/* この見出しは進行中・一時停止中だけ（active）。開始前は出ないので、盤の縁の印と常に対になる */}
                <ProjectedEndMark view={view} />
                {PROJECTED_END_LABEL}
              </dt>
              <dd className="projection-end">{projectedEndClock(view, wallNow, wallClockText)}</dd>
            </div>
          </dl>
        )}
      </div>
      <div ref={stripRef} className={shown ? 'projection-strip is-shown' : 'projection-strip'}>
        {active && (
          <>
            <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={!canOperate} onClick={thenRefocus(paused ? onResume : onPause)}>
              {paused ? RESUME_BUTTON : PAUSE_BUTTON}
            </button>
            <button
              type="button"
              className="ui-button ui-button--sm"
              disabled={!canOperate || view.currentId === null}
              onClick={thenRefocus(() => view.currentId !== null && onNext(view.currentId, view.advanceSeq))}
            >
              {NEXT_BUTTON}
            </button>
          </>
        )}
        <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={onExit}>
          {PROJECT_EXIT_BUTTON}
        </button>
        <span className="projection-hint">{PROJECT_KEYS_HINT}</span>
      </div>
      {/* 知らせ（進んだ直後・取り消し・戻り）は音の隅と同じ作法で、sticky な上端の枠の外・流れの外に置く（スクロールで流れる。枠の中だと、送ったとき盤に乗る）。
          左の 1 行（折り返さず、はみ出す分は省略）。枠の高さ・盤・操作帯を動かさない。ボタンは置かず、文で ← を案内する */}
      {hasNotice && (
        <div className="projection-notice">
          <UndoNotice undo={view.undo} undone={undone} returnedTo={returnedTo} canOperate={canOperate} onUndo={onUndo} keyHint={PROJECT_UNDO_HINT} />
        </div>
      )}
    </div>
  );
}
