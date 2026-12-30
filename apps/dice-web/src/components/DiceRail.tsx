/**
 * 盤の脇（広い幅）・盤の下（積む幅）の手元（#769 設計 §2）。直前の札・保存したパターンの呼び出し・ログ・式の欄と「振る」をまとめる。
 * 組んでいる式（`useRollDraft`）と保存したパターン（`useSavedPatterns`）はここが持ち、枠・欄・札へ渡す。
 *
 * - **広い幅（64rem 以上）**: 上から 直前の札 → タブ「パターン」「ログ N」→ 中ほど（パターンの札か、ログ）→ 式と「振る」。
 *   中ほどだけが切り替わり、脇の箱の大きさは変わらない。DOM の順も見た目の順も同じ（Tab の順と一致する）
 * - **積む幅**: 直前の札と「ログ N」（下からのシート）→ 「式を組む」と保存したパターンの札の 1 列（横に送る）→ 下端に留めた式と「振る」
 * - 保存したパターンの札は、押すとそのパターンの式で直ちに振る（#897）
 * - 式の誤りと「転がっている」の知らせは、広い幅は式の欄の下、積む幅は札の見出しの行（押せる操作を覆わない・#897）
 * - ログの「全員 / 自分」（#899）はここが持つ（ログは開き直すたびに作り直す）。端末には覚えない
 * - ログは既定で閉じる。開いている間だけ中身（行・書き出し）を DOM に持つ
 * - 幅の判定は `useWideRail`（CSS の 64rem の段と同じ境目）
 */
import { useCallback, useEffect, useId, useState } from 'react';
import type { RollPower, RollView } from '@tasuki/dice-core';
import { CLOSE_BUTTON } from '../copy';
import {
  BUILD_BUTTON,
  NOTATION_HINT,
  PATTERN_ROW_CAPTION,
  PATTERN_TAB,
  PATTERN_TAP_HINT,
  RAIL_LABEL,
  RAIL_TABS_LABEL,
} from '../copy-input';
import { LOG_HEADING, logTabLabel } from '../copy-result';
import { shownRollsOf } from '../dice-view';
import type { LogScope } from '../dice-view';
import type { RollDraftOptions } from '../hooks/use-roll-draft';
import { useRollDraftWithSecretRelease } from '../hooks/use-secret-release';
import { useSavedPatterns } from '../hooks/use-saved-patterns';
import { useSheet } from '../hooks/use-sheet';
import { useWideRail } from '../hooks/use-wide-rail';
import { applyPattern, orderForDisplay, type Pattern } from '../input/patterns';
import { LastRoll } from './rail/LastRoll';
import { NotationForm } from './rail/NotationForm';
import { PatternCards } from './rail/PatternCards';
import { PatternPanel } from './rail/PatternPanel';
import { PatternTapHint } from './rail/PatternTapHint';
import { RollNotice } from './rail/RollNotice';
import { RailTabs, panelId, tabId } from './rail/RailTabs';
import { RollLog } from './RollLog';
import type { ExportStampStore } from './result/use-log-markdown';

export interface DiceRailProps {
  /** 接続中か（切断中は押させない） */
  readonly canOperate: boolean;
  /** 自分の振りが転がっている */
  readonly rolling: boolean;
  readonly onRoll: RollDraftOptions['onRoll'];
  /** 古い順（サーバーの並び） */
  readonly rolls: readonly RollView[];
  readonly you: string;
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
  /** 公開を押せるか（参加中で、送信中でない） */
  readonly canReveal: boolean;
  /** サーバーの失敗の文 */
  readonly error?: string | null;
  readonly onReveal: (rollId: string) => void;
  readonly onClear: (ids: readonly string[]) => void;
  /** 自分のリセットが通った回数 */
  readonly cleared: number;
  /** 書き出しの文の見出しの時刻の置き場（作り直されない親が持つ。持ち帰りの帯と書き出しで同じ文にする・#766） */
  readonly exportStamp?: ExportStampStore | undefined;
  /** 枠の中の「ダイスの見た目」の差し込み先を舞台へ渡す */
  readonly onQualitySlot: (element: HTMLElement | null) => void;
}

type RailTabId = 'patterns' | 'log';

