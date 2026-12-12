/**
 * 用意の画面（#735 設計 §4.2・§4.7・#764）。行き先の行（名前 × 回数）・割り振る人・「行き先を開くまで伏せる」・始める・テンプレート。
 *
 * - **空の欄が常に最後に 1 つあり**、そこへ入れて Enter で次の欄へ移る（ボタンを探さない）。字が入ると回数と消すが出る。
 *   日本語の変換中の Enter（`isComposing`）では移らない
 * - 回数は −/＋ で 1 つずつ。行き先は消す。並べ替えの「上へ・下へ」は無い（行を消して入れ直す）
 * - 「行き先を全部消す」は一手で消し、知らせに「元に戻す」を出す
 * - 割り振る人は、あみだを開いている参加者（フレームの `present`）の札。押して入・切する。**既定は全員**（外した人だけを覚える）
 * - 「行き先を開くまで伏せる」の既定は入。直前に始めた行き先を、次に開いたときの既定にする（始めたときに端末へ覚える）
 * - 始められない理由は、知らせに字で出す（押せないボタンだけにしない）
 */
import { useId, useState, type KeyboardEvent } from 'react';
import {
  ADD_ROW_LABEL,
  BLOCK_TEXT,
  CLEARED_TEXT,
  CLEAR_ALL,
  COUNT_LESS_TEXT,
  COUNT_MORE_TEXT,
  DESTINATIONS_HEADING,
  HIDDEN_HINT,
  HIDDEN_LABEL,
  MEMBERS_EMPTY,
  MEMBERS_HEADING,
  NEXT_ROW_HINT,
  REMOVE_TEXT,
  SETUP_HEADING,
  START_BUTTON,
  TEMPLATE_TOGGLE,
  UNDO_CLEAR,
  countGroupLabel,
  countLessLabel,
  countMoreLabel,
  countValueText,
  destinationNameLabel,
  estimateText,
  membersSummaryText,
  noDutyText,
  removeNamedLabel,
  rowCountText,
  selfName,
} from '../copy';
import type { StartRequest } from '../hooks/use-amida-sync';
import type { AmidaPerson } from '../server-message';
import {
  EMPTY_ROW,
  MAX_ROW_COUNT,
  expandDestinations,
  isEmptyRow,
  lineEstimate,
  startBlockOf,
  withTrailingEmpty,
  withoutTrailingEmpty,
  type DestinationRow,
} from '../setup/destinations';
import { loadLastRows, safeLocalStorage, saveLastRows } from '../storage/templates';
import { AmidaFrame } from './AmidaFrame';
import { TemplatePanel } from './TemplatePanel';

export interface SetupPanelProps {
  readonly present: readonly AmidaPerson[];
  readonly selfId: string | null;
  readonly canOperate: boolean;
  onStart(request: StartRequest): void;
}

function initialRows(): DestinationRow[] {
  return withTrailingEmpty(loadLastRows(safeLocalStorage()) ?? []);
}

