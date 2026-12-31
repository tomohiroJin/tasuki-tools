import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { MAX_ROUNDS, MAX_SCENARIO_TITLE, MIN_ROUNDS, type AgendaView, type ScenarioInput } from '@tasuki/agenda-core';
import type { TopicListItem } from '@tasuki/topic-core';
import {
  ADD_STEP_BUTTON,
  BACK_TO_ROOM_SCENARIO_BUTTON,
  DEFAULT_ERROR_TEXT,
  LOAD_FIRST_TEXT,
  LOAD_TO_ROOM_BUTTON,
  MAX_PLANNED_NOTE,
  MAX_STEPS_NOTE,
  perRoundSummaryParts,
  ROUNDS_LABEL,
  ROUNDS_UNIT,
  roundsMinusLabel,
  roundsPlusLabel,
  SAMPLE_REPEAT_LABEL,
  SCENARIO_CHANGED_NOTE,
  SCENARIO_TITLE_LABEL,
  START_BUTTON,
  plannedSummary,
  importUndoButton,
  importAddedStatus,
} from '../copy';
import { useMediaQuery, usePrefersReducedMotion } from '@tasuki/web-kit/room';
import { useScenarioDraft } from '../hooks/use-scenario-draft';
import { isUntouchedCopy } from '../scenario-draft-sync';
import { useWallClock } from '../hooks/use-wall-clock';
import { focusAfterAdd, focusAfterMove, focusAfterRemove, type FocusRequest } from '../step-focus';
import {
  addStep,
  addTopicSteps,
  bumpRounds,
  addBlockedByItems,
  canAddStep,
  canClearDraft,
  clearedDraft,
  changeSampleRepeats,
  checkDraft,
  clipTitle,
  draftFromInput,
  inputFromView,
  isEmptyDraft,
  maxSampleRepeats,
  roundsInRange,
  moveStep,
  perRoundMinutes,
  previewView,
  removeStep,
  removeStepsByKey,
  roundsOfDraft,
  scenarioKey,
  totalMinutes,
  updateStep,
  type Draft,
  type DraftCheck,
} from '../scenario-draft';
import { ClearDraftControl } from './ClearDraftControl';
import { Dial } from './Dial';
import { RecentScenarioList } from './RecentScenarioList';
import { SavedScenarioList } from './SavedScenarioList';
import { SampleMenu } from './SampleMenu';
import { StepEditorRow } from './StepEditorRow';
import { TopicListImport, type ImportStatus } from './TopicListImport';

interface Props {
  /** ルームの開始前の状態 */
  view: AgendaView;
  /** 参加済みで操作を送れるか（切断中に押した操作は入り直しより先に届いて弾かれる） */
  canOperate: boolean;
  onLoad: (scenario: ScenarioInput) => void;
  onStart: () => void;
  /** 「時間切れの音」の欄（#669 D4）。プレビューの盤の下・保存の一覧の上に置く。渡さなければ何も描かない */
  soundSettings?: ReactNode;
  /** 「あとで話す」置き場（#942）。音の欄の下に置く */
  parking?: ReactNode;
  /** 進行を始めたとき「前に使ったシナリオ」へ覚えられなかった（#672）。欄の近くに「この端末には記録を残せません」を出す */
  recentUnavailable?: boolean;
  /** お題の一覧（#423）。空なら取り込みは出ない */
  topicList?: readonly TopicListItem[] | undefined;
}

/** 足した・消した直後に押下を受け付けない長さ（中身がずれるので、二度押しの 2 回目が「消す」などに当たる） */
const GUARD_MS = 500;
const NO_TOPICS: readonly TopicListItem[] = [];
/** 脇（盤と主の操作）が行の下に積まれる幅（`.ui-workspace` の段組みの境） */
const STACKED_QUERY = '(width < 64rem)';

/** 主の操作を押せない理由（押せるなら空）。読み上げに届くよう、常設の status に入れる */
function actionReason(check: DraftCheck, hasSteps: boolean, sameAsRoom: boolean): { text: string; isError: boolean } {
  if (!check.ok) return { text: hasSteps ? check.reason : '', isError: true };
  if (!sameAsRoom) return { text: LOAD_FIRST_TEXT, isError: false };
  return { text: '', isError: false };
}

