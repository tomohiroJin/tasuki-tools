/**
 * 進める画面と終了の画面（#429 spec §4.3〜§4.7・§7.5）。進行中・一時停止中・終了を受け持つ。
 *
 * - 手元（375px）: 盤 → 添え書き → 進行表 → 「最初から」。主の操作の帯は画面の下に固定する
 * - 広い幅（64rem〜）: 左に盤と操作の帯、右に進行表
 * - 映す表示に入ると、盤と右の列だけの大きな表示に切り替える（`ProjectionView`）
 * - 終了: 盤（かかった時間と予定より）と一覧（`SummaryTable`）・Markdown でコピー（`SummaryCopy`）・「最初から」
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { AgendaView, ExtendMinutes } from '@tasuki/agenda-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { extensionLine } from '../agenda-view';
import type { SummaryMoment } from '../summary-markdown';
import { FINISHED_LABEL, PROJECT_BUTTON, RECORDS_LINK, RECORDS_UNAVAILABLE, SPEAK_SUMMARY_BUTTON } from '../copy';
import { recordOf } from '../record-of';
import { deviceStorage } from '../storage/device-storage';
import { addRecord, deleteRecord } from '../storage/records';
import { Dial } from './Dial';
import { ProjectionView } from './ProjectionView';
import { ResetControl } from './ResetControl';
import { RunControls } from './RunControls';
import { StepList } from './StepList';
import { UndoNotice } from './UndoNotice';
import { SummaryCopy } from './SummaryCopy';
import { SummaryTable } from './SummaryTable';

export interface RunActions {
  /** `seq` は押した時点の進みの通番（#833） */
  next(stepId: string, seq: number): void;
  undo(toId: string | null, seq: number): void;
  /** 済んだステップへ戻る（#771 の 2 切れ目）。`seq` は押した時点の進みの通番 */
  back(toId: string, seq: number): void;
  pause(): void;
  resume(): void;
  extend(stepId: string, minutes: ExtendMinutes): void;
  setSkipped(stepId: string, skipped: boolean): void;
  reset(): void;
}

interface Props {
  /** 手元の時計で進めた盤 */
  view: AgendaView;
  wallNow: Date;
  reducedMotion: boolean;
  striking: boolean;
  /** 直前の進みが取り消されたのを知らせている間（#771。ルームの画面が前の盤と比べて決める） */
  undone?: boolean;
  /** 済んだステップへ戻ったのを知らせている間、戻り先の名前（#771 の 2 切れ目。ルームの画面が前の盤と比べて決める） */
  returnedTo?: string | null;
  canOperate: boolean;
  actions: RunActions;
  soundToggle: ReactNode;
  /** 盤の要約を読み上げの領域へ流す（spec §7.7「要約をいつでも聞ける」） */
  onSpeakSummary: () => void;
  /** 映す表示か（ルームの画面が持つ。映している間は見出しなど裏の部品も描かないため） */
  projecting: boolean;
  onProjectingChange: (projecting: boolean) => void;
  /**
   * 「開始」を押した本人がここへ来たのか（来たなら印を消して true）。最初の描画で 1 度だけ聞く。
   * 位相が変わっただけの他の参加者の画面は動かさない（#455）
   */
  consumeStartArrival: () => boolean;
  /** 接続の告知の帯。映す表示のときだけ受け取り、映す表示の中に置く（手元の画面では呼ぶ側が外に置く） */
  banner?: ReactNode;
  /** 会の終了を最初に受け取った瞬間の時計（epoch ms）。試験で差し替える。省くと `Date.now` */
  now?: () => number;
  /** 「この端末の記録」の画面への道（#671）。終了の一覧の近くに「この端末の記録を見る」を置く。渡さなければ置かない */
  historyHref?: string | undefined;
  /** この端末が開始前の組む画面を見てから進行・終了へ変わったか（切れている間に始まって終わっても、開始前を見ていれば記録を残す） */
  sawIdle?: boolean;
  /** 持ち帰りに入れる口（#741）。終了の一覧の Markdown コピーの隣に置く。渡さなければ置かない */
  takeaway?: TakeawayPort | undefined;
  /** 「あとで話す」置き場（#942）。進行表・終了の一覧の下に置く（映す表示には出さない） */
  parking?: ReactNode;
}