export function SetupPanel({ present, selfId, canOperate, onStart }: SetupPanelProps) {
  const [rows, setRows] = useState<DestinationRow[]>(initialRows);
  /** 外した人の id（既定は全員なので、外した人だけを持つ） */
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [hidden, setHidden] = useState(true);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  /** 「全部消す」の前の行（元に戻す用）。何か入れたら下ろす */
  const [cleared, setCleared] = useState<DestinationRow[] | null>(null);
  const ids = useId();
  const headingId = `${ids}-h`;
  const hintId = `${ids}-hint`;
  const readoutId = `${ids}-readout`;
  const inputId = (index: number): string => `${ids}-name-${index}`;

  const members = present.filter((person) => !excluded.has(person.id));
  const filled = withoutTrailingEmpty(rows);
  const names = expandDestinations(filled);
  const estimate = lineEstimate(names.length, members.length);
  const block = startBlockOf(filled, members.length);

  const change = (next: DestinationRow[]): void => {
    // 最後の空の欄は常に 1 つ（テンプレートの適用・行を消すときの整え。名前の編集は `updateRow`）
    setRows(withTrailingEmpty(withoutTrailingEmpty(next)));
    setCleared(null);
  };
  const updateRow = (index: number, patch: Partial<DestinationRow>): void => {
    const edited = rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
    // 編集した行は、空になっても動かさない（名前を消して打ち直すとき、回数を失わない）。
    // 後ろの空の行だけを 1 つに寄せ、最後が空の欄になるようにする
    setRows(withTrailingEmpty([...edited.slice(0, index + 1), ...withoutTrailingEmpty(edited.slice(index + 1))]));
    setCleared(null);
  };
  const removeRow = (index: number): void => change(rows.filter((_, i) => i !== index));

  const toggleMember = (id: string): void =>
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const start = (): void => {
    if (block !== null || !canOperate) return;
    saveLastRows(safeLocalStorage(), filled);
    onStart({ destinations: names, memberIds: members.map((m) => m.id), hidden });
  };

  const onNameKeyDown = (index: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    document.getElementById(inputId(index + 1))?.focus();
  };

  const readout =
    cleared !== null ? (
      <>
        <span>{CLEARED_TEXT}</span>
        <button
          type="button"
          className="ui-button ui-button--quiet ui-button--sm"
          onClick={() => {
            setRows(withTrailingEmpty(cleared));
            setCleared(null);
          }}
        >
          {UNDO_CLEAR}
        </button>
      </>
    ) : block !== null ? (
      <span className="amida-block">{BLOCK_TEXT[block]}</span>
    ) : (
      <span>
        {estimateText(estimate.lines, estimate.quota)}
        {estimate.noDuty > 0 && ` ${noDutyText(estimate.noDuty)}`}
      </span>
    );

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
            disabled={filled.length === 0}
            onClick={() => {
              setCleared(filled);
              setRows([EMPTY_ROW]);
            }}
          >
            {CLEAR_ALL}
          </button>
        </>
      }
      readout={readout}
      readoutId={readoutId}
      actions={
        <button type="button" className="ui-button" disabled={block !== null || !canOperate} aria-describedby={block === null ? undefined : readoutId} onClick={start}>
          {START_BUTTON}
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
            {rows.map((row, index) => {
              const empty = index === rows.length - 1 && isEmptyRow(row);
              return (
                <li key={index} className={`su-row${empty ? ' is-empty' : ''}`}>
                  <span className="su-row-no" aria-hidden="true">
                    {empty ? '＋' : index + 1}
                  </span>
                  <input
                    id={inputId(index)}
                    className="ui-input su-name"
                    aria-label={empty ? ADD_ROW_LABEL : destinationNameLabel(index + 1)}
                    aria-describedby={empty ? hintId : undefined}
                    placeholder={empty ? ADD_ROW_LABEL : undefined}
                    enterKeyHint="next"
                    value={row.name}
                    onChange={(event) => updateRow(index, { name: event.currentTarget.value })}
                    onKeyDown={onNameKeyDown(index)}
                  />
                  {!empty && (
                    <>
                      <span className="su-stepper" role="group" aria-label={countGroupLabel(row.name.trim())}>
                        <button
                          type="button"
                          className="su-step"
                          aria-label={countLessLabel(row.name.trim())}
                          disabled={row.count <= 1}
                          onClick={() => updateRow(index, { count: row.count - 1 })}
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
                          disabled={row.count >= MAX_ROW_COUNT}
                          onClick={() => updateRow(index, { count: row.count + 1 })}
                        >
                          {COUNT_MORE_TEXT}
                        </button>
                      </span>
                      <button type="button" className="su-remove" aria-label={removeNamedLabel(row.name.trim())} onClick={() => removeRow(index)}>
                        {REMOVE_TEXT}
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="su-side" aria-label={MEMBERS_HEADING}>
          {templatesOpen && <TemplatePanel rows={filled} onApply={(next) => change(next)} />}
          <details className="su-members-box" open>
            <summary>
              {MEMBERS_HEADING}
              <span className="su-count">{membersSummaryText(members.length, present.length)}</span>
            </summary>
            {present.length === 0 ? (
              <p className="ui-note">{MEMBERS_EMPTY}</p>
            ) : (
              <ul className="su-members">
                {present.map((person) => (
                  <li key={person.id}>
                    <button type="button" className="su-member" aria-pressed={!excluded.has(person.id)} onClick={() => toggleMember(person.id)}>
                      {person.id === selfId ? selfName(person.name) : person.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </details>
          <label className="su-switch">
            <input type="checkbox" role="switch" checked={hidden} onChange={(event) => setHidden(event.currentTarget.checked)} />
            <span>{HIDDEN_LABEL}</span>
          </label>
          <p className="ui-note su-estimate">{HIDDEN_HINT}</p>
        </section>
      </div>
    </AmidaFrame>
  );
}
