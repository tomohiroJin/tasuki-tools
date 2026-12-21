/**
 * 用意の画面（#735 設計 §4.2・§4.7・#764）。行き先の行（名前 × 回数）・割り振る人・「行き先を開くまで伏せる」・始める・テンプレート。
 *
 * - **空の欄が常に最後に 1 つあり**、そこへ入れて Enter で次の欄へ移る（ボタンを探さない）。字が入ると回数と消すが出る。
 *   日本語の変換中の Enter（`isComposing`）では移らない
 * - 回数は −/＋ で 1 つずつ。行き先は消す。並べ替えの「上へ・下へ」は無い（行を消して入れ直す）
 * - 「行き先を全部消す」は一手で消し、知らせに「元に戻す」を出す
 * - 割り振る人は、あみだを開いている参加者（フレームの `present`）の札。押して入・切する。**既定は全員**（外した人だけを覚える）
 * - 「行き先を開くまで伏せる」の既定は入。直前に始めた行き先は、端末に覚え、誰も用意を変えていないときだけテンプレートの一覧の先頭に出す
 * - 始められない理由は、知らせに字で出す（押せないボタンだけにしない）
 * - **用意はサーバーの部屋の状態で、全員で共有する**（#784）。行・割り振る人・伏せるの変更は `amida.draft` で丸ごと送り、
 *   画面は届いた用意（`draft`）を描く。打っている欄は上書きしない。「始める」は届いた版（`rev`）を送る（編集の仕組みは `use-shared-draft.ts`）
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { MAX_DESTINATION_LENGTH, MAX_ROW_COUNT, expandDestinations, lineEstimate, startBlockOf, type DraftRow, type DraftView } from '@tasuki/amida-core';
import {
  ADD_ROW_LABEL,
  BLOCK_TEXT,
  CLEARED_TEXT,
  CLEAR_ALL,
  COUNT_LESS_TEXT,
  COUNT_MORE_TEXT,
  DESTINATIONS_HEADING,
  DRAFT_EMPTY_TEXT,
  DRAFT_MOVED_TEXT,
  DRAFT_SYNCING_TEXT,
  GUEST_PROBLEM_TEXT,
  HIDDEN_LABEL,
  MEMBERS_EMPTY,
  MEMBERS_HEADING,
  NEXT_ROW_HINT,
  REMOVE_TEXT,
  SETUP_HEADING,
  START_BUTTON,
  START_LAPSED_TEXT,
  START_OTHER_CHANGED_TEXT,
  START_PENDING_TEXT,
  TEMPLATE_TOGGLE,
  UNDO_CLEAR,
  countGroupLabel,
  countLessLabel,
  countMoreLabel,
  countValueText,
  destinationNameLabel,
  draftEditedByText,
  estimateText,
  hiddenHintText,
  membersSummaryText,
  ROW_LIMIT_FULL_TEXT,
  ROW_LIMIT_OVER_TEXT,
  noDutyText,
  removeNamedLabel,
  rowCountText,
  selfName,
} from '../copy';
import { ADD_FIELD_ID, makeRowId, useSharedDraft, type DraftAck } from '../hooks/use-shared-draft';
import type { DraftRequest } from '../hooks/use-amida-sync';
import type { AmidaPerson } from '../server-message';
import { loadLastRows, safeLocalStorage, saveLastRows } from '../storage/templates';
import { checkGuestName, makeGuestId } from '../setup/guests';
import { AmidaFrame } from './AmidaFrame';
import { GuestForm } from './GuestForm';
import { TemplatePanel } from './TemplatePanel';

export interface SetupPanelProps {
  readonly present: readonly AmidaPerson[];
  readonly selfId: string | null;
  /** 共有の用意（サーバーから届いた最後のもの） */
  readonly draft: DraftView;
  readonly canOperate: boolean;
  /** 用意の書き換えへの、いちばん新しい返事（番号つき） */
  readonly ack?: DraftAck | null;
  /** 用意を丸ごと送る（返事を待たない）。`seq` は通し番号 */
  onDraft(request: DraftRequest, seq: number): void;
  /** 共有の用意から始める（画面に出ていた版と、割り振る人の ID を運ぶ） */
  onStart(rev: number, members: readonly string[]): void;
}

