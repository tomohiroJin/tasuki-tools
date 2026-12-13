/**
 * 振りのログ（#725・#769 で組み直し）。新しい順。名前・式 → 出目の札（面の種類・色の縁つき）→ 右に合計。
 *
 * - **行は、その振りが止まってから出す**（設計 §4.3。`isSettled`）。転がっている間は行そのものを出さない
 *   （転がっていることは盤が示す）。動きを減らす設定では受け取った直後から出す。
 *   出す行が 1 つも無いときは、空のときの文言を出す
 * - 他人の伏せた未公開の振りは「伏せて振った」と式だけ（札と合計は「？」の飾り）。出目も合計も DOM に作らない。
 *   判定は `isHiddenRoll`（`total` が無い・または他人の伏せた未公開の振り。誤って値が載っていても出さない）
 * - **ログは自分の領域の中でスクロールする**（画面全体を伸ばさない）。名前がちょうど「ログ」の region は外側の区画の 1 つだけで、
 *   スクロールの領域は別の名前（`LOG_SCROLL_LABEL`）でキーボードから動かせる。読んでいる位置は、
 *   見えている先頭の行の id と位置（錨。`result/log-scroll.ts`）で守る
 * - 区画の名前は見出し「ログ」（`LogHeader`。見出しの横に書き出しのボタンを並べる 1 行・#763）。
 *   書き出し（「持ち帰りに入れる」「Markdown でコピー」「CSV で保存」。`LogExport`）は見出しの行に置く（一覧の上。#763）。
 *   出す行はログの行と同じ見える行で、未公開の伏せた出目は本人の端末でも入れない（`result/export-rows.ts`）
 * - 集計（平均・中央値・最大・最小）と色の名前つきの内訳は「内訳」（`details`）で開く。ダイスが 2 個以上の行にだけ置く
 * - 「みんなに見せる」は、**自分の・伏せた・未公開の・止まった（実際の時計）**行にだけ出す。
 *   動きを減らす設定では止まる前から行が出るので、行が出ていることを条件にしない
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cutInKindOf } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { COLOR_NAMES, dieLabel, sidesLabel } from '../copy';
import {
  CUTIN_TITLES,
  DETAILS_SUMMARY,
  HIDDEN_VALUE,
  LOG_EMPTY,
  LOG_SCROLL_LABEL,
  SECRET_MARK,
  SECRET_ROLL_TEXT,
  TOTAL_LABEL,
  modifierLabel,
  rollLabel,
} from '../copy-result';
import { isHiddenRoll, isSettled, shownRollsOf } from '../dice-view';
import { anchorOf, restoreScrollTop } from '../result/log-scroll';
import type { LogAnchor, LogRowBox } from '../result/log-scroll';
import { exportRowsOf } from '../result/export-rows';
import { midScrollNeeded, moreAboveOf, moreBelowOf } from '../result/mid-scroll';
import { LogExport, type ExportStampStore } from './result/LogExport';
import { LOG_HEADING_ID, LogHeader } from './result/LogHeader';
import { RevealControl } from './result/RevealControl';
import { RollStats } from './result/RollStats';

export { LOG_HEADING_ID };

export interface RollLogProps {
  /** 古い順（サーバーの並び）。表示は新しい順にする */
  readonly rolls: readonly RollView[];
  /** 自分の参加者 ID（他人の伏せた振りの見分けに使う） */
  readonly you: string;
  /** フレームを受け取ってからの時間（画面の時計） */
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
  /** 公開を押せるか（参加中で、送信中でない） */
  readonly canOperate: boolean;
  /** 伏せた振りを公開する（`dice.reveal` を送る） */
  readonly onReveal: (rollId: string) => void;
  /** 持ち帰りに入れる口（#741）。渡さなければ置かない */
  readonly takeaway?: TakeawayPort | undefined;
  /** 書き出しの文の見出しの時刻の置き場（作り直されない親が渡す。広い幅のタブと積む幅のシートで時刻を揃える・#766） */
  readonly exportStamp?: ExportStampStore | undefined;
}