export function RunScreen({ view, wallNow, reducedMotion, striking, undone = false, returnedTo = null, canOperate, actions, soundToggle, onSpeakSummary, projecting, onProjectingChange: setProjecting, consumeStartArrival, banner, now = Date.now, historyHref, sawIdle = false, takeaway, parking }: Props) {
  const [returnFocus, setReturnFocus] = useState(false);
  const projectRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);

  // 組む画面は長い会で縦に長く、押した位置のまま来ると盤が画面の外に残る。押した本人だけ、ページの先頭へ戻す（開き直したのと同じ位置）。
  // 会の名前の行へ寄せると、狭い幅で下端に固定した操作の帯の下に「最初から」が隠れる（E2E の当たりの測りで実測）。
  // 一度で戻す（`smooth` は動いている間に「次へ」・延長を押すと的が逃げる）。focus は盤の直前の会の名前の行へ移す（見出しの要素は進行表の `h2` しか無い）
  useEffect(() => {
    if (!consumeStartArrival()) return;
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
    // 最初の描画の 1 度だけ。開始で RunScreen が新しく描かれる（組む画面から入れ替わる）ことに頼っている。開始の後に作り直す・別の画面へ分ける
    // 変更をするときは、印を消費する場所をここと揃える（`AgendaRoom` の `consumeStartArrival`）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 確認で「戻る」を押した後は、戻った（通番が増えて一時停止になった）フレームを受けたら、手元の帯の「再開」へフォーカスを送る
  // （押した行のボタンは無くなる。終了の後の一覧からも同じ）。押した時点の通番を覚えて、戻る前の一時停止では動かさない
  // 通番が変わったフレームでは必ず待ちを下ろす（自分の「戻る」が捨てられた場合に、後の別の人の一時停止でフォーカスを奪わない）。
  // 送るのは、通番がちょうど +1・いまのステップが押した戻り先・一時停止のときだけ
  const [awaitingBack, setAwaitingBack] = useState<{ seq: number; toId: string } | null>(null);
  useEffect(() => {
    if (awaitingBack === null || view.advanceSeq === awaitingBack.seq) return;
    if (view.advanceSeq === awaitingBack.seq + 1 && view.currentId === awaitingBack.toId && view.phase === 'paused') {
      document.querySelector<HTMLElement>('.run-pause')?.focus();
    }
    setAwaitingBack(null);
  }, [awaitingBack, view.advanceSeq, view.currentId, view.phase]);
  const summaryHeadingId = useId();
  // Markdown の見出しの日時は「この端末が会の終了を最初に受け取った時刻」（映す表示の間に終わった会は、一覧を出す前の、終わりを受け取った時刻になる）。映す表示の出入りで一覧の部品が作り直されても変わらないよう、
  // ここ（映す表示の出入りで捨てられない所）で持つ。終了でなくなったら（最初からやり直し）捨て、もう一度終わったら取り直す
  const [summaryAt, setSummaryAt] = useState<SummaryMoment | null>(null);
  const finished = view.phase === 'finished';
  // 盤の時刻（`wallNow`）は 10 秒ごと（裏のタブでは 1 分ほど）にしか進まないので使わず、その瞬間の時計を読む（roulette・checkin と同じ作法）
  if (finished && summaryAt === null) {
    const ms = now();
    setSummaryAt({ wallMs: ms, tzOffsetMin: -new Date(ms).getTimezoneOffset() });
  } else if (!finished && summaryAt !== null) setSummaryAt(null);

  // 終了の一覧を出したとき、同じ文を端末の記録へ残す（#671）。残すのは、**この端末が進行中（または開始前）を見てから終了を見たとき**だけ
  // （終わった後の部屋へ入っただけの端末には残さない）。同じ結果の重複は保存の層（`addRecord`）が「いちばん新しい 1 件と、
  // 1 行目を除いた中身が同じで 6 時間以内」で止める。終了を受け取った時刻が決まった描画の 1 度だけ。読めない・書けない保存は
  // 黙って残さず、記録の道の近くで知らせる（画面は止めない）。開始前の組む画面を見ていた端末（`sawIdle`。呼ぶ側が持つ）は、
  // 切れている間に始まって終わり、最初の描画が終了でも残す（#672 の「始まりを見た端末が覚える」と揃える）
  const [sawUnfinished, setSawUnfinished] = useState(!finished || sawIdle);
  if (!finished && !sawUnfinished) setSawUnfinished(true);
  const [recordFailed, setRecordFailed] = useState(false);
  useEffect(() => {
    if (summaryAt === null || !sawUnfinished) return;
    const storage = deviceStorage();
    const result = storage === null ? null : addRecord(storage, recordOf(view, summaryAt, summaryAt.wallMs));
    setRecordFailed(result === null || !result.ok);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryAt]);

  // 終了が取り消されたとき（#771。終了でなくなって `summaryAt` が捨てられたとき）、その終了で残した記録を外す。取り消した会は終わっていないので、
  // もう一度終了したときに上の効果が残し直す（置き換えになり、同じ会の記録が増えない）。外すのは、この画面が終了を受け取ったときに控えた識別
  // （`recordOf` の `r-<受け取った時刻>`）。画面を開き直した後は控えが無く、同じ結果の判断（`addRecord`）だけが働く。
  // 最初からやり直した（開始前に戻った）ときは、この部品ごと無くなって走らないので、終わった会の記録は残る
  const lastRecordIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (summaryAt !== null) {
      lastRecordIdRef.current = recordOf(view, summaryAt, summaryAt.wallMs).id;
      return;
    }
    const storage = deviceStorage();
    if (storage !== null && lastRecordIdRef.current !== undefined) deleteRecord(storage, lastRecordIdRef.current);
    lastRecordIdRef.current = undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryAt]);

  useEffect(() => {
    if (projecting || !returnFocus) return;
    projectRef.current?.focus();
    setReturnFocus(false);
  }, [projecting, returnFocus]);

  if (projecting) {
    return (
      <ProjectionView
        view={view}
        wallNow={wallNow}
        reducedMotion={reducedMotion}
        striking={striking}
        undone={undone}
        returnedTo={returnedTo}
        canOperate={canOperate}
        onNext={actions.next}
        onPause={actions.pause}
        onResume={actions.resume}
        onUndo={actions.undo}
        onBack={actions.back}
        onExit={() => {
          setProjecting(false);
          setReturnFocus(true);
        }}
        soundToggle={soundToggle}
        banner={banner}
      />
    );
  }

  const note = extensionLine(view);
  const onBack = (toId: string, seq: number): void => {
    setAwaitingBack({ seq, toId });
    actions.back(toId, seq);
  };
  return (
    <div className={finished ? 'run run--finished' : 'run'}>
      <div className="run-bar">
        <p ref={titleRef} tabIndex={-1} className="run-title">{view.title}</p>
        <div className="run-bar-actions">
          <button type="button" className="ui-button ui-button--quiet ui-button--sm ui-visually-hidden run-speak" onClick={onSpeakSummary}>
            {SPEAK_SUMMARY_BUTTON}
          </button>
          {soundToggle}
          <button ref={projectRef} type="button" className="ui-button ui-button--secondary ui-button--sm run-project" onClick={() => setProjecting(true)}>
            <span className="run-project-mark" aria-hidden="true" />
            {PROJECT_BUTTON}
          </button>
        </div>
      </div>
      <div className="run-dial">
        <Dial view={view} wallNow={wallNow} reducedMotion={reducedMotion} striking={striking} />
        {note !== '' && <p className="run-extension-note">{note}</p>}
      </div>
      {!finished && (
        <RunControls
          view={view}
          canOperate={canOperate}
          onNext={actions.next}
          onPause={actions.pause}
          onResume={actions.resume}
          onExtend={actions.extend}
          onUndo={actions.undo}
          undone={undone}
          returnedTo={returnedTo}
        />
      )}
      <div className="run-aside">
        {/* 終了は操作の帯が無いので、終了の一覧の上に出す（終了も取り消せる） */}
        {finished && <UndoNotice undo={view.undo} undone={false} canOperate={canOperate} onUndo={actions.undo} />}
        {finished ? (
          <section className="ui-panel run-summary" aria-labelledby={summaryHeadingId}>
            <h2 id={summaryHeadingId} className="run-summary-heading">
              {FINISHED_LABEL}
            </h2>
            <SummaryTable view={view} canOperate={canOperate} onBack={onBack} />
            {summaryAt !== null && <SummaryCopy view={view} at={summaryAt} takeaway={takeaway} />}
            {historyHref !== undefined && (
              <a className="ui-button ui-button--quiet ui-button--sm run-records-link" href={historyHref} target="_blank" rel="noopener">
                {RECORDS_LINK}
              </a>
            )}
            {historyHref !== undefined && recordFailed && <p className="ui-note run-records-note">{RECORDS_UNAVAILABLE}</p>}
          </section>
        ) : (
          <StepList view={view} canOperate={canOperate} onSetSkipped={actions.setSkipped} onBack={onBack} />
        )}
        {parking}
        <div className="run-reset">
          <ResetControl canOperate={canOperate} onReset={actions.reset} />
        </div>
      </div>
    </div>
  );
}
