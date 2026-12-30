import { useDeferredValue, useId, useState, type KeyboardEvent } from 'react';
import type { TopicList, TopicState } from '@tasuki/topic-core';
import {
  CLEAR_BUTTON,
  CLOSE,
  DRAFT_FOOT_NOTE,
  DRAFT_STAMP,
  EMPTY_TEXT,
  PREVIEW_EMPTY,
  READER_TABS_LABEL,
  COPY_TO_DRAFT_BUTTON,
  READER_HEADING,
  READ_MORE,
  TAB_CURRENT,
  TAB_DRAFT,
} from '../copy';
import { Markdown, useReaderDrawer } from '@tasuki/web-kit/reader';
import { TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import { topicMarkdown } from '../topic-markdown';
import { isDraftBlank, readerTabForDraft, type ReaderTab } from '../topic-view';

export interface Draft {
  readonly title: string;
  readonly body: string;
}

interface Props {
  readonly state: TopicState | null;
  readonly enabled: boolean;
  readonly draft: Draft;
  /** 場のお題を書く欄へ写す。押した時点のお題を渡す（書く欄は届いたお題では動かない） */
  onCopyToDraft(topic: { title: string; body: string }): void;
  onClear(): void;
  /** 持ち帰りに入れる口（#741）。渡さなければ置かない。お題が無いときは「場のお題」のタブごと描かれないので押せない */
  readonly takeaway?: TakeawayPort | undefined;
}

const TABS: readonly { readonly id: ReaderTab; readonly label: string }[] = [
  { id: 'current', label: TAB_CURRENT },
  { id: 'draft', label: TAB_DRAFT },
];

/**
 * 場のお題の「持ち帰りに入れる」の帯。札の中（広い幅）と札の下（狭い幅）の 2 か所で同じものを置く。
 * 入れ先（枠 `topic`）・Markdown・添え書きはここだけが持つ（2 か所で食い違わない・#766 の 7 回目）。
 */
function TopicTakeawayBand({ port, topic, list, place }: { port: TakeawayPort; topic: { title: string; body: string }; list: TopicList; place: 'in' | 'below' }) {
  return (
    <div className={`topic-reader-takeaway topic-reader-takeaway--${place}`}>
      <TakeawayPutButton port={port} slot="topic" markdown={topicMarkdown({ topic, list })} />
    </div>
  );
}

/**
 * いまのお題。**読む面（部品 `.ui-reader`・#316）にする。** 象牙の札に見出し（h2）とタブを固定し、
 * 本文は札の中でスクロールする。タブは「場のお題」と「下書き」の 2 つ。
 * 64rem 未満では本文を 3 行で切り、「続きを読む」から下からのシート（`.ui-drawer` の `<dialog>`）に
 * いまのお題の全文を出す（poker の `CurrentTopic` と同じ作り。部品は共有、React は各アプリ）。
 *
 * **生成中は全員の画面で `aria-busy` を立てる**（spec §5.4・E10）。
 * 生成の知らせ（「作っています…」「定型にしました」・`role="status"`）は**ここに置かない**（`TopicRoom` が操作の面の末尾、作るの欄の下に置く・#665）。
 * ARIA 1.2 では `aria-busy` の要素の内容変化は支援技術が busy の間は無視してよい（MAY）ため、
 * section の外に置く（レビュー指摘）。加えて、読む面の札の最大の高さ（`reader.css`）は脇の区画に札しか載らない前提で
 * 画面の高さから引いてあり、札の上に知らせを載せると区画がその背丈ぶん画面を超える（#316 最終レビュー I3）。
 * `aria-busy` 自体は section に残す（既存テストが region の aria-busy を見ている）。
 *
 * 本文（`.ui-reader-body`）は 64rem 以上だけ描く。64rem 未満は同じ本文を `inert` の写し（`.ui-reader-preview`）で
 * 3 行に切って見せ、切った中身のリンクを Tab の行き先から外す（部品 `reader.css`）。
 * 狭い幅（64rem 未満）の「下書き」のタブも写しで 3 行に切り、「続きを読む」は持たない
 * （全文は書く欄の中のプレビューで見る。シートはいまのお題だけ）。
 *
 * **自動切り替えの規則**: 下書きが「空 → 空でない」に変わった瞬間だけ「下書き」へ、
 * 「空でない → 空」（送った・消した）に変わった瞬間だけ「場のお題」へ戻す。それ以外
 * （毎打鍵）は利用者の選択を保つ。空の判定はプレビューと同じく前後の空白を無視する。
 * **例外**: 「下書きにコピー」は常に「下書き」のタブへ切り替える（欄が空でないときも。書きかけが置き換わったことを見せる）。
 * 状態の遷移は描画中に「前の値」と比べて起こす（effect だと 1 描画ぶん古いタブが見える）。
 *
 * タブは WAI-ARIA Tabs（矢印で移動・選んだタブだけ `tabIndex=0`）。timer-web の `Tabs` と同じ作法だが
 * 部品は共有しない（見た目が札の上のタブで違う）。
 * **受け入れた限界**: シートを開いたまま 64rem 以上へ広げたとき、またはお題が下ろされて
 * アンマウントされたときは、フォーカスが body に落ちる（poker と同じ・直さない）。
 */
export function CurrentTopic({ state, enabled, draft, onCopyToDraft, onClear, takeaway }: Props) {
  const topic = state?.topic ?? null;
  // 持ち帰りには一覧（#448）も入る。帯は、場のお題があるときは札の側にだけ置く（一覧の側と 2 つ並べない）
  const list = state?.list ?? { items: [], nextId: 1 };
  const baseId = useId();
  // 開閉と、閉じたときに「続きを読む」へフォーカスを戻す処理は共有のフック（`@tasuki/web-kit/reader`）
  const drawer = useReaderDrawer();
  const [active, setActive] = useState<ReaderTab>('current');
  // 持ち帰りの帯（添え書きつきで約 160px）は、広い幅では札の中（タブの行）、狭い幅では札の下の別の行に置く。
  // 狭い幅の札は中身の高さで収まる約束（3 行＋続きを読む・400px 未満）なので、帯を札の中に入れて高くしない（#766 の 6 回目）。
  // 切り替えは CSS（64rem）で行い、ブラウザーでは両方を描いて片方を隠す（幅を変えても帯が作り直されない。隠した側は読み上げにも出ない）。
  // メディアクエリの無い環境（単体の試験）では札の中の 1 つだけ描く
  const belowCard = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const showBand = takeaway !== undefined && topic !== null && active === 'current';

  const filled = !isDraftBlank(draft.title, draft.body);
  const [wasFilled, setWasFilled] = useState(filled);
  if (wasFilled !== filled) {
    setWasFilled(filled);
    setActive(readerTabForDraft(filled));
  }
  // 打つたびの Markdown の解析で入力が止まらないよう、描く値は遅らせる（プレビューと同じ）
  const draftTitle = useDeferredValue(draft.title);
  const draftBody = useDeferredValue(draft.body);

  const tabId = (id: ReaderTab) => `${baseId}-tab-${id}`;
  const panelId = (id: ReaderTab) => `${baseId}-panel-${id}`;
  const onTabKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length];
    if (next === undefined) return;
    setActive(next.id);
    // 選択に実フォーカスも付いてくる（自動で選ぶ方式）。要素は常に描画済みなので id で引ける
    document.getElementById(tabId(next.id))?.focus();
  };

  const hasBody = topic !== null && topic.body !== '';
  const titleId = `${baseId}-title`;
  const draftTitleId = `${baseId}-draft-title`;
  const draftBlank = isDraftBlank(draftTitle, draftBody);

  return (
    <>
    <section
      className="topic-current ui-reader"
      aria-labelledby={`${baseId}-heading`}
      aria-busy={state?.generating ?? false}
    >
      {/* 見出しは region の名前と読み上げのために残し、目には出さない（すぐ下のタブが何を見ているかを示すので）。
          名前は「お題」で、どちらのタブを見ていても当たる（「いまのお題」だと下書きの間に食い違う） */}
      <h2 id={`${baseId}-heading`} className="ui-visually-hidden topic-reader-heading">{READER_HEADING}</h2>
      {/* タブの行。右に「持ち帰りに入れる」（#741）を置く。札の下端の行（下書きにコピー・場から下げる）には足さない
          （その行の左右の並びと札の高さを変えない）。タブの役割（tablist）の子はタブだけに保つ */}
      <div className="topic-reader-bar">
      <div className="topic-reader-tabs" role="tablist" aria-label={READER_TABS_LABEL}>
        {TABS.map((t, i) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={tabId(t.id)}
              className="topic-tab"
              aria-selected={selected}
              aria-controls={panelId(t.id)}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {showBand && takeaway && topic && (
        <TopicTakeawayBand port={takeaway} topic={topic} list={list} place="in" />
      )}
      </div>
      {/* 選ばれていないパネルは描かない（同じタイトルが 2 つの見出しにならない）。属性だけ残して hidden にする */}
      {TABS.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={panelId(t.id)}
          aria-labelledby={tabId(t.id)}
          className="topic-reader-panel"
          hidden={t.id !== active}
          // フォーカスの止まり先（本文の領域）が無いパネルには、パネル自身を止まり先にする（WAI-ARIA Tabs の作法）。
          // 下書きのパネルは常に止まり先にする: 64rem 未満の本文は inert の写しで、本文の領域は描かれず止まり先が無い
          // （64rem 以上では本文の領域とパネルの 2 つに止まる。許容する）
          tabIndex={t.id === 'current' ? (hasBody ? undefined : 0) : 0}
        >
          {t.id === 'current' && active === 'current' && (
            <>
              {topic === null ? (
                <p className="topic-empty ui-note topic-reader-pad">{EMPTY_TEXT}</p>
              ) : (
                <>
                  <h3 id={titleId} className="topic-title topic-reader-pad">{topic.title}</h3>
                  {hasBody && (
                    <>
                      {/* 64rem 未満の 3 行の写し。inert で Tab の行き先と読み上げから外す（全文は「続きを読む」のシート） */}
                      <div className="ui-reader-preview" inert>
                        <Markdown source={topic.body} headingBase={4} className="topic-body" />
                      </div>
                      <div className="ui-reader-body" role="region" aria-labelledby={titleId} tabIndex={0}>
                        <Markdown source={topic.body} headingBase={4} className="topic-body" />
                      </div>
                      <button
                        ref={drawer.triggerRef}
                        type="button"
                        className="ui-button ui-button--secondary ui-button--sm ui-reader-more"
                        onClick={drawer.open}
                      >
                        {READ_MORE}
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
          {t.id === 'draft' && active === 'draft' && (
            <>
              <p className="topic-draft-stamp topic-reader-pad">{DRAFT_STAMP}</p>
              {draftBlank ? (
                <p className="topic-empty ui-note topic-reader-pad">{PREVIEW_EMPTY}</p>
              ) : (
                <>
                  {draftTitle.trim() !== '' && (
                    <h3 id={draftTitleId} className="topic-title topic-reader-pad">{draftTitle}</h3>
                  )}
                  {/* 64rem 未満の 3 行の写し（シートは無い。全文は書く欄にある） */}
                  <div className="ui-reader-preview" inert>
                    <Markdown source={draftBody} headingBase={4} className="topic-body" />
                  </div>
                  <div
                    className="ui-reader-body"
                    role="region"
                    {...(draftTitle.trim() !== '' ? { 'aria-labelledby': draftTitleId } : { 'aria-label': TAB_DRAFT })}
                    tabIndex={0}
                  >
                    <Markdown source={draftBody} headingBase={4} className="topic-body" />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      ))}
      {/* 札の下端。場のお題のタブには「下書きにコピー」（左）と「場から下げる」（右）、下書きのタブには添え書きだけを置く。
          「場から下げる」が下書きの本文の真下にあると「下書きを捨てる」と読み違え、全員のお題が消える。
          「下書きにコピー」は書く側でなく札の側にある（書く側の操作は「場に出す」だけ）。 */}
      {active === 'current' && topic !== null && (
        <div className="topic-reader-foot ui-actions">
          <div className="ui-actions-start">
          <button type="button" className="ui-button ui-button--secondary" onClick={() => {
              onCopyToDraft({ title: topic.title, body: topic.body });
              // コピーは常に下書きのタブへ（書きかけが置き換わったことを見せる。欄が空でないときは自動切り替えが働かない）
              setActive('draft');
            }}>
            {COPY_TO_DRAFT_BUTTON}
          </button>
          </div>
          <button type="button" className="ui-button ui-button--danger" onClick={onClear} disabled={!enabled}>
            {CLEAR_BUTTON}
          </button>
        </div>
      )}
      {active === 'draft' && (
        <div className="topic-reader-foot">
          <p className="topic-foot-note">{DRAFT_FOOT_NOTE}</p>
        </div>
      )}
      {topic !== null && hasBody && (
        <dialog
          ref={drawer.dialogRef}
          className="ui-drawer"
          aria-labelledby={`${baseId}-drawer-title`}
          onClose={drawer.onClose}
        >
          <div className="ui-drawer-head">
            <h3 id={`${baseId}-drawer-title`}>{topic.title}</h3>
            <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={drawer.close}>
              {CLOSE}
            </button>
          </div>
          <div className="ui-drawer-body">
            <Markdown source={topic.body} headingBase={4} className="topic-body" />
          </div>
        </dialog>
      )}
    </section>
    {showBand && belowCard && takeaway && topic && (
      <TopicTakeawayBand port={takeaway} topic={topic} list={list} place="below" />
    )}
    </>
  );
}
