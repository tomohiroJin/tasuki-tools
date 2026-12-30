import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import { choicePathFor } from '@tasuki/web-kit/room';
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
import { toolMarkOf, toolNameOf } from '../tools.js';
import { ToolMark } from '../ToolMark.js';

/** ページの文言。書体の常用の層に収める（`tests/takeaway-copy-fits-font-base.test.ts`）。 */
export const TAKEAWAY_PANEL_TEXT = {
  heading: '持ち帰り',
  back: '選択画面へ戻る',
  roomLabel: 'ルーム',
  lead: 'このルームの結果をまとめてコピー・保存します。道具の画面で「持ち帰りに入れる」を押した結果が、入れた順に並びます。ルームのみんなで共有しています。',
  leadStrong: 'このルームが消えると、持ち帰りも消えます。',
  listHeading: '入っているもの',
  count: (n: number): string => `${n} 件`,
  loading: '読み込んでいます…',
  empty: 'まだ入っていません。道具の画面で「持ち帰りに入れる」を押すと、ここに並びます。',
  puttedAt: '入れた',
  titleLabel: '題（なくてもよい）',
  areaLabel: '持ち帰る Markdown',
  copy: 'まとめてコピー',
  copied: 'コピーしました。',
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

export interface TakeawayPageProps {
  /** ルームのコード（見出しの下に出す・選択画面へ戻るリンクの行き先）。 */
  readonly code: string;
  /** 持ち帰りの箱。null は「まだ受け取っていない」（読み込み中の知らせだけを出す）。 */
  readonly sections: readonly TakeawaySectionView[] | null;
  readonly connection: 'online' | 'reconnecting';
  /** 節を外す。その場で送れたら true（溜めない・#741）。 */
  onRemove(tool: string, slot: string): boolean;
  /**
   * 「外す」へのサーバーのエラー（連打の「少し待って」など・#741 の 4 回目）。見える文と目に見えない読み上げの領域で知らせる
   * （役割 `status`・`alert` は名乗らない）。`seq` が変わるたびに読み上げを付け直す。
   */
  readonly serverError?: { readonly message: string; readonly seq: number } | null;
  /** 選択画面へ戻る（履歴へ積んで画面を替える。接続は切らない）。 */
  onBack?(): void;
  /**
   * 持ち帰った節の印（道具・枠・入れた時刻）。玄関と持ち帰りのページを行き来しても数えが消えないよう、`App` が持って渡す。
   * 渡さなければ、このページの中だけで覚える。
   */
  readonly taken?: ReadonlySet<string>;
  onTake?(marks: Iterable<string>): void;
  /**
   * 題。選択画面へ戻るとこのページは外れるので、題も `App` が持って渡す（#766 の 12 回目。前は玄関の区画が残り続けて題も残っていた）。
   * 渡さなければ、このページの中だけで覚える。
   */
  readonly title?: string;
  onTitleChange?(title: string): void;
}

/** この端末の時間帯（UTC からの進み・分。日本時間は 540）。 */
const tzOffsetMin = (): number => -new Date().getTimezoneOffset();

/**
 * 持ち帰りのページ（#741・TK-19〜TK-25。#766 で玄関の区画から別のページになった）。道具の画面が入れた節を並べ、まとめてコピー・`.md` 保存・節ごとに外す。
 *
 * - **Markdown として描かない。** 節の見出しは React の文字、全文は読むだけの `<textarea>`（悪意のあるリンク・HTML は文字のまま）
 * - 題は**この端末のメモリだけ**（送らない・残さない）。空なら「会のまとめ」
 * - 「まだ持ち帰っていないもの」は、コピー・保存で持ち帰った節の印（道具・枠・入れた時刻）を覚えて数える。入れ直された節は戻る
 * - 64rem 以上は 2 列（左: 節の一覧・題・ボタン、右: 全文）。64rem 未満は 1 列（一覧 → 題 → ボタン → 全文）。入った直後は見出しへフォーカスを移す
 */
export function TakeawayPage({ code, sections, connection, onRemove, serverError = null, onBack, taken: takenProp, onTake, title: titleProp, onTitleChange }: TakeawayPageProps) {
  const [localTitle, setLocalTitle] = useState('');
  const title = titleProp ?? localTitle;
  const setTitle = (next: string): void => {
    if (onTitleChange !== undefined) onTitleChange(next);
    else setLocalTitle(next);
  };
  const [localTaken, setLocalTaken] = useState<ReadonlySet<string>>(() => new Set());
  const [removeError, setRemoveError] = useState(false);
  /**
   * 「まとめてコピー」を押した回と、結果が出た回。食い違う間は結果を出さない（前の「コピーしました」を、いまの回の結果に見せない）。
   * 押すと一度空になるので、同じ結果が続いても中身が入り直して読み上げられる。
   */
  const [copyPress, setCopyPress] = useState(0);
  const [copySettled, setCopySettled] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listId = useId();
  const areaHeadingId = useId();
  const titleId = useId();
  const taken = takenProp ?? localTaken;

  const box = sections ?? [];
  const dateText = formatDateTime(Date.now(), tzOffsetMin()).slice(0, 10);
  const full = composeTakeaway(box, { dateText, title }, toolNameOf);
  const copy = useCopyText(full, { keepFailure: true });
  const copyResult = copyPress === copySettled ? copy.state : 'idle';
  const copyMessage =
    copyResult === 'done' ? TAKEAWAY_PANEL_TEXT.copied : copyResult === 'failed' ? TAKEAWAY_PANEL_TEXT.copyFailed : null;
  const pressCopy = (): void => {
    const press = copyPress + 1;
    setCopyPress(press);
    // 古い回は結果を書かずに先に終わるので、回の番号は戻さない
    void copy.copy().then(() => setCopySettled((settled) => Math.max(settled, press)));
  };

  const markTaken = (marks: Iterable<string>): void => {
    if (onTake !== undefined) onTake(marks);
    else setLocalTaken((prev) => new Set([...prev, ...marks]));
  };

  // 別の画面から来たとき、読み上げと Tab の起点を見出しへ移す
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // コピーに成功したら、そのとき見えていた節を「持ち帰った」とする。回ごとに見る（`copy.state` は、続けて成功すると 'done' のまま変わらない）
  useEffect(() => {
    if (copyResult === 'done') markTaken(takenMarks(box));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 成功した瞬間の箱だけを覚える
  }, [copyResult]);

  const goBack = (e: MouseEvent<HTMLAnchorElement>): void => {
    // 修飾キー・中ボタンは、ふつうのリンクとして新しいタブへ任せる
    if (onBack === undefined || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onBack();
  };

  const empty = sections !== null && sections.length === 0;
  const save = (): void => {
    downloadTextFile(takeawayFileName(formatDateTime(Date.now(), tzOffsetMin())), full, 'text/markdown;charset=utf-8');
    markTaken(takenMarks(box));
  };
  const remove = (tool: string, slot: string): void => {
    setRemoveError(!onRemove(tool, slot));
  };

  return (
    <main className="ui-page tk-page" data-connection={connection}>
      <header className="ui-page-header tk-header">
        <h1 className="tk-title" tabIndex={-1} ref={headingRef}>{TAKEAWAY_PANEL_TEXT.heading}</h1>
        <a className="ui-page-header-back ui-button ui-button--quiet" href={choicePathFor(code)} onClick={goBack}>
          {TAKEAWAY_PANEL_TEXT.back}
        </a>
      </header>
      <p className="tk-room">
        <span className="hub-label">{TAKEAWAY_PANEL_TEXT.roomLabel}</span> <span className="hub-room-code">{code}</span>
      </p>
      <p className="tk-lead">
        {TAKEAWAY_PANEL_TEXT.lead}
        <strong>{TAKEAWAY_PANEL_TEXT.leadStrong}</strong>
      </p>
      {sections === null ? (
        <p className="hub-notice ui-note" role="status">{TAKEAWAY_PANEL_TEXT.loading}</p>
      ) : (
        <div className="tk-grid">
          <section className="tk-list ui-panel" aria-labelledby={listId}>
            <h2 className="hub-heading" id={listId}>
              {TAKEAWAY_PANEL_TEXT.listHeading} <span className="ui-note">{TAKEAWAY_PANEL_TEXT.count(sections.length)}</span>
            </h2>
            {empty ? (
              <p className="ui-note">{TAKEAWAY_PANEL_TEXT.empty}</p>
            ) : (
              <ol className="tk-slips">
                {sections.map((s) => {
                  const toolName = toolNameOf(s.tool) ?? s.tool;
                  const mark = toolMarkOf(s.tool);
                  return (
                    <li key={`${s.tool}/${s.slot}`} className="tk-slip">
                      <span className="tk-slip-mark">{mark !== undefined && <ToolMark kind={mark} />}</span>
                      <span className="tk-slip-text">
                        <span className="tk-slip-tool">{toolName}</span>
                        <span className="tk-slip-label">{sectionLabel(s, toolNameOf)}</span>
                        <span className="tk-slip-time">
                          <time>{formatDateTime(s.putAt, tzOffsetMin()).slice(11)}</time> に{TAKEAWAY_PANEL_TEXT.puttedAt}
                        </span>
                      </span>
                      {/* 見えている字は「外す」のまま。読み上げ名は節ごとに分ける（一覧の外へ出ても、どの節のものか分かる） */}
                      <button
                        type="button"
                        className="ui-button ui-button--quiet"
                        aria-label={removeButtonLabel(toolName, sectionLabel(s, toolNameOf))}
                        onClick={() => remove(s.tool, s.slot)}
                      >
                        {TAKEAWAY_PANEL_TEXT.remove}
                      </button>
                    </li>
                  );
                })}
              </ol>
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
            <div className="ui-actions tk-actions">
              <div className="ui-actions-start">
                <button type="button" className="ui-button ui-button--secondary" disabled={empty} onClick={save}>
                  {TAKEAWAY_PANEL_TEXT.save}
                </button>
              </div>
              {/* 主のボタン（金）。この画面でいちばん押してほしいのは「まとめてコピー」で、保存は副 */}
              <button type="button" className="ui-button" disabled={empty} onClick={pressCopy}>
                {TAKEAWAY_PANEL_TEXT.copy}
              </button>
            </div>
            {/* コピーの成功は、ボタンのすぐ下の字で見せる。行は常に在って場所を空けておく。読み上げは下の領域が受け持つ */}
            <p className="ui-note tk-copied" aria-hidden="true">
              {copyResult === 'done' ? TAKEAWAY_PANEL_TEXT.copied : null}
            </p>
            <p className="ui-note tk-pending" aria-live="polite" aria-atomic="true">
              {TAKEAWAY_PANEL_TEXT.pending(pendingCount(sections, taken))}
            </p>
            {/* コピーの結果（成功・失敗）は、読み上げの領域（常に在る・目には見えない。役割 status・alert は名乗らない）へ流し、
                見える字は読み上げから隠す（二重に読まれない） */}
            <p className="ui-visually-hidden" aria-live="polite" aria-atomic="true">
              {copyMessage === null ? null : <span>{copyMessage}</span>}
            </p>
            {copyResult === 'failed' && (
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
          </section>
          <section className="tk-preview" aria-labelledby={areaHeadingId}>
            <h2 className="hub-heading" id={areaHeadingId}>{TAKEAWAY_PANEL_TEXT.areaLabel}</h2>
            <textarea className="ui-input tk-area" readOnly value={full} aria-labelledby={areaHeadingId} rows={10} />
          </section>
        </div>
      )}
    </main>
  );
}
