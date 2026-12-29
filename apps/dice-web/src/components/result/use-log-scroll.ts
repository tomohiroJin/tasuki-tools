/**
 * 振りのログの送り（スクロール）。読んでいる位置を錨で守り（`result/log-scroll.ts`）、下の続きの印を書き、
 * 広い幅の中ほどでは送る場所を 1 つにする（`result/mid-scroll.ts`）。行の見せ方は `RollLog` が持つ
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { UIEvent } from 'react';
import { anchorOf, restoreScrollTop } from '../../result/log-scroll';
import type { LogAnchor, LogRowBox } from '../../result/log-scroll';
import { midScrollNeeded, moreAboveOf, moreBelowOf } from '../../result/mid-scroll';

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
function syncMidScroll(region: HTMLElement, log: HTMLElement, panel: HTMLElement): boolean {
  const exportBox = log.querySelector<HTMLElement>('.dice-log-head');
  const rootPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const gap = Number.parseFloat(getComputedStyle(log).rowGap) || 0;
  const mid = midScrollNeeded({ panelHeight: panel.clientHeight, listFloor: LIST_FLOOR_REM * rootPx, gap, exportHeight: exportBase(exportBox) });
  if (mid) panel.dataset.logScroll = 'mid';
  else delete panel.dataset.logScroll;
  // 形が変わったので、一覧の続きの印を取り直す（送らない一覧は常に false）
  markMoreBelow(region);
  syncPanelScroll(panel, mid);
  return mid;
}

/**
 * 中ほどが送る形になった時（開いた時・幅や字の大きさを替えて送る形に変わった時）に、先頭の行が見える範囲に全体が入っていなければ、先頭の行が見える位置まで送る
 * （#769 レビュー 8 回目 3。文字 200% では見出しの行（44px のボタンの段）が中ほどの高さをほぼ埋め、開いても行が 1 行も読めなかった）。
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

/** `viewKey` が変わったら（出す行の範囲を替えた・#899）、錨を捨てて先頭から見せる */
export function useLogScroll(viewKey: string) {
  const regionRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLElement>(null);
  /** 前の描画の終わり（またはスクロール）で覚えた、見えている先頭の行 */
  const anchorRef = useRef<LogAnchor | null>(null);
  const viewKeyRef = useRef(viewKey);
  /** 広い幅の中ほどが送る形か（一覧は送らず、キーの停止点にしない） */
  const [mid, setMid] = useState(false);
  /** 前に測った時に送る形だったか（送る形に変わった時だけ、先頭の行を見せる） */
  const wasMidRef = useRef(false);

  /** 置かれた中ほど（タブのパネル）を見て、送る場所を決め直す。中ほどが無い（シート・積む幅）ときは何もしない */
  const syncMid = (): void => {
    const region = regionRef.current;
    const log = logRef.current;
    const panel = region?.closest<HTMLElement>(PANEL_SELECTOR) ?? null;
    if (region === null || log === null || panel === null) return;
    const next = syncMidScroll(region, log, panel);
    if (next && !wasMidRef.current) revealFirstRow(region, panel);
    wasMidRef.current = next;
    setMid(next);
  };

  // 描画のたびに、行が足された・高さが変わった後の位置を錨で戻し、次のための錨を取り直す。
  // Safari はスクロールの錨を持たないので自分で持つ（ブラウザの錨は CSS の `overflow-anchor: none` で切って 1 つにする）
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (region === null) return;
    if (viewKeyRef.current !== viewKey) {
      // 行の顔ぶれが替わるので、前の行を追わない（残っていても消えていても先頭）
      viewKeyRef.current = viewKey;
      anchorRef.current = null;
    }
    const rows = measureRows(region);
    const next = restoreScrollTop(anchorRef.current, rows, region.scrollTop);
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

  const onScroll = (event: UIEvent<HTMLDivElement>): void => {
    anchorRef.current = anchorOf(measureRows(event.currentTarget), event.currentTarget.scrollTop);
    markMoreBelow(event.currentTarget);
  };

  return { logRef, regionRef, mid, onScroll };
}