function Entry({
  roll,
  isHidden,
  canReveal,
  canOperate,
  onReveal,
}: {
  roll: RollView;
  isHidden: boolean;
  canReveal: boolean;
  canOperate: boolean;
  onReveal: (rollId: string) => void;
}) {
  // 集計と印は、出目が見えている行にだけ計算して出す（他人の伏せた未公開の行には、値が誤って届いていても出さない）
  const cutIn = isHidden ? null : cutInKindOf(roll.dice);
  return (
    <li className="dice-entry" data-roll={roll.id} aria-label={rollLabel(roll.by.name, roll.expr)}>
      <p className="dice-entry-head">
        <strong>{roll.by.name}</strong> <span className="dice-entry-expr">{roll.expr}</span>
        {roll.secret && !roll.revealed && !isHidden && <span className="dice-entry-mark"> {SECRET_MARK}</span>}
        {isHidden && <span className="dice-entry-secret"> {SECRET_ROLL_TEXT}</span>}
        {cutIn !== null && <span className="dice-entry-mark"> {CUTIN_TITLES[cutIn]}</span>}
      </p>
      {isHidden ? (
        <>
          <div className="dice-entry-row" aria-hidden="true">
            <ul className="dice-entry-dice">
              {roll.dice.map((die, index) => (
                <li key={index} className="dice-entry-die dice-entry-die--hidden" data-color="hidden">
                  <span className="dice-entry-tile">{HIDDEN_VALUE}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="dice-entry-unknown" aria-hidden="true">
            {HIDDEN_VALUE}
          </p>
        </>
      ) : (
        <>
          <div className="dice-entry-row">
            <ul className="dice-entry-dice">
              {roll.dice.map((die, index) => (
                <li key={index} className="dice-entry-die" data-color={die.color}>
                  {/* 面の種類は札の枠の外（左）に置き、同じ種類が続くときは先頭にだけ出す（枠に重ねない。読み上げの名前は札が持つので、ここは見た目だけ） */}
                  {(index === 0 || roll.dice[index - 1]?.sides !== die.sides) && (
                    <small className="dice-entry-kind" aria-hidden="true">
                      {sidesLabel(die.sides)}
                    </small>
                  )}
                  <span className="dice-entry-tile" role="img" aria-label={`${dieLabel(die.sides, COLOR_NAMES[die.color])} ${die.value}`}>
                    <span className="dice-entry-value">{die.value}</span>
                  </span>
                </li>
              ))}
            </ul>
            {/* 修正値は出目の札の後ろ（合計の上に浮かせない） */}
            {roll.modifier !== 0 && <span className="dice-entry-mod">{modifierLabel(roll.modifier)}</span>}
          </div>
          <p className="dice-entry-total">
            <span className="dice-entry-total-label">{TOTAL_LABEL}</span> <span className="dice-entry-total-value">{roll.total}</span>
          </p>
          {roll.dice.length > 1 && (
            <details className="dice-entry-more">
              <summary>{DETAILS_SUMMARY}</summary>
              <p className="dice-entry-breakdown">
                {roll.dice.map((die) => `${dieLabel(die.sides, COLOR_NAMES[die.color])} ${die.value}`).join('・')}
              </p>
              <RollStats dice={roll.dice} />
            </details>
          )}
          {canReveal && <RevealControl canOperate={canOperate} onReveal={() => onReveal(roll.id)} />}
        </>
      )}
    </li>
  );
}

/** 領域の中の各行の位置（領域の中身の上端から。スクロール量に依らない `offsetTop`・`offsetHeight`） */
function measureRows(region: HTMLElement): LogRowBox[] {
  return [...region.querySelectorAll<HTMLElement>('[data-roll]')].map((el) => ({
    id: el.dataset.roll ?? '',
    top: el.offsetTop,
    height: el.offsetHeight,
  }));
}

/**
 * 続きが下にあるか（領域の下端に隠れた行があるか）を `data-more-below` に書く。CSS が下端を薄く消し、行が半分で切れたまま見えない形にする
 * （#769 レビュー 2 回目 4）。DOM を直接書くのは、スクロールのたびに描き直さないため
 */
function markMoreBelow(region: HTMLElement): void {
  region.dataset.moreBelow = moreBelowOf(region) ? 'true' : 'false';
}

/** 広い幅の中ほどでの一覧の下限（rem。`result.css` の `.dice-rail-panel .dice-log-scroll` の `min-block-size` と同じ） */
const LIST_FLOOR_REM = 7.5;

/** 広い幅の中ほど（タブのパネル）。ログがここに置かれているとき、送る場所の判断をこの箱に書く */
const PANEL_SELECTOR = '.dice-rail-panel';

/**
 * 書き出しの高さのうち、知らせ（「保存しました」・コピーの失敗と手で選ぶ欄）を**含まない**高さ（ボタンの最下端＋下の余白）。
 * 知らせが出る・消えることで送る形を変えない（#769 レビュー 6 回目 1。押すと知らせのぶん高くなって送る形が切り替わり、読んでいた位置と押したボタンを失っていた）。
 * 知らせが出て書き出しが高くなったぶんは、送る形でない（一覧が自分で送る）ときは中ほどが送り（中ほどは `overflow-y: auto`）、知らせへ送って見せる
 */
function exportBase(head: HTMLElement | null): number {
  if (head === null) return 0;
  const top = head.getBoundingClientRect().top;
  const bottoms = [...head.querySelectorAll<HTMLElement>('.dice-log-export > .ui-button')].map((b) => b.getBoundingClientRect().bottom);
  if (bottoms.length === 0) return head.offsetHeight;
  // 知らせの置き場は 1 行の高さを常に持つ（空でも）ので、その 1 行ぶんまでを数える（知らせが 1 行で出入りしても変わらない）
  const status = head.querySelector<HTMLElement>('.dice-log-export-status');
  const reserved = status === null ? 0 : status.getBoundingClientRect().top - top + (Number.parseFloat(getComputedStyle(status).minBlockSize) || 0);
  return Math.max(...bottoms) - top > reserved ? Math.max(...bottoms) - top : reserved;
}

/**
 * 広い幅のログのタブで、送る場所を 1 つにする（#769 レビュー 5 回目 1・3・4）。中ほどが「一覧の下限＋間＋書き出し」を入れられる高さなら、
 * 一覧が自分で送る（何も書かない）。入れられない高さ（文字 200% の低い画面）では、中ほどに `data-log-scroll="mid"` を書き、
 * 一覧は送らず・下限も持たず（CSS）、中ほどが全体を送る。送る中ほどは、溢れているときだけキーボードで入れる（`tabindex="0"`）。
 * 続きの印（`data-more-below`）は中ほどに付ける。判断は中ほどの高さと書き出しのボタンの高さで決まり、知らせの出入りでは変わらない（`exportBase`）ので、行き来しない。
 * DOM を直接書くのは、`markMoreBelow` と同じ理由（スクロールのたびに描き直さない）。React が持たない属性だけを書く
 */
function syncMidScroll(region: HTMLElement, log: HTMLElement, panel: HTMLElement, bandHeight: number): boolean {
  const exportBox = log.querySelector<HTMLElement>('.dice-log-head');
  const rootPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const gap = Number.parseFloat(getComputedStyle(log).rowGap) || 0;
  const mid = midScrollNeeded({
    panelHeight: panel.clientHeight,
    listFloor: LIST_FLOOR_REM * rootPx,
    gap,
    exportHeight: exportBase(exportBox),
    bandHeight,
  });
  if (mid) panel.dataset.logScroll = 'mid';
  else delete panel.dataset.logScroll;
  // 形が変わったので、一覧の続きの印を取り直す（送らない一覧は常に false）
  markMoreBelow(region);
  syncPanelScroll(panel, mid);
  return mid;
}

/**
 * 中ほどが送る形になった時（開いた時・幅や字の大きさを替えて送る形に変わった時）に、先頭の行が見える範囲に全体が入っていなければ、先頭の行が見える位置まで送る
 * （#769 レビュー 8 回目 3。文字 200% では見出しの行（44px のボタンの段）が中ほどの高さをほぼ埋め、開いても行が 1 行も読めなかった。持ち帰りの帯を先頭に置く形（#766）でも、帯が先頭の行を押し下げて同じことが起きる）。
 * 見出しの行は中ほどの先頭に残り、上へ送れば見える。人が送った後（`scrollTop` が 0 でない）は動かさない。DOM を直接書く理由は `markMoreBelow` と同じ
 */
function revealFirstRow(region: HTMLElement, panel: HTMLElement): void {
  if (panel.scrollTop !== 0) return;
  const row = region.querySelector<HTMLElement>('[data-roll]');
  if (row === null) return;
  const view = panel.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  if (box.bottom <= view.bottom + 0.5) return;
  // 先頭の行の上端が、見える範囲の上端から少し下（輪の帯のぶん）に来る位置まで
  const target = box.top - view.top - Number.parseFloat(getComputedStyle(panel).paddingBlockStart || '0') - REVEAL_MARGIN_PX;
  panel.scrollTop = Math.max(0, Math.min(target, panel.scrollHeight - panel.clientHeight));
  // 送ったので、上の続きの印を書く（スクロールの通知を待たない）
  syncPanelScroll(panel, true);
}

/** 持ち帰りの帯の高さの、置き場による差の見込み（px。末尾 226 − 先頭 199 = 27 を実測して、少し多めに取る） */
const BAND_SLACK_PX = 32;

/** 先頭の行を見せるとき、上端に残す余白（px） */
const REVEAL_MARGIN_PX = 4;

/** 中ほどが送る形のときの、キーボードの停止点と続きの印（中ほどの溢れと位置で決まる） */
function syncPanelScroll(panel: HTMLElement, mid: boolean): void {
  const overflowing = mid && panel.scrollHeight - panel.clientHeight > 1;
  if (overflowing) panel.tabIndex = 0;
  else panel.removeAttribute('tabindex');
  if (overflowing && moreBelowOf(panel)) panel.dataset.moreBelow = 'true';
  else if (mid) panel.dataset.moreBelow = 'false';
  else delete panel.dataset.moreBelow;
  // 上に続き（見出しの行・先頭の行が上に隠れている）があるか。開いた時に中ほどを先頭の行まで送った時に、上にも続きがあることを示す
  if (overflowing && moreAboveOf(panel)) panel.dataset.moreAbove = 'true';
  else if (mid) panel.dataset.moreAbove = 'false';
  else delete panel.dataset.moreAbove;
}

export function RollLog({ rolls, you, sinceReceivedMs, reducedMotion, canOperate, onReveal, takeaway, exportStamp }: RollLogProps) {
  const shown = shownRollsOf(rolls, sinceReceivedMs, reducedMotion);
  // 出力の行は、ログの行と同じ見える行（未公開の伏せた出目は本人の端末でも入れない。`exportRowsOf`）
  const exportRows = exportRowsOf(rolls, (roll) => reducedMotion || isSettled(roll, sinceReceivedMs));
  const regionRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLElement>(null);
  /** 持ち帰りの帯の置き場（描かれたら state に入れて、書き出しが帯をここへ描く）。一覧が自分で送る形では一覧の末尾、中ほどが送る形では一覧の先頭（下の注） */
  const [endSlot, setEndSlot] = useState<HTMLElement | null>(null);
  const [topSlot, setTopSlot] = useState<HTMLElement | null>(null);
  /** 前の描画の終わり（またはスクロール）で覚えた、見えている先頭の行 */
  const anchorRef = useRef<LogAnchor | null>(null);
  /** 広い幅の中ほどが送る形か（一覧は送らず、キーの停止点にしない） */
  const [mid, setMid] = useState(false);
  /** 前に測った時に送る形だったか（送る形に変わった時だけ、先頭の行を見せる） */
  const wasMidRef = useRef(false);
  /** 持ち帰りの帯の高さ（最後に測れたもの。帯が無い・まだ描かれていない間は 0） */
  const bandHeightRef = useRef(0);
  /** 持ち帰りの帯があるか（口は描き始めた時に決まっていて、途中で変わらない） */
  const hasTakeawayRef = useRef(takeaway !== undefined);
  /** 送る形になって、先頭の行まで送る必要がある（帯が描かれるのを待つ間も覚える） */
  const needRevealRef = useRef(false);

  /** 置かれた中ほど（タブのパネル）を見て、送る場所を決め直す。中ほどが無い（シート・積む幅）ときは何もしない */
  const syncMid = (): void => {
    const region = regionRef.current;
    const log = logRef.current;
    const panel = region?.closest<HTMLElement>(PANEL_SELECTOR) ?? null;
    if (region === null || log === null || panel === null) return;
    // 持ち帰りの帯（一覧の先頭か末尾のどちらかにある）の高さ。帯は送る形が変わると置き場を替えて描き直され（その間は DOM に無い）、
    // 置き場で高さが違う（末尾 226px・先頭 199px を実測。送る棒の有無で幅が違う）。送る形の間は帯が先頭にあるので、**先頭で測った高さに差の見込み（BAND_SLACK_PX）を足して**
    // 末尾の高さの見積もりにする。測り直さないと、帯が低くなった（文字を戻した）後も古い高さで送る形に居座り、一覧がキーの停止点を失う。
    // 見込みを足さないと、境目の高さで送る形が行き来して止まらない（先頭の高さでは入るので戻り、末尾の高さでは入らないので送る形へ戻る）
    const band = log.querySelector<HTMLElement>('.dice-log-takeaway');
    if (band !== null && band.childElementCount > 0) bandHeightRef.current = band.offsetHeight + (wasMidRef.current ? BAND_SLACK_PX : 0);
    const next = syncMidScroll(region, log, panel, bandHeightRef.current);
    // 送る形になった時に、先頭の行まで送る。帯が先頭に描かれてから送る（帯が行を押し下げた後の位置で測る）
    if (next && !wasMidRef.current) needRevealRef.current = true;
    if (!next) needRevealRef.current = false;
    const bandReady = !hasTakeawayRef.current || (log.querySelector('.dice-log-takeaway--top')?.childElementCount ?? 0) > 0;
    if (next && needRevealRef.current && bandReady) {
      needRevealRef.current = false;
      revealFirstRow(region, panel);
    }
    wasMidRef.current = next;
    setMid(next);
  };

  // 描画のたびに、行が足された・高さが変わった後の位置を錨で戻し、次のための錨を取り直す。
  // Safari はスクロールの錨を持たないので自分で持つ（ブラウザの錨は CSS の `overflow-anchor: none` で切って 1 つにする）
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (region === null) return;
    const rows = measureRows(region);
    const next = restoreScrollTop(anchorRef.current, rows);
    if (Math.abs(region.scrollTop - next) >= 1) region.scrollTop = next;
    anchorRef.current = anchorOf(rows, region.scrollTop);
    markMoreBelow(region);
    syncMid();
  });

  // 領域の大きさが変わったとき（幅・高さ・字の大きさ）も、続きの有無を取り直す
  useEffect(() => {
    const region = regionRef.current;
    if (region === null || typeof ResizeObserver === 'undefined') return;
    const log = logRef.current;
    const panel = region.closest<HTMLElement>(PANEL_SELECTOR);
    const observer = new ResizeObserver(() => {
      markMoreBelow(region);
      syncMid();
    });
    observer.observe(region);
    // 中ほどの高さ・書き出しの高さ（知らせ・手で選ぶ欄で変わる）が変わったときも、送る場所を決め直す
    if (log !== null) observer.observe(log);
    const exportBox = log?.querySelector<HTMLElement>('.dice-log-head') ?? null;
    if (exportBox !== null) observer.observe(exportBox);
    if (panel !== null) observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  // 中ほどが送る形のときの続きの印は、中ほどのスクロールで取り直す。ログが外れたら（別のタブへ切り替えたら）中ほどに書いた印を消す
  useEffect(() => {
    const panel = regionRef.current?.closest<HTMLElement>(PANEL_SELECTOR) ?? null;
    if (panel === null) return;
    const onScroll = (): void => {
      if (panel.dataset.logScroll === 'mid') syncPanelScroll(panel, true);
    };
    panel.addEventListener('scroll', onScroll);
    return () => {
      panel.removeEventListener('scroll', onScroll);
      delete panel.dataset.logScroll;
      delete panel.dataset.moreBelow;
      delete panel.dataset.moreAbove;
      panel.removeAttribute('tabindex');
    };
  }, []);

  return (
    <section ref={logRef} className="dice-log" aria-labelledby={LOG_HEADING_ID}>
      {/* 見出し「ログ」と書き出しのボタンを 1 行に（#763・利用者の決め）。知らせと手で選ぶ欄は、この行の下へ全幅で落ちる */}
      <LogHeader>
        <LogExport rows={exportRows} takeaway={takeaway} takeawaySlot={mid ? topSlot : endSlot} exportStamp={exportStamp} />
      </LogHeader>
      <div
        ref={regionRef}
        className="dice-log-scroll"
        role="region"
        aria-label={LOG_SCROLL_LABEL}
        tabIndex={mid ? undefined : 0}
        onScroll={(event) => {
          anchorRef.current = anchorOf(measureRows(event.currentTarget), event.currentTarget.scrollTop);
          markMoreBelow(event.currentTarget);
        }}
      >
        {/* 持ち帰りの帯（#766）の置き場。帯は約 190px を取る。一覧が自分で送る形では、一覧の末尾（一覧の行数を削らない）。
            中ほどが送る形（低い画面・文字 200%）では、一覧の先頭（見出しの行の下）。末尾に置くと、末尾まで送っても最後の行が丸ごと見えない（中ほどが「行＋帯」より低い）。
            先頭の行を見せる送り（`revealFirstRow`）が先頭の帯を上へ送るので、開いた時は行が見え、帯は上へ送れば出る。DOM の順は、見出しの行のボタンの次の Tab が領域に着く既存の約束を保つ */}
        {takeaway && mid && <div ref={setTopSlot} className="dice-log-takeaway dice-log-takeaway--top" />}
        {shown.length === 0 ? (
          <p className="dice-hint ui-note">{LOG_EMPTY}</p>
        ) : (
          <ul className="dice-entries">
            {shown.map((roll) => (
              <Entry
                key={roll.id}
                roll={roll}
                isHidden={isHiddenRoll(roll, you)}
                canReveal={roll.by.id === you && roll.secret && !roll.revealed && isSettled(roll, sinceReceivedMs)}
                canOperate={canOperate}
                onReveal={onReveal}
              />
            ))}
          </ul>
        )}
        {takeaway && !mid && <div ref={setEndSlot} className="dice-log-takeaway" />}
      </div>
    </section>
  );
}
