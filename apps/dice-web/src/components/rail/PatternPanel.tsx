/**
 * 「式を組む・保存する」の枠（#769 設計 §2.4）。象牙のシート（`<dialog class="ui-drawer">`・`showModal()`）で開く。
 * 開閉はキーボードで操作でき（閉じるボタン・Esc）、閉じたら開いたボタンへフォーカスを戻す（`useSheet`）。
 *
 * 中身: ダイスを選ぶ・修正値・これから振るダイス（項の色）・ダイスの見た目（舞台が 3D を描いているときだけ。差し込み先 `onQualitySlot`）・
 * 保存したパターンの一覧（直す・消す。使う人のものが前）。下端に留めた所は、名前の見出しの行（直している印・知らせもここ）→ 名前の欄 →
 * 操作 2 つ（「この式で振る」「この式を保存」。直している間は「この式を保存」「この式で直す」）。保存したまま送らずに名前を付けられ、結果が見える。
 * 下端は本文の中の最後に置き、CSS で留める（画面が低いときは留めず、中身と一緒に送る。`input.css`）。留めないときは、
 * 「直す」の後に名前の欄へ、保存・直す・消すの後に知らせへ、本文を送る。
 * 組んでいる式は式の欄（脇・帯）と同じ 1 つ（`useRollDraft`）で、ここで変えると欄の文字も書き直される。
 *
 * - 消した後のフォーカスは、次の札の「直す」（無ければ一覧の見出し）へ移す
 * - 結果の知らせは `role="status"` の 1 か所（空でも置いたままにする）
 */
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { validateSpec } from '@tasuki/dice-core';
import { CLOSE_BUTTON } from '../../copy';
import {
  CLEAR_BUTTON_INPUT,
  PANEL_ROLL,
  PANEL_SAVE,
  PANEL_TITLE,
  PANEL_UPDATE,
  PATTERNS_HEADING,
  PATTERN_DELETE,
  PATTERN_DELETED,
  PATTERN_EDIT,
  PATTERN_NAME_LABEL,
  PATTERN_NEED_DICE,
  PATTERN_SAVED,
  PATTERN_UPDATED,
  PATTERN_WRITE_FAILED,
  SAVED_EMPTY,
  editingNote,
  patternDeleteLabel,
  patternEditLabel,
  patternsFullText,
  patternsHiddenText,
  PATTERN_REMOVED_ELSEWHERE,
} from '../../copy-input';
import type { RollDraft } from '../../hooks/use-roll-draft';
import type { PatternOutcome, SavedPatterns } from '../../hooks/use-saved-patterns';
import type { Sheet } from '../../hooks/use-sheet';
import { addColorVariant, addDie, removeDie, setTermColor, shiftModifier } from '../../input/draft';
import { MAX_PATTERNS, MAX_PATTERN_NAME, applyPattern, orderForDisplay, patternExpr, patternLabel, type Pattern } from '../../input/patterns';
import { acceptsPress, type DoneKind, type DonePress, type PressKind } from '../../input/press-guard';
import { DicePreview } from '../input/DicePreview';
import { FaceButtons } from '../input/FaceButtons';
import { ModifierControl } from '../input/ModifierControl';

export interface PatternPanelProps {
  readonly sheet: Sheet;
  readonly roll: RollDraft;
  readonly saved: SavedPatterns;
  /** 「ダイスの見た目」の差し込み先の要素を、舞台へ渡す（枠を開いている間だけ要素がある） */
  readonly onQualitySlot: (element: HTMLElement | null) => void;
  /** 保存・直した札の ID を伝える（閉じた後に一覧で見える所まで送るため） */
  readonly onStored: (id: string) => void;
}

/** 成功の知らせ（印を付ける） */
const DONE_TEXTS: readonly string[] = [PATTERN_SAVED, PATTERN_UPDATED, PATTERN_DELETED];

/** Enter は押している間くり返し届き、そのたびに click になる。くり返しは捨てる（Tab などほかのキーの繰り返しは止めない） */
function ignoreEnterRepeat(event: KeyboardEvent): void {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}

/** 結果の文言（無ければ null） */
function outcomeText(outcome: PatternOutcome, shown: number, hidden: number): string | null {
  switch (outcome) {
    case 'saved':
      return PATTERN_SAVED;
    case 'updated':
      return PATTERN_UPDATED;
    case 'deleted':
      return PATTERN_DELETED;
    case 'write-failed':
      return PATTERN_WRITE_FAILED;
    case 'full':
      return patternsFullText(MAX_PATTERNS, shown, hidden);
    case 'invalid':
      return PATTERN_NEED_DICE;
    case 'missing':
      return null;
  }
}

