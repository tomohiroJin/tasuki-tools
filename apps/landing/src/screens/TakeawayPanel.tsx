import { useEffect, useId, useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { downloadTextFile } from '../platform/download.js';
import {
  composeTakeaway,
  pendingCount,
  sectionLabel,
  takeawayFileName,
  takenMarks,
  type TakeawaySectionView,
} from '../hub/takeaway-markdown.js';
import { toolNameOf } from '../tools.js';

/** 区画の文言。書体の常用の層に収める（`tests/takeaway-copy-fits-font-base.test.ts`）。 */
export const TAKEAWAY_PANEL_TEXT = {
  heading: '持ち帰り',
  lead: '道具の画面で「持ち帰りに入れる」を押すと、ここに並びます。',
  empty: 'まだ入っていません。道具の画面で「持ち帰りに入れる」を押すと、ここに並びます。',
  titleLabel: '題（なくてもよい）',
  areaLabel: '持ち帰る Markdown',
  copy: 'まとめてコピー',
  save: '.md で保存',
  remove: '外す',
  copyFailed: 'コピーできませんでした。下の欄から選んでコピーしてください',
  removeFailed: '接続し直しています。もう一度押してください。',
  pending: (n: number): string => `まだ持ち帰っていないもの: ${n} 件`,
} as const;

/**
 * 「外す」ボタンの読み上げ名（節ごと）。見えている字「外す」を含む（WCAG の「ラベルを名前に含める」）。
 * 画面には出ないので、書体の層の検査の外（`TAKEAWAY_PANEL_TEXT` に入れない）。
 */
export const removeButtonLabel = (toolName: string, label: string): string => `${toolName}の${label}を${TAKEAWAY_PANEL_TEXT.remove}`;

/** 題の最大の字数。 */
const MAX_TITLE = 60;

export interface TakeawayPanelProps {
  /** 持ち帰りの箱。null は「まだ受け取っていない」（区画を描かない）。 */
  readonly sections: readonly TakeawaySectionView[] | null;
  readonly connection: 'online' | 'reconnecting';
  /** 節を外す。その場で送れたら true（溜めない・#741）。 */
  onRemove(tool: string, slot: string): boolean;
  /**
   * 「外す」へのサーバーのエラー（連打の「少し待って」など・#741 の 4 回目）。区画の中で、見える文と目に見えない読み上げの領域で知らせる
   * （役割 `status`・`alert` は名乗らない）。`seq` が変わるたびに読み上げを付け直す。
   */
  readonly serverError?: { readonly message: string; readonly seq: number } | null;
}

/** この端末の時間帯（UTC からの進み・分。日本時間は 540）。 */
const tzOffsetMin = (): number => -new Date().getTimezoneOffset();

/**
 * 玄関の区画「持ち帰り」（#741・TK-19〜TK-25）。道具の画面が入れた節を並べ、まとめてコピー・`.md` 保存・節ごとに外す。
 *
 * - **Markdown として描かない。** 節の見出しは React の文字、全文は読むだけの `<textarea>`（悪意のあるリンク・HTML は文字のまま）
 * - 題は**この端末のメモリだけ**（送らない・残さない）。空なら「会のまとめ」
 * - 「まだ持ち帰っていないもの」は、コピー・保存で持ち帰った節の印（道具・枠・入れた時刻）を覚えて数える。入れ直された節は戻る
 */
export function TakeawayPanel({ sections, connection, onRemove, serverError = null }: TakeawayPanelProps) {
  const [title, setTitle] = useState('');
  const [taken, setTaken] = useState<ReadonlySet<string>>(() => new Set());
  const [removeError, setRemoveError] = useState(false);
  /** 「まとめてコピー」を押した回数。失敗が続いても、読み上げの中身を付け直して 2 回目も読ませる。 */
  const [copyPresses, setCopyPresses] = useState(0);
  const headingId = useId();
  const titleId = useId();
  const areaId = useId();

  const box = sections ?? [];
  const dateText = formatDateTime(Date.now(), tzOffsetMin()).slice(0, 10);
  const full = composeTakeaway(box, { dateText, title }, toolNameOf);
  const copy = useCopyText(full, { keepFailure: true });

  // コピーに成功したら、そのとき見えていた節を「持ち帰った」とする
  useEffect(() => {
    if (copy.state === 'done') setTaken((prev) => new Set([...prev, ...takenMarks(box)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 成功した瞬間の箱だけを覚える
  }, [copy.state]);

  if (sections === null) return null;

  const empty = sections.length === 0;
  const save = (): void => {
    downloadTextFile(takeawayFileName(formatDateTime(Date.now(), tzOffsetMin())), full, 'text/markdown;charset=utf-8');
    setTaken((prev) => new Set([...prev, ...takenMarks(sections)]));
  };
  const remove = (tool: string, slot: string): void => {
    setRemoveError(!onRemove(tool, slot));
  };

  return (
    <section className="hub-panel ui-panel hub-takeaway" aria-labelledby={headingId} data-connection={connection}>
      <h2 className="hub-heading" id={headingId}>{TAKEAWAY_PANEL_TEXT.heading}</h2>
      {empty ? (
        <p className="ui-note">{TAKEAWAY_PANEL_TEXT.empty}</p>
      ) : (
        <>
          <p className="ui-note">{TAKEAWAY_PANEL_TEXT.lead}</p>
          <ul className="hub-takeaway-list">
            {sections.map((s) => (
              <li key={`${s.tool}/${s.slot}`} className="hub-takeaway-item">
                <span className="hub-takeaway-tool">{toolNameOf(s.tool) ?? s.tool}</span>
                <span className="hub-takeaway-label">{sectionLabel(s, toolNameOf)}</span>
                <span className="hub-takeaway-time ui-note">{formatDateTime(s.putAt, tzOffsetMin()).slice(11)}</span>
                {/* 見えている字は「外す」のまま。読み上げ名は節ごとに分ける（一覧の外へ出ても、どの節のものか分かる） */}
                <button
                  type="button"
                  className="ui-button ui-button--quiet"
                  aria-label={removeButtonLabel(toolNameOf(s.tool) ?? s.tool, sectionLabel(s, toolNameOf))}
                  onClick={() => remove(s.tool, s.slot)}
                >
                  {TAKEAWAY_PANEL_TEXT.remove}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {removeError && (
        <p className="hub-error ui-note ui-note--error" role="alert">
          {TAKEAWAY_PANEL_TEXT.removeFailed}
        </p>
      )}
      <label className="hub-field" htmlFor={titleId}>
        <span className="hub-label">{TAKEAWAY_PANEL_TEXT.titleLabel}</span>
      </label>
      <input
        id={titleId}
        className="ui-input"
        type="text"
        value={title}
        maxLength={MAX_TITLE}
        autoComplete="off"
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="ui-actions">
        <button
          type="button"
          className="ui-button ui-button--secondary"
          disabled={empty}
          onClick={() => {
            setCopyPresses((n) => n + 1);
            void copy.copy();
          }}
        >
          {TAKEAWAY_PANEL_TEXT.copy}
        </button>
        <button type="button" className="ui-button ui-button--secondary" disabled={empty} onClick={save}>
          {TAKEAWAY_PANEL_TEXT.save}
        </button>
      </div>
      <p className="ui-note" aria-live="polite" aria-atomic="true">
        {TAKEAWAY_PANEL_TEXT.pending(pendingCount(sections, taken))}
      </p>
      {/* コピーの失敗は、読み上げの領域（常に在る・目には見えない。役割 status・alert は名乗らない）へ流し、
          見える文は読み上げから隠す（二重に読まれない）。押すたびに中身を付け直す */}
      <p className="ui-visually-hidden" aria-live="polite" aria-atomic="true">
        {copy.state === 'failed' ? <span key={copyPresses}>{TAKEAWAY_PANEL_TEXT.copyFailed}</span> : null}
      </p>
      {copy.state === 'failed' && (
        <p className="ui-note ui-note--error" aria-hidden="true">
          {TAKEAWAY_PANEL_TEXT.copyFailed}
        </p>
      )}
      {/* 「外す」へのサーバーのエラー（連打の「少し待って」など）も、コピーの失敗と同じ作り（常に在る読み上げの領域へ流し、見える文は読み上げから隠す） */}
      <p className="ui-visually-hidden" aria-live="polite" aria-atomic="true">
        {serverError === null ? null : <span key={serverError.seq}>{serverError.message}</span>}
      </p>
      {serverError !== null && (
        <p className="ui-note ui-note--error" aria-hidden="true">
          {serverError.message}
        </p>
      )}
      <label className="hub-field" htmlFor={areaId}>
        <span className="hub-label">{TAKEAWAY_PANEL_TEXT.areaLabel}</span>
      </label>
      <textarea id={areaId} className="ui-input hub-takeaway-area" readOnly value={full} rows={10} />
    </section>
  );
}