/**
 * 組む画面（#429 spec §4.2・§7.5）。左に行の一覧、右にプレビューの盤と主の操作。狭い幅では
 * 行 → サンプルの開閉 → 盤と操作 → 保存 の順に積む（DOM の順）。
 */
export function ScenarioBuilder({ view, canOperate, onLoad, onStart, soundSettings, parking, recentUnavailable = false, topicList = NO_TOPICS }: Props) {
  const room = inputFromView(view);
  const { draft, changed, roomKey, setDraft, adoptRoom, markSent } = useScenarioDraft(room);
  const wallNow = useWallClock();
  const reducedMotion = usePrefersReducedMotion();
  const reasonId = useId();
  const titleId = useId();
  const sampleRepeatId = useId();
  const roundsId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  // 「前に使ったシナリオ」が消して無くなったとき、フォーカスを会の名前へ移す（消えた要素にフォーカスは残らない）
  const focusTitle = useCallback((): void => titleRef.current?.focus(), []);
  const [focusRequest, setFocusRequest] = useState<FocusRequest>(null);
  // 開いている確かめ（同時に開くのは 1 つ）。空にする確かめは、開いたときの下書きと同じ間だけ有効（別の下書きに入れ替わったら閉じる）
  const [confirming, setConfirming] = useState<{ kind: 'clear'; draft: Draft } | { kind: 'sample' } | { kind: 'recent' } | null>(null);
  const onSampleAsk = useCallback((asking: boolean): void => {
    setConfirming((c) => (asking ? { kind: 'sample' } : c?.kind === 'sample' ? null : c));
  }, []);
  const onRecentAsk = useCallback((asking: boolean): void => {
    setConfirming((c) => (asking ? { kind: 'recent' } : c?.kind === 'recent' ? null : c));
  }, []);
  const closeClear = useCallback((): void => {
    setConfirming((c) => (c?.kind === 'clear' ? null : c));
  }, []);
  const focusAdd = useCallback((): void => setFocusRequest('add'), []);
  // まとめて足した行の key（直近の 1 回）。下書きが丸ごと入れ替わると行が無くなり、知らせの行も下りる
  const [addedKeys, setAddedKeys] = useState<ReadonlySet<number> | null>(null);
  // 消した知らせは、その下書きのままの間だけ出す
  const [importStatus, setImportStatus] = useState<(NonNullable<ImportStatus> & { readonly draft: Draft }) | null>(null);
  const importSeqRef = useRef(0);
  const [guard, setGuard] = useState(false);
  const [undone, setUndone] = useState(false);
  const importToggleRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLLIElement>(null);
  // 足した直後の 1 回だけ、知らせの行を画面に入れる
  const revealRef = useRef(false);

  useEffect(() => {
    if (!guard) return;
    const timer = setTimeout(() => setGuard(false), GUARD_MS);
    return () => clearTimeout(timer);
  }, [guard]);

  const stacked = useMediaQuery(STACKED_QUERY);
  const actionsRef = useRef<HTMLDivElement>(null);
  const totalRef = useRef<HTMLParagraphElement>(null);
  /** 知らせの行から読み込んだ: 次の描画の後に「開始」のある所へ送る */
  const toActionsRef = useRef(false);
  useEffect(() => {
    if (!toActionsRef.current) return;
    toActionsRef.current = false;
    // 押したボタンは知らせの行ごと消える。開始に置くと続けて押した Enter で進行が始まるので、合計へ
    totalRef.current?.focus({ preventScroll: true });
    // jsdom は scrollIntoView を持たないので ?.
    // 読み込みが届くと上の理由の行が消えて操作が上がるので、端でなく中ほどへ
    actionsRef.current?.scrollIntoView?.({ block: 'center' });
  });

  // 消した後は開くボタンへ（行が減った後の位置で送る）。一覧が空になって無ければ「ステップを追加」へ
  useEffect(() => {
    if (!undone) return;
    setUndone(false);
    if (importToggleRef.current !== null) importToggleRef.current.focus();
    else focusAdd();
  }, [undone, focusAdd]);

  useEffect(() => {
    if (focusRequest !== 'add') return;
    // 上限で押せない「ステップを追加」には置けないので、会の名前へ
    const button = addRef.current;
    (button !== null && !button.disabled ? button : titleRef.current)?.focus();
    setFocusRequest(null);
  }, [focusRequest]);

  const check = checkDraft(draft, DEFAULT_ERROR_TEXT);
  const sameAsRoom = check.ok && scenarioKey(check.input) === roomKey;
  const roomReady = view.steps.length > 0;
  const canLoad = canOperate && check.ok && !sameAsRoom;
  const canStart = canOperate && roomReady && sameAsRoom;
  const draftIsEmpty = isEmptyDraft(draft);
  // ルームのシナリオの写しのままの下書き（ルームが空なら写しではない）。消えても取り戻せるので確かめない
  const draftIsRoom = roomReady && isUntouchedCopy(draft, roomKey);
  // 確かめずに捨ててよい下書きか（「サンプルから選ぶ」と「下書きを空にする」で同じ基準）。
  // ルームの写しのままなら取り戻せるが、サンプルのくりかえしの欄は「ルームのシナリオに戻す」で戻らないので除く
  const draftIsDisposable = (draftIsEmpty || draftIsRoom) && draft.sampleRepeat === undefined;
  // 空にした下書きからも、ルームのシナリオへ戻れるようにする（ルームにシナリオがあるときだけ・知らせの文は「変わりました」のときだけ）
  const showBack = changed || (roomReady && draftIsEmpty);
  const preview = previewView(draft);
  const reason = actionReason(check, draft.steps.length > 0, sameAsRoom);
  const roundsNow = roundsOfDraft(draft);
  const describedBy = reason.text === '' ? undefined : reasonId;

  const remove = (i: number): void => {
    setDraft(removeStep(draft, i));
    setFocusRequest(focusAfterRemove(draft, i));
  };
  const move = (i: number, delta: -1 | 1): void => {
    const request = focusAfterMove(draft, i, delta);
    if (request === null) return;
    setDraft(moveStep(draft, i, delta));
    setFocusRequest(request);
  };
  // フォーカスの移し先は ClearDraftControl が決める（押せなくなった「下書きを空にする」ではなく「ステップを追加」へ）
  const clear = (): void => {
    setDraft(clearedDraft());
  };
  const clearAsking = confirming?.kind === 'clear' && confirming.draft === draft;
  const add = (): void => {
    const next = addStep(draft);
    setDraft(next);
    const request = focusAfterAdd(draft, next);
    if (request !== null) setFocusRequest(request);
  };

  const importTopics = (titles: readonly string[], minutes: number): void => {
    const next = addTopicSteps(draft, titles, minutes);
    const first = next.steps[draft.steps.length];
    if (next === draft || first === undefined) return;
    setDraft(next);
    setAddedKeys(new Set(next.steps.slice(draft.steps.length).map((s) => s.key)));
    setImportStatus({ kind: 'added', count: titles.length, seq: ++importSeqRef.current, draft: next });
    setGuard(true);
    revealRef.current = true;
    setFocusRequest({ key: first.key, target: 'name' });
  };
  // 知らせの行は、残っている最初の足した行の前に置く
  const remaining = addedKeys === null ? [] : draft.steps.filter((s) => addedKeys.has(s.key));
  const noticeKey = remaining[0]?.key;
  const removeImported = (): void => {
    if (addedKeys === null) return;
    const next = removeStepsByKey(draft, addedKeys);
    setDraft(next);
    setAddedKeys(null);
    setImportStatus({ kind: 'removed', count: remaining.length, seq: ++importSeqRef.current, draft: next });
    setGuard(true);
    setUndone(true);
  };
  const load = (): void => {
    if (!check.ok) return;
    markSent(check.input);
    setAddedKeys(null);
    onLoad(check.input);
  };
  const statusIsOver = importStatus?.kind === 'removed' ? importStatus.draft !== draft : remaining.length === 0;
  const shownStatus = statusIsOver ? null : importStatus;

  return (
    <div className="ui-workspace ui-workspace--side-end builder" data-guard={guard ? '' : undefined}
      // 止めた押下はここに当たる。既定の動きのままだと、足した行へ移したフォーカスが外れる
      onMouseDown={guard ? (event) => event.preventDefault() : undefined}
    >
      <div className="ui-workspace-main builder-main">
        <div className={showBack ? 'builder-changed' : 'builder-changed builder-changed--idle'}>
          {/* ライブリージョンは常に置き、文だけを差し替える（入れた瞬間の領域は読み上げられないことがある）。
              ボタンは領域の外（読み上げに操作の名前を混ぜない） */}
          <p role="status" className="builder-changed-text ui-note">
            {changed ? SCENARIO_CHANGED_NOTE : ''}
          </p>
          {showBack && (
            <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={adoptRoom}>
              {BACK_TO_ROOM_SCENARIO_BUTTON}
            </button>
          )}
        </div>
        <section className="ui-panel builder-panel">
          <div className="builder-title">
            <label htmlFor={titleId}>{SCENARIO_TITLE_LABEL}</label>
            <input
              ref={titleRef}
              id={titleId}
              className="ui-input builder-title-input"
              autoComplete="off"
              maxLength={MAX_SCENARIO_TITLE}
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: clipTitle(event.target.value) })}
            />
          </div>
          {draft.sampleRepeat !== undefined && (
            <div className="builder-rounds">
              <label htmlFor={sampleRepeatId}>{SAMPLE_REPEAT_LABEL}</label>
              <div className="builder-minutes">
                <select
                  id={sampleRepeatId}
                  className="ui-select builder-minutes-input"
                  value={draft.sampleRepeat.count}
                  onChange={(event) => setDraft(changeSampleRepeats(draft, Number(event.target.value)))}
                >
                  {Array.from({ length: maxSampleRepeats(draft, draft.sampleRepeat) }, (_, index) => (
                    <option key={index + 1} value={index + 1}>{index + 1}</option>
                  ))}
                </select>
                <span className="builder-minutes-unit" aria-hidden="true">{ROUNDS_UNIT}</span>
              </div>
            </div>
          )}
          {draft.steps.length > 0 && (
            <ol className="builder-rows">
              {draft.steps.map((step, i) => (
                <Fragment key={step.key}>
                {step.key === noticeKey && addedKeys !== null && (
                  <li ref={noticeRef} className="builder-added">
                    <span className="ui-note">{importAddedStatus(addedKeys.size)}</span>
                    <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={removeImported}>
                      {importUndoButton(remaining.length)}
                    </button>
                    {/* 脇が下に積まれる幅では、主の操作が何画面も下になる。足した所で次の一手を出す */}
                    {stacked && !check.ok && <span className="ui-note ui-note--error builder-added-reason">{check.reason}</span>}
                    {stacked && check.ok && !sameAsRoom && (
                      <button
                        type="button"
                        className="ui-button builder-added-load"
                        disabled={!canLoad}
                        onClick={() => {
                          load();
                          setGuard(true);
                          toActionsRef.current = true;
                        }}
                      >
                        {LOAD_TO_ROOM_BUTTON}
                      </button>
                    )}
                  </li>
                )}
                <StepEditorRow
                  step={step}
                  number={i + 1}
                  isFirst={i === 0}
                  isLast={i === draft.steps.length - 1}
                  focus={focusRequest !== null && focusRequest !== 'add' && focusRequest.key === step.key ? focusRequest.target : null}
                  onFocused={() => {
                    setFocusRequest(null);
                    if (!revealRef.current) return;
                    revealRef.current = false;
                    // focus() はカーソルを末尾に置くので、狭い幅では題の先頭が隠れる
                    const name = document.activeElement;
                    if (name instanceof HTMLInputElement) {
                      name.setSelectionRange(0, 0);
                      name.scrollLeft = 0;
                    }
                    // jsdom は scrollIntoView を持たないので ?.
                    noticeRef.current?.scrollIntoView?.({ block: 'nearest' });
                  }}
                  onChange={(patch) => setDraft(updateStep(draft, i, patch))}
                  onMove={(delta) => move(i, delta)}
                  onRemove={() => remove(i)}
                />
                </Fragment>
              ))}
            </ol>
          )}
          <div className="builder-add">
            <button ref={addRef} type="button" className="ui-button ui-button--secondary" disabled={!canAddStep(draft)} onClick={add}>
              {ADD_STEP_BUTTON}
            </button>
            {!canAddStep(draft) && (
              <span className="builder-add-note">{addBlockedByItems(draft) ? MAX_STEPS_NOTE : MAX_PLANNED_NOTE}</span>
            )}
          </div>
          <div className="builder-rounds">
            <label htmlFor={roundsId}>{ROUNDS_LABEL}</label>
            <div className="builder-minutes">
              <button
                type="button"
                className="ui-button ui-button--secondary builder-bump"
                aria-label={roundsMinusLabel}
                disabled={roundsNow !== null && roundsNow <= MIN_ROUNDS}
                onClick={() => setDraft({ ...draft, rounds: bumpRounds(draft, -1) })}
              >
                −
              </button>
              <input
                id={roundsId}
                type="number"
                inputMode="numeric"
                className="ui-input builder-minutes-input"
                min={MIN_ROUNDS}
                max={MAX_ROUNDS}
                step={1}
                value={draft.rounds}
                onChange={(event) => setDraft({ ...draft, rounds: event.target.value })}
              />
              <button
                type="button"
                className="ui-button ui-button--secondary builder-bump"
                aria-label={roundsPlusLabel}
                disabled={roundsNow !== null && roundsNow >= MAX_ROUNDS}
                onClick={() => setDraft({ ...draft, rounds: bumpRounds(draft, 1) })}
              >
                +
              </button>
              <span className="builder-minutes-unit" aria-hidden="true">
                {ROUNDS_UNIT}
              </span>
            </div>
          </div>
        </section>
        {/* 主の欄（会の名前・ステップ・くりかえし）の下に控えめに置く（主役を押しのけない） */}
        <div className="builder-draft-tools">
          <TopicListImport
            items={topicList}
            draft={draft}
            status={shownStatus}
            toggleRef={importToggleRef}
            onImport={importTopics}
            onFocusFallback={focusAdd}
          />
          <SampleMenu
            draftIsDisposable={draftIsDisposable}
            suppressed={clearAsking || confirming?.kind === 'recent'}
            onAsk={onSampleAsk}
            onPick={(sample) => setDraft({ ...draftFromInput(sample), sampleRepeat: sample.repeat })}
          />
          <ClearDraftControl
            asking={clearAsking}
            canClear={canClearDraft(draft)}
            needsConfirm={!draftIsDisposable}
            onOpen={() => setConfirming({ kind: 'clear', draft })}
            onClose={closeClear}
            onClear={clear}
            onFocusFallback={focusAdd}
          />
        </div>
      </div>
      <div className="ui-workspace-side builder-side">
        <section className="ui-panel builder-preview">
          <p ref={totalRef} tabIndex={-1} className="builder-total">
            {roundsNow !== null && roundsInRange(roundsNow) && roundsNow >= 2
              ? perRoundSummaryParts(perRoundMinutes(draft), roundsNow, totalMinutes(draft)).map((part, i) => (
                  <Fragment key={part}>
                    {i > 0 && ' '}
                    <span className="builder-total-chunk">{part}</span>
                  </Fragment>
                ))
              : plannedSummary(perRoundMinutes(draft))}
          </p>
          {preview !== null && <Dial view={preview} wallNow={wallNow} reducedMotion={reducedMotion} />}
          <p id={reasonId} role="status" className={reason.isError ? 'builder-reason ui-note ui-note--error' : 'builder-reason ui-note'}>
            {reason.text}
          </p>
          <div ref={actionsRef} className="builder-actions">
            {/* 主は次にやること 1 つ。下書きがルームと違えば読み込む、同じなら開始 */}
            <button
              type="button"
              className={canStart ? 'ui-button ui-button--secondary' : 'ui-button ui-button--lg'}
              disabled={!canLoad}
              aria-describedby={describedBy}
              onClick={load}
            >
              {LOAD_TO_ROOM_BUTTON}
            </button>
            <button
              type="button"
              className={canStart ? 'ui-button ui-button--lg' : 'ui-button ui-button--secondary'}
              disabled={!canStart}
              aria-describedby={describedBy}
              onClick={onStart}
            >
              {START_BUTTON}
            </button>
          </div>
        </section>
        {soundSettings}
        {parking}
        <RecentScenarioList
          onPick={(s) => setDraft(draftFromInput(s))}
          needsConfirm={(s) => !draftIsDisposable && !(check.ok && scenarioKey(check.input) === scenarioKey(s))}
          suppressed={clearAsking || confirming?.kind === 'sample'}
          onAsk={onRecentAsk}
          unavailable={recentUnavailable}
          onEmptied={focusTitle}
        />
        <SavedScenarioList scenario={check.ok ? check.input : null} suggestedName={draft.title} onPick={(s) => setDraft(draftFromInput(s))} />
      </div>
    </div>
  );
}