/** `target` が本文の見える範囲の外なら、全部見える所まで本文だけを送る（中にあれば何もしない。下端を留めている間はいつも中） */
function showInBody(body: HTMLElement | null, target: HTMLElement | null): void {
  if (body === null || target === null) return;
  const view = body.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  const top = box.top < view.top ? box.top - view.top : Math.max(0, box.bottom - view.bottom);
  if (top !== 0) body.scrollBy?.({ top, behavior: 'instant' });
}

export function PatternPanel({ sheet, roll, saved, onQualitySlot, onStored }: PatternPanelProps) {
  const titleId = useId();
  const listHeadingId = useId();
  const nameId = useId();
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  /** 次の描画の後に、本文の見える所へ送る先（下端を留めない大きさでは、操作した所から離れている） */
  const [reveal, setReveal] = useState<{ readonly target: 'name' | 'status' } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  /** 消した後にフォーカスを移す先の添字（消した行の、見せる順での位置。無ければ見出し） */
  const focusAfterDelete = useRef<{ index: number } | null>(null);
  /** 直し終えた後にフォーカスを移す札の ID */
  const focusAfterUpdate = useRef<string | null>(null);
  /** 直前に済んだ操作。続けての押下を受けるかを、押すたびに突き合わせる（`input/press-guard.ts`） */
  const done = useRef<DonePress | null>(null);

  const shownItems = orderForDisplay(saved.items);

  // 枠を閉じたら、直している途中の状態と知らせを片付ける（次に開いたとき、前の知らせが残らない）
  useEffect(() => {
    if (sheet.open) return;
    done.current = null;
    setName('');
    setEditingId(null);
    setStatus('');
  }, [sheet.open]);

  // 消した後は、次の札の「直す」（無ければ一覧の見出し）へフォーカスを移す
  useEffect(() => {
    const pending = focusAfterDelete.current;
    if (pending === null) return;
    focusAfterDelete.current = null;
    const list = orderForDisplay(saved.items);
    const next = list[Math.min(pending.index, list.length - 1)];
    const target = next === undefined ? headingRef.current : editButtons.current.get(next.id);
    target?.focus();
  }, [saved.items]);

  const editing = editingId === null ? null : (saved.items.find((pattern) => pattern.id === editingId) ?? null);

  // 直している途中の札が、自分の操作でなく他のタブの変更で無くなったら、直している印を片付けて知らせる
  // （自分で消すときは `remove` が先に `editingId` を空にするので、ここへは来ない）
  // この知らせへは本文を送らない（`report` を通さない）。利用者が操作している途中で、画面を勝手に動かさないため
  useEffect(() => {
    if (editingId === null || editing !== null) return;
    setEditingId(null);
    setName('');
    setStatus(PATTERN_REMOVED_ELSEWHERE);
  }, [editingId, editing]);
  const spec = roll.draft.spec;
  const specOk = validateSpec(spec).isOk();

  // 描き直した後に送る（札の増減で下端の位置が変わる）。消した後のフォーカスの移し替えより後に宣言する
  useEffect(() => {
    if (reveal === null) return;
    // 直し終えると「この式で直す」は無くなるので、直した札の「直す」へ移す（送りは知らせの側に任せる）
    const updated = focusAfterUpdate.current;
    focusAfterUpdate.current = null;
    if (updated !== null) editButtons.current.get(updated)?.focus({ preventScroll: true });
    showInBody(bodyRef.current, reveal.target === 'name' ? nameRef.current : statusRef.current);
  }, [reveal]);

  /** `at` は押した時刻（`event.timeStamp`） */
  const accepts = (kind: PressKind, at: number): boolean => acceptsPress(done.current, { kind, at }, { spec, name });
  /** 済んだ操作を控える。`nameAfter` は操作の後の欄の名前 */
  const settle = (kind: DoneKind, at: number, nameAfter: string): void => {
    done.current = { kind, at, spec, name: nameAfter };
  };

  const report = (outcome: PatternOutcome, shown = saved.items.length, hidden = saved.hidden): void => {
    setStatus(outcomeText(outcome, shown, hidden) ?? '');
    setReveal({ target: 'status' });
  };

  const save = (at: number): void => {
    if (!accepts('save', at)) return;
    if (!specOk) return report('invalid');
    const result = saved.add(name, spec);
    report(result.outcome, result.shown, result.hidden);
    if (result.outcome === 'saved' || result.outcome === 'write-failed') {
      settle(editingId === null ? 'saved' : 'saved-while-editing', at, '');
      if (result.id !== undefined) onStored(result.id);
      setName('');
      setEditingId(null);
    }
  };

  const update = (at: number): void => {
    if (editingId === null || !accepts('update', at)) return;
    if (!specOk) return report('invalid');
    const outcome = saved.update(editingId, name, spec);
    report(outcome);
    if (outcome === 'updated' || outcome === 'write-failed') {
      settle('updated', at, '');
      onStored(editingId);
      focusAfterUpdate.current = editingId;
      setName('');
      setEditingId(null);
    }
  };

  const startEdit = (pattern: Pattern, at: number): void => {
    if (!accepts('edit', at)) return;
    const next = applyPattern(roll.draft, pattern);
    roll.apply(next);
    // 式と名前は、この操作で欄に入る側を控える
    done.current = { kind: 'edit-started', at, spec: next.spec, name: pattern.name };
    setName(pattern.name);
    setEditingId(pattern.id);
    setStatus('');
    nameRef.current?.focus();
    setReveal({ target: 'name' });
  };

  const remove = (pattern: Pattern, index: number, at: number): void => {
    if (!accepts('delete', at)) return;
    if (editingId === pattern.id) {
      setEditingId(null);
      setName('');
    }
    const outcome = saved.remove(pattern.id);
    // 消えていなかった（他のタブが先に消した）ときは、フォーカスの移し先を残さない
    focusAfterDelete.current = outcome === 'missing' ? null : { index };
    if (outcome !== 'missing') settle('deleted', at, editingId === pattern.id ? '' : name);
    report(outcome);
  };

  const clearHere = (at: number): void => {
    const hadTerms = spec.terms.length > 0;
    const next = roll.clear();
    // 行が消えて一覧が上がる時だけ控える（空のまま押した時は、何も動かない）。式は、空に戻した後の側
    if (hadTerms) done.current = { kind: 'cleared', at, spec: next.spec, name };
  };

  const rollHere = (at: number): void => {
    if (accepts('roll', at) && roll.submit()) sheet.hide();
  };

  const draft = roll.draft;
  return (
    <dialog ref={sheet.dialogRef} className="ui-drawer dice-panel" aria-labelledby={titleId} onClose={sheet.onClose}>
      <div className="ui-drawer-head">
        <h2 id={titleId}>{PANEL_TITLE}</h2>
        <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={sheet.hide}>
          {CLOSE_BUTTON}
        </button>
      </div>
      {sheet.open && (
        <>
          <div ref={bodyRef} className="ui-drawer-body dice-panel-body">
            <div className="dice-panel-build">
              <FaceButtons draft={draft} onAdd={(sides) => roll.apply(addDie(draft, sides))} onRemove={(sides) => roll.apply(removeDie(draft, sides))} />
              <ModifierControl draft={draft} onShift={(delta) => roll.apply(shiftModifier(draft, delta))} />
              <DicePreview
                draft={draft}
                onColor={(index, color) => roll.apply(setTermColor(draft, index, color))}
                onVariant={(index) => roll.apply(addColorVariant(draft, index))}
              />
              <div ref={onQualitySlot} className="dice-panel-quality" />
              <div className="dice-panel-clear">
                <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={(event) => clearHere(event.timeStamp)}>
                  {CLEAR_BUTTON_INPUT}
                </button>
              </div>
            </div>
            <section className="dice-saved ui-stack ui-stack--tight" aria-labelledby={listHeadingId}>
              <h3 id={listHeadingId} ref={headingRef} tabIndex={-1} className="dice-block-heading">
                {PATTERNS_HEADING}
              </h3>
              {saved.items.length === 0 ? (
                saved.hidden === 0 && <p className="dice-hint ui-note">{SAVED_EMPTY}</p>
              ) : (
                <ul className="dice-saved-list">
                  {shownItems.map((pattern, index) => (
                    <li key={pattern.id} className="dice-saved-row" data-editing={pattern.id === editingId ? 'true' : undefined}>
                      <span className="dice-saved-label">
                        <b>{pattern.name}</b>
                        {/* 式は、入らないときも項の切れ目でだけ折る */}
                        <code>
                          {patternExpr(pattern)
                            .split(/(?!^)(?=[+-])/)
                            .map((term, i) => (
                              <Fragment key={i}>
                                {i > 0 && <wbr />}
                                {term}
                              </Fragment>
                            ))}
                        </code>
                      </span>
                      {/* 名前と式の幅を先に取り、入らないときは 2 つ組のまま次の段へ送る */}
                      <span className="dice-saved-actions">
                        <button
                          type="button"
                          ref={(node) => {
                            if (node === null) editButtons.current.delete(pattern.id);
                            else editButtons.current.set(pattern.id, node);
                          }}
                          className="ui-button ui-button--secondary ui-button--sm"
                          aria-label={patternEditLabel(patternLabel(pattern))}
                          onClick={(event) => startEdit(pattern, event.timeStamp)}
                          // 「この式で直す」を Enter で押しっぱなしにすると、フォーカスがここへ移って直し中に戻る
                          onKeyDown={ignoreEnterRepeat}
                        >
                          {PATTERN_EDIT}
                        </button>
                        <button
                          type="button"
                          className="ui-button ui-button--secondary ui-button--sm"
                          aria-label={patternDeleteLabel(patternLabel(pattern))}
                          onClick={(event) => remove(pattern, index, event.timeStamp)}
                          // 消した後は次の札へフォーカスが移るので、押しっぱなしで次々に消える
                          onKeyDown={ignoreEnterRepeat}
                        >
                          {PATTERN_DELETE}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {/* 端末には残しているが画面に出していない保存値がある（読めない項目・上限を超えた分）。一覧の件数と合わない理由を言う */}
              {saved.hidden > 0 && <p className="dice-hint ui-note dice-saved-hidden">{patternsHiddenText(saved.hidden)}</p>}
            </section>
            <div className="dice-panel-foot">
              <div className="dice-saved-name">
                {/* 直している印と知らせは名前の見出しの行に置く（出入りで段を増やさない） */}
                <div className="dice-panel-name-head">
                  {/* 直している間も欄の名前（読み上げ）は変えず、見える字だけを直している印に替える */}
                  <label htmlFor={nameId} className={editing === null ? undefined : 'ui-visually-hidden'}>
                    {PATTERN_NAME_LABEL}
                  </label>
                  {editing !== null && <p className="dice-saved-editing ui-note">{editingNote(patternLabel(editing))}</p>}
                  <p ref={statusRef} role="status" className="dice-saved-status ui-note" data-done={DONE_TEXTS.includes(status) ? 'true' : undefined}>
                    {status}
                  </p>
                  {/* 枠を開いている間、背景（外の式の欄）は操作・読み上げの外。「この式で振る」が振れなかった理由は枠の中に出す（外の欄の role=alert と二重に読み上げないよう status） */}
                  {roll.error !== null && (
                    <p role="status" className="dice-panel-error ui-note ui-note--error">
                      {roll.error}
                    </p>
                  )}
                </div>
                <input
                  id={nameId}
                  ref={nameRef}
                  className="ui-input"
                  type="text"
                  autoComplete="off"
                  maxLength={MAX_PATTERN_NAME}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              {/* ボタンはいつも 2 つ（直している間に 3 つにすると、狭い幅で段が増える）。主の操作は右。
                  直している間は「この式で振る」を引っ込める（組んだ式は外の欄と同じで、閉じれば「振る」で振れる） */}
              <div className="dice-panel-actions">
                {editing === null && (
                  <button key="roll" type="button" className="ui-button ui-button--secondary" disabled={!roll.canRoll} onClick={(event) => rollHere(event.timeStamp)}>
                    {PANEL_ROLL}
                  </button>
                )}
                <button
                  key="save"
                  type="button"
                  className={editing === null ? 'ui-button' : 'ui-button ui-button--secondary'}
                  aria-disabled={specOk ? undefined : 'true'}
                  onClick={(event) => save(event.timeStamp)}
                  onKeyDown={ignoreEnterRepeat}
                >
                  {PANEL_SAVE}
                </button>
                {editing !== null && (
                  <button key="update" type="button" className="ui-button" aria-disabled={specOk ? undefined : 'true'} onClick={(event) => update(event.timeStamp)}>
                    {PANEL_UPDATE}
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}