export function SetupPanel({ present, selfId, draft, canOperate, ack = null, onDraft, onStart }: SetupPanelProps) {
  const shared = useSharedDraft(
    draft,
    onDraft,
    present.map((person) => person.id),
    ack,
    selfId,
  );
  const { model, fields } = shared;
  const [templatesOpen, setTemplatesOpen] = useState(false);
  /** 「全部消す」の前の行（元に戻す用）。何か入れたら下ろす */
  const [cleared, setCleared] = useState<readonly DraftRow[] | null>(null);
  const ids = useId();
  const headingId = `${ids}-h`;
  const hintId = `${ids}-hint`;
  const readoutId = `${ids}-readout`;
  const inputId = (rowId: string): string => `${ids}-name-${rowId}`;

  // ほかの人が消した行の字を、足す欄へ移したら、フォーカスもそこへ移す
  const { focusRequest, clearFocusRequest } = shared;
  useEffect(() => {
    if (focusRequest === null) return;
    document.getElementById(`${ids}-name-${focusRequest}`)?.focus();
    clearFocusRequest();
  }, [focusRequest, clearFocusRequest, ids]);

  const members = present.filter((person) => !model.excluded.includes(person.id));
  // 足す欄の字は、押すと欄を離れて行になるので、上限に空きがあれば 1 行として数える（行が 0 でも、打ってすぐ押せる）
  const pendingCounted = shared.pending.trim().length > 0 && !shared.full;
  const countedRows = pendingCounted ? [...model.rows, { id: ADD_FIELD_ID, name: shared.pending.trim(), count: 1 }] : model.rows;
  const names = expandDestinations(countedRows);
  // 割り振る人 = いる人（外していない）＋ゲスト（#786）。ゲストも縦線を持つので、見積もりと「始められない理由」に数える
  const memberCount = members.length + model.guests.length;
  const estimate = lineEstimate(names.length, memberCount);
  const block = startBlockOf(countedRows, memberCount);
  /** 前回の行き先は、誰も用意を変えていないときだけ、テンプレートの一覧の先頭に出す */
  const lastRows = draft.editedBy === null ? loadLastRows(safeLocalStorage()) : null;

  /**
   * 「始める」。送っていない書き換え（足す欄の確定を含む）があるうちに押されたら、押下を捨てず保留する
   * （押すと先に欄を離れて書き換えが送られ、その間は押せなくなって、押下が消えていた）。自分の返事が全部届いたら、その時点の版で始める。
   * 保留の間にほかの人の書き換えが届いたら、返事の保険が切れたら、保留をやめて知らせる（見ていない中身では始めない）
   */
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const [startNotice, setStartNotice] = useState<string | null>(null);
  const lapsesAtPress = useRef(0);
  const revSeen = useRef(0);
  const editsAtPress = useRef(0);
  /** 押した時に見ていた、割り振る人の ID（保留の間に顔ぶれが変わったら、見ていない顔ぶれでは始めない） */
  const membersAtPress = useRef<readonly string[]>([]);
  const fireStart = (): void => {
    startingRef.current = false;
    setStarting(false);
    saveLastRows(safeLocalStorage(), model.rows);
    onStart(
      draft.rev,
      members.map((person) => person.id),
    );
  };
  const start = (): void => {
    if (block !== null || !canOperate || startingRef.current) return;
    setStartNotice(null);
    if (!shared.dirty && !pendingCounted) {
      fireStart();
      return;
    }
    startingRef.current = true;
    setStarting(true);
    lapsesAtPress.current = shared.lapses;
    editsAtPress.current = shared.edits;
    revSeen.current = draft.rev;
    membersAtPress.current = members.map((person) => person.id);
    // 足す欄の字を行にして送る（押すと欄を離れる操作と同じ）。送った返事が届くまで保留する
    if (pendingCounted) shared.submit();
  };
  // 用意のどの書き換えでも、始めるの知らせは消す
  useEffect(() => setStartNotice(null), [shared.edits]);
  useEffect(() => {
    if (!starting) return;
    const giveUp = (text: string): void => {
      startingRef.current = false;
      setStarting(false);
      setStartNotice(text);
    };
    // 保留中に利用者が用意を書き換えたら、保留をやめる（押した時点の用意でなくなる。知らせは要らない。自分で変えたため）
    if (shared.edits !== editsAtPress.current) {
      startingRef.current = false;
      setStarting(false);
      return;
    }
    if (shared.lapses !== lapsesAtPress.current) {
      giveUp(START_LAPSED_TEXT);
      return;
    }
    if (draft.rev !== revSeen.current) {
      if (draft.editedBy !== null && draft.editedBy.id !== selfId) {
        giveUp(START_OTHER_CHANGED_TEXT);
        return;
      }
      revSeen.current = draft.rev;
    }
    // 保留の間に、割り振る人が増えた・減った（版は進まない）なら、押した時に見ていた顔ぶれでは始まらない
    const nowIds = members.map((person) => person.id);
    if (nowIds.length !== membersAtPress.current.length || nowIds.some((id) => !membersAtPress.current.includes(id))) {
      giveUp(START_OTHER_CHANGED_TEXT);
      return;
    }
    if (shared.dirty || !canOperate) return;
    // 始められない理由（`block`）は、行き先（自分の書き換えで保留をやめる・ほかの人の書き換えで知らせて止まる）と
    // 割り振る人（上で顔ぶれを比べて止まる）が変わらない限り、押した時のまま変わらない。ここへ来る時点で、押した時に確かめた「始められる」のまま
    fireStart();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fireStart は毎回作り直す。押した時点の値でなく、いまの値で始める
  }, [starting, shared.dirty, shared.lapses, shared.edits, block, draft.rev, draft.editedBy, selfId, canOperate, members.map((person) => person.id).join(',')]);

  /** ゲストを足す。通れば `null`、通らなければ理由の字（欄の下に出る） */
  const addGuest = (raw: string): string | null => {
    const checked = checkGuestName(raw, present, model.guests);
    if (!checked.ok) return GUEST_PROBLEM_TEXT[checked.problem];
    setCleared(null);
    shared.addGuest({ id: makeGuestId(makeRowId), name: checked.name });
    return null;
  };

  const onNameKeyDown = (index: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    const next = fields[index + 1];
    // 足す欄（最後）は Enter で確定する（空きがあれば行にして送る）。欄は同じ要素のまま、続けて打てる
    if (next === undefined) shared.submit();
    else document.getElementById(inputId(next.row.id))?.focus();
  };

  // 送り主が空でも、版が進んでいれば「まだ空です」とは言わない（名簿から去った人を外した人から刈ったときは、版が進み送り主が空になる）
  const editedText =
    draft.editedBy === null ? (draft.rev === 0 ? DRAFT_EMPTY_TEXT : '') : draftEditedByText(draft.editedBy.name, draft.editedBy.id === selfId);
  const holdReason = shared.dirty ? DRAFT_SYNCING_TEXT : null;

  const readout =
    cleared !== null ? (
      <>
        <span>{CLEARED_TEXT}</span>
        <button
          type="button"
          className="ui-button ui-button--quiet ui-button--sm"
          onClick={() => {
            shared.restore(cleared);
            setCleared(null);
          }}
        >
          {UNDO_CLEAR}
        </button>
      </>
    ) : (
      <>
        {/* 変えた人が替わったときだけ読み上げる文が変わる。打つたびに変わる見積もりは読み上げない（aria-live="off"） */}
        <span>{editedText}</span>
        <span aria-live="off">
          {block !== null ? (
            <span className="amida-block">{BLOCK_TEXT[block]}</span>
          ) : holdReason !== null ? (
            <span className="amida-block">{holdReason}</span>
          ) : (
            <>
              {estimateText(estimate.lines, estimate.quota)}
              {estimate.noDuty > 0 && ` ${noDutyText(estimate.noDuty)}`}
            </>
          )}
        </span>
        {startNotice !== null && <span>{startNotice}</span>}
        {shared.moved && <span>{DRAFT_MOVED_TEXT}</span>}
        {shared.overflow ? <span>{ROW_LIMIT_OVER_TEXT}</span> : shared.full ? <span>{ROW_LIMIT_FULL_TEXT}</span> : null}
      </>
    );
  // 送っていない書き換えがあっても押せる（押下は保留する）。保留中だけ、二度押しを防ぐために押せない
  const blocked = block !== null || !canOperate || starting;

  return (
    <AmidaFrame
      step="setup"
      heading={SETUP_HEADING}
      headingId={headingId}
      tools={
        <>
          <button type="button" className="ui-button ui-button--quiet ui-button--sm" aria-expanded={templatesOpen} onClick={() => setTemplatesOpen((open) => !open)}>
            {TEMPLATE_TOGGLE}
          </button>
          <button
            type="button"
            className="ui-button ui-button--quiet ui-button--sm"
            disabled={model.rows.length === 0 || !canOperate}
            onClick={() => setCleared(shared.clearAll())}
          >
            {CLEAR_ALL}
          </button>
        </>
      }
      readout={readout}
      readoutId={readoutId}
      actions={
        <button type="button" className="ui-button" disabled={blocked} aria-describedby={blocked ? readoutId : undefined} onClick={start}>
          {starting ? START_PENDING_TEXT : START_BUTTON}
        </button>
      }
    >
      <div className="su">
        <section className="su-dest" aria-labelledby={`${ids}-dest`}>
          <div className="ui-section-head su-head">
            <h3 id={`${ids}-dest`}>
              {DESTINATIONS_HEADING}
              <span className="su-count">{rowCountText(estimate.lines)}</span>
            </h3>
          </div>
          <p className="ui-note su-hint" id={hintId}>
            {NEXT_ROW_HINT}
          </p>
          <ol className="su-rows">
            {fields.map(({ row, empty }, index) => (
              <li key={row.id} className={`su-row${empty ? ' is-empty' : ''}`}>
                <span className="su-row-no" aria-hidden="true">
                  {empty ? '＋' : index + 1}
                </span>
                <input
                  id={inputId(row.id)}
                  className="ui-input su-name"
                  aria-label={empty ? ADD_ROW_LABEL : destinationNameLabel(index + 1)}
                  aria-describedby={empty ? hintId : undefined}
                  placeholder={empty ? ADD_ROW_LABEL : undefined}
                  enterKeyHint="next"
                  maxLength={MAX_DESTINATION_LENGTH}
                  disabled={!canOperate}
                  value={row.name}
                  onChange={(event) => {
                    setCleared(null);
                    shared.type(row.id, event.currentTarget.value);
                  }}
                  onFocus={() => shared.focus(row.id)}
                  onBlur={() => shared.blur(row.id)}
                  onKeyDown={onNameKeyDown(index)}
                />
                {!empty && (
                  <>
                    <span className="su-stepper" role="group" aria-label={countGroupLabel(row.name.trim())}>
                      <button
                        type="button"
                        className="su-step"
                        aria-label={countLessLabel(row.name.trim())}
                        disabled={row.count <= 1 || !canOperate}
                        onClick={() => shared.setCount(row.id, row.count - 1)}
                      >
                        {COUNT_LESS_TEXT}
                      </button>
                      <span className="su-step-value" aria-live="polite">
                        {countValueText(row.count)}
                      </span>
                      <button
                        type="button"
                        className="su-step"
                        aria-label={countMoreLabel(row.name.trim())}
                        disabled={row.count >= MAX_ROW_COUNT || !canOperate}
                        onClick={() => shared.setCount(row.id, row.count + 1)}
                      >
                        {COUNT_MORE_TEXT}
                      </button>
                    </span>
                    <button
                      type="button"
                      className="su-remove"
                      aria-label={removeNamedLabel(row.name.trim())}
                      disabled={!canOperate}
                      onClick={() => {
                        setCleared(null);
                        shared.remove(row.id);
                      }}
                    >
                      {REMOVE_TEXT}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section className="su-side" aria-label={MEMBERS_HEADING}>
          {templatesOpen && (
            <TemplatePanel
              rows={model.rows}
              lastRows={lastRows}
              onApply={(next) => {
                setCleared(null);
                shared.applyTemplate(next);
              }}
            />
          )}
          <details className="su-members-box" open>
            <summary>
              {MEMBERS_HEADING}
              <span className="su-count">{membersSummaryText(members.length, present.length, model.guests.length)}</span>
            </summary>
            <div className="su-members-body">
            {present.length === 0 ? (
              <p className="ui-note">{MEMBERS_EMPTY}</p>
            ) : (
              <ul className="su-members">
                {present.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      className="su-member"
                      aria-pressed={!model.excluded.includes(person.id)}
                      disabled={!canOperate}
                      onClick={() => shared.toggleMember(person.id)}
                    >
                      {person.id === selfId ? selfName(person.name) : person.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <GuestForm guests={model.guests} disabled={!canOperate} onAdd={addGuest} onRemove={shared.removeGuest} />
            </div>
          </details>
          <label className="su-switch">
            <input type="checkbox" role="switch" checked={model.hidden} disabled={!canOperate} onChange={(event) => shared.setHidden(event.currentTarget.checked)} />
            <span>{HIDDEN_LABEL}</span>
          </label>
          <p className="ui-note su-estimate">{hiddenHintText(model.hidden)}</p>
        </section>
      </div>
    </AmidaFrame>
  );
}
