/**
 * テンプレート（#735・設計 §4.7）。いまの行き先の並びに名前を付けて端末に覚え、一覧から選んで入れる・上書き・消す。
 *
 * - 保存は `storage/templates.ts`（localStorage・版つき）。件数の上限は `MAX_TEMPLATES`
 * - 結果は 1 か所の知らせ（`role="status"`）に字で出す
 */
import { useId, useState } from 'react';
import {
  TEMPLATE_APPLY,
  TEMPLATE_DELETE,
  TEMPLATE_EMPTY,
  TEMPLATE_HEADING,
  TEMPLATE_LEAD,
  TEMPLATE_LIST_LABEL,
  TEMPLATE_NAME_LABEL,
  TEMPLATE_OVERWRITE,
  TEMPLATE_SAVE,
  TEMPLATE_STATUS,
  LAST_DESTINATIONS_NAME,
  templateApplyLabel,
  templateDeleteLabel,
  templateOverwriteLabel,
} from '../copy';
import type { DestinationRow } from '../setup/destinations';
import type { AmidaTemplate } from '../setup/template-rules';
import {
  deleteTemplate,
  loadTemplates,
  overwriteTemplate,
  safeLocalStorage,
  saveTemplate,
  type TemplatesResult,
} from '../storage/templates';

type Status = keyof typeof TEMPLATE_STATUS;

export interface TemplatePanelProps {
  /** いま共有されている行（保存・上書きの中身） */
  readonly rows: readonly DestinationRow[];
  /** 端末に覚えた前回の行き先。誰も用意を変えていないときだけ渡され、一覧の先頭に出す（#784） */
  readonly lastRows?: readonly DestinationRow[] | null | undefined;
  onApply(rows: DestinationRow[]): void;
}

export function TemplatePanel({ rows, lastRows, onApply }: TemplatePanelProps) {
  const [templates, setTemplates] = useState<AmidaTemplate[]>(() => loadTemplates(safeLocalStorage()));
  const [name, setName] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const nameId = useId();

  const settle = (result: TemplatesResult, success: Status): boolean => {
    if (!result.ok) {
      setStatus(result.reason);
      return false;
    }
    setTemplates(result.items);
    setStatus(success);
    return true;
  };

  return (
    <section className="ui-stack amida-templates" aria-labelledby={`${nameId}-heading`}>
      <h3 id={`${nameId}-heading`}>{TEMPLATE_HEADING}</h3>
      <p className="ui-note">{TEMPLATE_LEAD}</p>
      <div className="amida-template-save">
        <label htmlFor={nameId}>{TEMPLATE_NAME_LABEL}</label>
        <input id={nameId} className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)} />
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          onClick={() => {
            if (settle(saveTemplate(safeLocalStorage(), { name, rows }), 'saved')) setName('');
          }}
        >
          {TEMPLATE_SAVE}
        </button>
      </div>
      {templates.length === 0 && !lastRows ? (
        <p className="ui-note">{TEMPLATE_EMPTY}</p>
      ) : (
        <ul className="ui-stack ui-stack--tight amida-template-list" aria-label={TEMPLATE_LIST_LABEL}>
          {lastRows && (
            <li className="amida-template">
              <span className="amida-template-name">{LAST_DESTINATIONS_NAME}</span>
              <span className="amida-row-actions">
                <button
                  type="button"
                  className="ui-button ui-button--secondary ui-button--sm"
                  aria-label={templateApplyLabel(LAST_DESTINATIONS_NAME)}
                  onClick={() => {
                    onApply(lastRows.map((row) => ({ name: row.name, count: row.count })));
                    setStatus('applied');
                  }}
                >
                  {TEMPLATE_APPLY}
                </button>
              </span>
            </li>
          )}
          {templates.map((template) => (
            <li key={template.id} className="amida-template">
              <span className="amida-template-name">{template.name}</span>
              <span className="amida-row-actions">
                <button
                  type="button"
                  className="ui-button ui-button--secondary ui-button--sm"
                  aria-label={templateApplyLabel(template.name)}
                  onClick={() => {
                    onApply(template.rows.map((row) => ({ name: row.name, count: row.count })));
                    setStatus('applied');
                  }}
                >
                  {TEMPLATE_APPLY}
                </button>
                <button
                  type="button"
                  className="ui-button ui-button--quiet ui-button--sm"
                  aria-label={templateOverwriteLabel(template.name)}
                  onClick={() => settle(overwriteTemplate(safeLocalStorage(), template.id, rows), 'overwritten')}
                >
                  {TEMPLATE_OVERWRITE}
                </button>
                <button
                  type="button"
                  className="ui-button ui-button--quiet ui-button--sm"
                  aria-label={templateDeleteLabel(template.name)}
                  onClick={() => settle(deleteTemplate(safeLocalStorage(), template.id), 'deleted')}
                >
                  {TEMPLATE_DELETE}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="ui-note amida-notice">
        {status === null ? '' : TEMPLATE_STATUS[status]}
      </p>
    </section>
  );
}
