/**
 * 用意の画面（#735・設計 §4.2・§4.7）。行き先の行（名前 × 回数）・割り振る人・「行き先を伏せる」・始める・テンプレート。
 *
 * - 行き先の行は足す・消す・並べ替える（上へ・下へ）。展開した列の数と 1 人あたりの数をその場で出す
 * - 割り振る人は、あみだを開いている参加者（フレームの `present`）。**既定は全員**（外した人だけを覚えるので、後から来た人も入る）
 * - 「行き先を伏せる」の既定は入
 * - 直前に始めた行き先を、次に開いたときの既定にする（始めたときに端末へ覚える）
 * - 始められない理由は、ボタンの下に字で出す（押せないボタンだけにしない）
 */
import { useId, useState } from 'react';
import {
  ADD_DESTINATION,
  BLOCK_TEXT,
  COUNT_UNIT,
  DESTINATIONS_HEADING,
  DESTINATIONS_LEAD,
  HIDDEN_HINT,
  HIDDEN_LABEL,
  MEMBERS_EMPTY,
  MEMBERS_HEADING,
  MOVE_DOWN_TEXT,
  MOVE_UP_TEXT,
  REMOVE_TEXT,
  SETUP_HEADING,
  START_BUTTON,
  destinationCountLabel,
  destinationNameLabel,
  estimateText,
  moveDownLabel,
  moveUpLabel,
  noDutyText,
  removeDestinationLabel,
  selfName,
} from '../copy';
import type { StartRequest } from '../hooks/use-amida-sync';
import type { AmidaPerson } from '../server-message';
import {
  EMPTY_ROW,
  MAX_ROW_COUNT,
  clampCount,
  expandDestinations,
  lineEstimate,
  moveRow,
  startBlockOf,
  type DestinationRow,
} from '../setup/destinations';
import { loadLastRows, safeLocalStorage, saveLastRows } from '../storage/templates';
import { TemplatePanel } from './TemplatePanel';

export interface SetupPanelProps {
  readonly present: readonly AmidaPerson[];
  readonly selfId: string | null;
  readonly canOperate: boolean;
  onStart(request: StartRequest): void;
}

function initialRows(): DestinationRow[] {
  return loadLastRows(safeLocalStorage()) ?? [EMPTY_ROW];
}

/**
 * 回数の欄。打っている間は打った字のまま持ち（空にしてから打ち直せる）、数として読めたときだけ行へ渡す。
 * 離れたら行の値（1〜上限に収めた数）に戻す。打つたびに収めると、空にした瞬間に 1 へ戻り、「5」と打つと「15」になる
 * （#735 の /code-review の指摘）
 */
function CountField({ label, count, onCount }: { label: string; count: number; onCount(count: number): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="ui-input amida-row-count-field"
      type="number"
      inputMode="numeric"
      min={1}
      max={MAX_ROW_COUNT}
      aria-label={label}
      value={draft ?? count}
      onChange={(event) => {
        const raw = event.currentTarget.value;
        setDraft(raw);
        if (raw.trim() !== '' && Number.isFinite(Number(raw))) onCount(clampCount(Number(raw)));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function SetupPanel({ present, selfId, canOperate, onStart }: SetupPanelProps) {
  const [rows, setRows] = useState<DestinationRow[]>(initialRows);
  /** 外した人の id（既定は全員なので、外した人だけを持つ） */
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [hidden, setHidden] = useState(true);
  const blockId = useId();

  const members = present.filter((person) => !excluded.has(person.id));
  const names = expandDestinations(rows);
  const estimate = lineEstimate(names.length, members.length);
  const block = startBlockOf(rows, members.length);

  const updateRow = (index: number, change: Partial<DestinationRow>): void =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const toggleMember = (id: string, checked: boolean): void =>
    setExcluded((current) => {
      const next = new Set(current);
      if (checked) next.delete(id);
      else next.add(id);
      return next;
    });

  const start = (): void => {
    if (block !== null || !canOperate) return;
    saveLastRows(safeLocalStorage(), rows);
    onStart({ destinations: names, memberIds: members.map((m) => m.id), hidden });
  };

  return (
    <section className="ui-panel ui-stack amida-setup" aria-labelledby={`${blockId}-heading`}>
      <h2 id={`${blockId}-heading`}>{SETUP_HEADING}</h2>

      <fieldset className="ui-stack amida-fieldset">
        <legend>{DESTINATIONS_HEADING}</legend>
        <p className="ui-note">{DESTINATIONS_LEAD}</p>
        <ol className="ui-stack ui-stack--tight amida-rows">
          {rows.map((row, index) => {
            const n = index + 1;
            return (
              <li key={index} className="amida-row">
                <input
                  className="ui-input amida-row-name"
                  aria-label={destinationNameLabel(n)}
                  value={row.name}
                  onChange={(event) => updateRow(index, { name: event.currentTarget.value })}
                />
                <span className="amida-row-count">
                  <CountField label={destinationCountLabel(n)} count={row.count} onCount={(count) => updateRow(index, { count })} />
                  <span aria-hidden="true">{COUNT_UNIT}</span>
                </span>
                <span className="amida-row-actions">
                  <button
                    type="button"
                    className="ui-button ui-button--quiet ui-button--sm"
                    aria-label={moveUpLabel(n)}
                    disabled={index === 0}
                    onClick={() => setRows((current) => moveRow(current, index, -1))}
                  >
                    {MOVE_UP_TEXT}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button--quiet ui-button--sm"
                    aria-label={moveDownLabel(n)}
                    disabled={index === rows.length - 1}
                    onClick={() => setRows((current) => moveRow(current, index, 1))}
                  >
                    {MOVE_DOWN_TEXT}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button--quiet ui-button--sm"
                    aria-label={removeDestinationLabel(n)}
                    disabled={rows.length === 1}
                    onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                  >
                    {REMOVE_TEXT}
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
        <div className="ui-actions">
          <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={() => setRows((current) => [...current, EMPTY_ROW])}>
            {ADD_DESTINATION}
          </button>
        </div>
      </fieldset>

      <TemplatePanel rows={rows} onApply={setRows} />

      <fieldset className="ui-stack amida-fieldset">
        <legend>{MEMBERS_HEADING}</legend>
        {present.length === 0 ? (
          <p className="ui-note">{MEMBERS_EMPTY}</p>
        ) : (
          <ul className="amida-members">
            {present.map((person) => (
              <li key={person.id}>
                <label className="amida-check">
                  <input
                    type="checkbox"
                    checked={!excluded.has(person.id)}
                    onChange={(event) => toggleMember(person.id, event.currentTarget.checked)}
                  />
                  <span>{person.id === selfId ? selfName(person.name) : person.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <div className="ui-stack ui-stack--tight">
        <label className="amida-check">
          <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.currentTarget.checked)} />
          <span>{HIDDEN_LABEL}</span>
        </label>
        <p className="ui-note">{HIDDEN_HINT}</p>
      </div>

      <p className="ui-note amida-estimate" aria-live="polite">
        {estimateText(estimate.lines, estimate.quota)}
        {estimate.noDuty > 0 && ` ${noDutyText(estimate.noDuty)}`}
      </p>

      <div className="ui-actions">
        <button
          type="button"
          className="ui-button"
          disabled={block !== null || !canOperate}
          aria-describedby={block === null ? undefined : `${blockId}-block`}
          onClick={start}
        >
          {START_BUTTON}
        </button>
      </div>
      {block !== null && (
        <p id={`${blockId}-block`} className="ui-note ui-note--error">
          {BLOCK_TEXT[block]}
        </p>
      )}
    </section>
  );
}
