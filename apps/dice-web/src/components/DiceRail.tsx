/**
 * 盤の脇（広い幅）・盤の下（積む幅）の手元（#769 設計 §2）。直前の札・保存したパターンの呼び出し・ログ・式の欄と「振る」をまとめる。
 * 組んでいる式（`useRollDraft`）と保存したパターン（`useSavedPatterns`）はここが持ち、枠・欄・札へ渡す。
 *
 * - **広い幅（64rem 以上）**: 上から 直前の札 → タブ「パターン」「ログ N」→ 中ほど（パターンの札か、ログ）→ 式と「振る」。
 *   中ほどだけが切り替わり、脇の箱の大きさは変わらない。DOM の順も見た目の順も同じ（Tab の順と一致する）
 * - **積む幅**: 直前の札と「ログ N」（下からのシート）→ 保存したパターンの選ぶ欄と「式を組む」→ 下端に留めた式と「振る」
 * - ログは既定で閉じる。開いている間だけ中身（行・書き出し）を DOM に持つ
 * - 幅の判定は `useWideRail`（CSS の 64rem の段と同じ境目）
 */
import { useEffect, useId, useState } from 'react';
import type { RollView } from '@tasuki/dice-core';
import type { RollSpec } from '@tasuki/dice-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { CLOSE_BUTTON } from '../copy';
import { BUILD_BUTTON, BUILD_BUTTON_WIDE, NOTATION_HINT, PATTERN_TAB, RAIL_LABEL, RAIL_TABS_LABEL } from '../copy-input';
import { LOG_HEADING, logTabLabel } from '../copy-result';
import { isSettled, shownRollsOf } from '../dice-view';
import { exportRowsOf } from '../result/export-rows';
import { useRollDraft } from '../hooks/use-roll-draft';
import { useSavedPatterns } from '../hooks/use-saved-patterns';
import { useSheet } from '../hooks/use-sheet';
import { useWideRail } from '../hooks/use-wide-rail';
import { applyPattern } from '../input/patterns';
import { LastRoll } from './rail/LastRoll';
import { NotationForm } from './rail/NotationForm';
import { PatternCards } from './rail/PatternCards';
import { PatternPanel } from './rail/PatternPanel';
import { PatternSelect } from './rail/PatternSelect';
import { RailTabs, panelId, tabId } from './rail/RailTabs';
import { RollLog } from './RollLog';
import { LogTakeaway } from './result/LogTakeaway';
import type { ExportStampStore } from './result/use-log-markdown';

export interface DiceRailProps {
  /** 接続中か（切断中は押させない） */
  readonly canOperate: boolean;
  /** 自分の振りが転がっている */
  readonly rolling: boolean;
  readonly onRoll: (spec: RollSpec, secret: boolean) => void;
  /** 古い順（サーバーの並び） */
  readonly rolls: readonly RollView[];
  readonly you: string;
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
  /** 公開を押せるか（参加中で、送信中でない） */
  readonly canReveal: boolean;
  readonly onReveal: (rollId: string) => void;
  readonly takeaway?: TakeawayPort | undefined;
  /** 枠の中の「ダイスの見た目」の差し込み先を舞台へ渡す */
  readonly onQualitySlot: (element: HTMLElement | null) => void;
}

type RailTabId = 'patterns' | 'log';

export function DiceRail({ canOperate, rolling, onRoll, rolls, you, sinceReceivedMs, reducedMotion, canReveal, onReveal, takeaway, onQualitySlot }: DiceRailProps) {
  const wide = useWideRail();
  const baseId = useId();
  const [tab, setTab] = useState<RailTabId>('patterns');
  const roll = useRollDraft({ canOperate, rolling, onRoll });
  const saved = useSavedPatterns();
  const panel = useSheet();
  const logSheet = useSheet();
  const resetLogSheet = logSheet.reset;
  // 書き出しの文の見出しの時刻。広い幅（タブ）と積む幅（シート）でログが作り直されても引き継ぐ（#766）
  const [exportStamp] = useState<ExportStampStore>(() => ({ current: null }));

  // 幅が変わるとログのシートの `<dialog>` が外される（広い幅はタブ）。開いた状態を残すと、積む幅へ戻ったとき「ログ N」が効かない
  useEffect(() => {
    resetLogSheet();
  }, [wide, resetLogSheet]);

  const shown = shownRollsOf(rolls, sinceReceivedMs, reducedMotion);
  const logLabel = logTabLabel(shown.length);
  const logProps = { rolls, you, sinceReceivedMs, reducedMotion, canOperate: canReveal, onReveal, exportStamp };

  const buildButton = (label: string, className: string) => (
    <button ref={panel.triggerRef} type="button" className={className} aria-haspopup="dialog" onClick={panel.show}>
      {label}
    </button>
  );

  // 持ち帰りの帯の中身は、ログと同じ見える行（`RollLog` と同じ。止まった行・動きを減らす設定では全部）
  const exportRows = exportRowsOf(rolls, (roll) => reducedMotion || isSettled(roll, sinceReceivedMs));

  return (
    <>
      {/* 持ち帰りに入れる帯は盤の下（脇の外）。DOM の順 盤 → 帯 → 手元 は見た目の順と同じ */}
      {takeaway && <LogTakeaway rows={exportRows} port={takeaway} exportStamp={exportStamp} />}
      <section className="dice-rail" aria-label={RAIL_LABEL} data-tab={wide ? tab : undefined}>
        {wide ? (
          <>
            <LastRoll roll={shown[0] ?? null} you={you} />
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
                  <div className="dice-rail-panel-head">{buildButton(BUILD_BUTTON_WIDE, 'ui-button ui-button--quiet ui-button--sm')}</div>
                  {/* 式の説明は一覧の末尾に見せる（ログのタブでは見せず、一覧に行を譲る）。欄の読み上げの説明は式の欄の側の隠した文が持つので、ここは見た目だけ */}
                  <PatternCards items={saved.items} hint={NOTATION_HINT} onPick={(pattern) => roll.apply(applyPattern(roll.draft, pattern))} />
                </>
              ) : (
                <RollLog {...logProps} />
              )}
            </div>
          </>
        ) : (
          <>
            <div className="dice-rail-meta">
              <LastRoll roll={shown[0] ?? null} you={you} />
              <button ref={logSheet.triggerRef} type="button" className="ui-button ui-button--secondary dice-log-button" aria-haspopup="dialog" onClick={logSheet.show}>
                {logLabel}
              </button>
            </div>
            <div className="dice-pick">
              <PatternSelect items={saved.items} current={JSON.stringify(roll.draft)} onPick={(pattern) => roll.apply(applyPattern(roll.draft, pattern))} />
              {buildButton(BUILD_BUTTON, 'ui-button ui-button--secondary')}
            </div>
          </>
        )}
        <NotationForm roll={roll} hintHidden />
        <PatternPanel sheet={panel} roll={roll} saved={saved} onQualitySlot={onQualitySlot} />
        {!wide && (
          <dialog ref={logSheet.dialogRef} className="ui-drawer dice-log-sheet" aria-label={LOG_HEADING} onClose={logSheet.onClose}>
            {/* 見出し「ログ」は中のログの見出しの行（書き出しのボタンの隣）が持つ。ここは閉じるだけ（#763） */}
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
    </>
  );
}
