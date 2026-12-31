/**
 * メモのルームの画面（#956・設計 §5）。
 *
 * 上から、共通の見出し・面・入力欄。面の中は**一覧と受け皿の 2 つだけ**。受け皿は失敗の知らせ・残った 1 件・呼びかけを持ち、
 * 面の半分までで、超えたら中で送る（`index.css`）。**自分の操作の返事と接続の状態は、入力欄の一番上の状態の行に出す**
 * （受け皿の中では窓の外に出ることがある）。**知らせで入力欄の位置を動かさず、一覧も消さない。**
 *
 * 文字を大きくして入力欄が画面より高くなると、状態の行が窓の外に出ることがある。**自分の操作の結果が出る時だけ**、
 * 状態の行を窓の中へ送る（`block: 'nearest'`。見えていれば動かない。接続が切れただけでは送らない）。
 *
 * 断られた返事が届いた時に両方の欄が空なら、その 1 件を欄へ戻す（控えに残さない・フォーカスは動かさない）。
 *
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { RoomCallNotice, useRoomGate } from '@tasuki/web-kit/room';
import { checkMemo, memoErrorMessageFor } from '@tasuki/memo-core';
import { Announcer } from '../components/Announcer';
import { Composer, type Draft } from '../components/Composer';
import { MemoList } from '../components/MemoList';
import { StatusLine, type Problem } from '../components/StatusLine';
import { UnsentList } from '../components/UnsentList';
import { CLOSE_BUTTON, PAGE_HEADING } from '../copy';
import { useMemoSync } from '../hooks/use-memo-sync';
import { hubPathFor, redirectTo } from '../router';
import { shown, type Unsent } from '../unsent';

const EMPTY_DRAFT: Draft = { keyword: '', body: '' };

export function MemoRoom({ roomCode }: { roomCode: string }) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** いまの欄の字（返事が届いた時の判定に使う。同じ瞬間に 2 通届いても、2 通目は欄が埋まったと分かる） */
  const draftRef = useRef(draft);
  const [problem, setProblem] = useState<Problem | null>(null);
  const problemCount = useRef(0);
  /** 切れている間に「足す」を押した回数（状態の行が接続の文を読み直す合図） */
  const [presses, setPresses] = useState(0);
  /** 自分の操作の結果が出た回数（状態の行を窓の中へ送る合図） */
  const [results, setResults] = useState(0);
  const statusRef = useRef<HTMLDivElement>(null);
  const keywordRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);

  // 描いた後の高さで送る
  useLayoutEffect(() => {
    if (results > 0) statusRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [results]);

  const reveal = (): void => setResults((n) => n + 1);

  const put = (next: Draft): void => {
    draftRef.current = next;
    setDraft(next);
  };

  const explain = (text: string, alert: boolean): void => {
    problemCount.current += 1;
    setProblem({ n: problemCount.current, text, alert });
  };

  const sync = useMemoSync(roomCode, (item, reason) => {
    reveal();
    const { keyword, body } = draftRef.current;
    if (keyword !== '' || body !== '') return false;
    put({ keyword: item.keyword, body: item.body });
    explain(reason, false);
    return true;
  });

  const gate = useRoomGate({
    sync,
    hasView: sync.items !== null,
    roomCode,
    returnTo: 'memo',
    backLabel: ROOM_HEADER_TEXT.back,
    bannerPlacement: 'after-header',
    hubPathFor,
    redirectTo,
  });

  if (gate !== null) return gate;

  const items = sync.items ?? [];
  const writing = draft.keyword !== '' || draft.body !== '';

  const change = (next: Draft): void => {
    put(next);
    setProblem(null);
  };

  const toKeyword = (): void => keywordRef.current?.focus();

  const submit = (): boolean => {
    // 切れている間は送らない（字は欄に残る）。前の理由を下ろして、状態の行に接続の状態を出す
    if (!sync.joined) {
      setProblem(null);
      setPresses((n) => n + 1);
      reveal();
      return false;
    }
    const checked = checkMemo(items.length, draft.keyword, draft.body);
    if (checked.isErr()) {
      explain(memoErrorMessageFor(checked.error.code), true);
      reveal();
      return false;
    }
    sync.add(checked.value.keyword, checked.value.body);
    change(EMPTY_DRAFT);
    return true;
  };

  const restore = (item: Unsent): void => {
    change({ keyword: item.keyword, body: item.body });
    sync.discard(item.seq);
    toKeyword();
  };

  const failed = sync.unsent.filter((item) => item.failure !== null);

  /** 足せていない最初の 1 件を見える所へ送り、フォーカスを移す */
  const see = (): void => {
    const target = trayRef.current?.querySelector<HTMLElement>(`[data-seq="${failed[0]?.seq}"]`);
    target?.scrollIntoView?.({ block: 'start' });
    target?.focus({ preventScroll: true });
  };

  return (
    <main className="ui-page memo-page">
      <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
      <div className="memo-stage">
        <MemoList items={items} />
        {/* 中身が無ければ出さない（`:empty`）。順は、失敗の知らせ → 残った 1 件 → 呼びかけ */}
        <div className="memo-tray" ref={trayRef}>
          {sync.error && (
            <p className="ui-note ui-note--error memo-note memo-failure" role="alert">
              {sync.error}
              <button
                type="button"
                className="ui-button ui-button--quiet ui-button--sm"
                onClick={() => {
                  sync.clearError();
                  toKeyword();
                }}
              >
                {CLOSE_BUTTON}
              </button>
            </p>
          )}
          <UnsentList items={shown(sync.unsent)} blocked={writing} onRestore={restore} onDiscard={sync.discard} onNoNext={toKeyword} />
          {sync.call !== null && (
            <RoomCallNotice
              call={sync.call}
              roomCode={roomCode}
              onDismiss={() => {
                sync.dismissCall();
                toKeyword();
              }}
            />
          )}
        </div>
      </div>
      <Composer
        status={<StatusLine ref={statusRef} problem={problem} connection={sync.connectionLine} presses={presses} failed={failed.length} onSee={see} />}
        draft={draft}
        onChange={change}
        onSubmit={submit}
        canSend={sync.joined}
        keywordRef={keywordRef}
        bodyRef={bodyRef}
      />
      <Announcer items={sync.items} ownIds={sync.ownIds} />
    </main>
  );
}