export function DiceRail({ canOperate, rolling, onRoll, rolls, you, sinceReceivedMs, reducedMotion, canReveal, error = null, onReveal, onClear, cleared, exportStamp, onQualitySlot }: DiceRailProps) {
  const wide = useWideRail();
  const baseId = useId();
  const [tab, setTab] = useState<RailTabId>('patterns');
  const [logScope, setLogScope] = useState<LogScope>('all');
  const roll = useRollDraftWithSecretRelease({ canOperate, rolling, onRoll, rolls, you, error });
  const saved = useSavedPatterns();
  const errorId = useId();
  const panel = useSheet();
  const logSheet = useSheet();
  const resetLogSheet = logSheet.reset;

  // 幅が変わるとログのシートの `<dialog>` が外される（広い幅はタブ）。開いた状態を残すと、積む幅へ戻ったとき「ログ N」が効かない
  useEffect(() => {
    resetLogSheet();
  }, [wide, resetLogSheet]);

  const shown = shownRollsOf(rolls, sinceReceivedMs, reducedMotion);
  const logLabel = logTabLabel(shown.length);
  const logProps = { rolls, you, sinceReceivedMs, reducedMotion, canOperate: canReveal, onReveal, onClear, cleared, exportStamp, scope: logScope, onScopeChange: setLogScope };
  // 枠で保存・直した札。枠を閉じた時に一覧の中で見える所まで送り、送ったら忘れる
  const [stored, setStored] = useState<{ readonly id: string } | null>(null);
  const forgetStored = useCallback(() => setStored(null), []);
  const patternProps = {
    items: orderForDisplay(saved.items),
    blocked: !roll.canRoll,
    reducedMotion,
    onPick: (pattern: Pattern, power?: RollPower) => roll.rollWith(applyPattern(roll.draft, pattern), power, pattern.name),
    reveal: panel.open ? null : stored,
    onRevealed: forgetStored,
  };
  const [captionOpen, captionClose] = PATTERN_ROW_CAPTION.split(PATTERN_TAP_HINT);

  const buildButton = (label: string, className: string) => (
    <button ref={panel.triggerRef} type="button" className={className} aria-haspopup="dialog" onClick={panel.show}>
      {label}
    </button>
  );

  const notice = <RollNotice roll={roll} errorId={errorId} />;
  const lastRoll = <LastRoll roll={shown[0] ?? null} you={you} sinceReceivedMs={sinceReceivedMs} canReveal={canReveal} onReveal={onReveal} />;

  return (
    <section className="dice-rail" aria-label={RAIL_LABEL} data-tab={wide ? tab : undefined}>
      {wide ? (
        <>
          {lastRoll}
          <RailTabs
            label={RAIL_TABS_LABEL}
            baseId={baseId}
            selected={tab}
            onSelect={setTab}
            tabs={[
              { id: 'patterns', label: PATTERN_TAB },
              { id: 'log', label: logLabel },
            ]}
          />
          <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, tab)} className="dice-rail-panel" data-tab={tab}>
            {tab === 'patterns' ? (
              <>
                <div className="dice-rail-panel-head">
                  {saved.items.length > 0 && (
                    <p className="dice-hint ui-note dice-tap-hint">
                      <PatternTapHint reducedMotion={reducedMotion} />
                    </p>
                  )}
                  {buildButton(BUILD_BUTTON, 'ui-button ui-button--quiet ui-button--sm')}
                </div>
                {/* 式の説明は一覧の末尾に見せる（ログのタブでは見せず、一覧に行を譲る）。欄の読み上げの説明は式の欄の側の隠した文が持つので、ここは見た目だけ */}
                <PatternCards {...patternProps} hint={NOTATION_HINT} />
              </>
            ) : (
              <RollLog {...logProps} />
            )}
          </div>
        </>
      ) : (
        <>
          <div className="dice-rail-meta">
            {lastRoll}
            <button ref={logSheet.triggerRef} type="button" className="ui-button ui-button--secondary dice-log-button" aria-haspopup="dialog" onClick={logSheet.show}>
              {logLabel}
            </button>
          </div>
          <div className="dice-pick">
            {/* 見出しと知らせは同じ升に重ね、知らせがある間は見出しを隠す（`input.css`）。幅いっぱいを取り、いちばん長い知らせが 320 幅で 1 行に入る */}
            <div className="dice-pick-head">
              {saved.items.length > 0 && (
                <p className="dice-hint ui-note dice-pick-caption">
                  {captionOpen}
                  <PatternTapHint reducedMotion={reducedMotion} />
                  {captionClose}
                </p>
              )}
              {notice}
            </div>
            {/* 札より先に置く（札の列の外にあっていつも見える。Tab は札を通り過ぎずに届く） */}
            {buildButton(BUILD_BUTTON, 'ui-button ui-button--secondary')}
            <div className="dice-pick-field">
              <PatternCards {...patternProps} />
            </div>
          </div>
        </>
      )}
      <NotationForm roll={roll} errorId={errorId} notice={wide ? notice : null} hintHidden reducedMotion={reducedMotion} />
      <PatternPanel sheet={panel} roll={roll} saved={saved} onQualitySlot={onQualitySlot} onStored={(id) => setStored({ id })} />
      {!wide && (
        <dialog ref={logSheet.dialogRef} className="ui-drawer dice-log-sheet" aria-label={LOG_HEADING} onClose={logSheet.onClose}>
          {/* 見出し「ログ」は中のログの見出しの行が持つ。ここは閉じるだけ（#763） */}
          <div className="ui-drawer-head dice-log-sheet-head">
            <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={logSheet.hide}>
              {CLOSE_BUTTON}
            </button>
          </div>
          {logSheet.open && (
            <div className="ui-drawer-body">
              <RollLog {...logProps} />
            </div>
          )}
        </dialog>
      )}
    </section>
  );
}
