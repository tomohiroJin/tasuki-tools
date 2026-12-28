/**
 * 用意の画面の「始める」の保留（#784）。押した時点で、送っていない書き換えか返事待ちの書き換えがあれば、返事が届くまで始めるのを待つ。
 */
import { useEffect, useRef, useState } from 'react';
import type { DraftView, StartBlock } from '@tasuki/amida-core';
import { START_LAPSED_TEXT, START_OTHER_CHANGED_TEXT } from '../copy';
import type { AmidaPerson } from '../server-message';
import { safeLocalStorage, saveLastRows } from '../storage/templates';
import type { SharedDraft } from './use-shared-draft';

export interface DeferredStartInput {
  readonly shared: SharedDraft;
  /** 共有の用意（サーバーから届いた最後のもの） */
  readonly draft: DraftView;
  /** 始められない理由（無ければ `null`） */
  readonly block: StartBlock | null;
  /** 割り振る人のうち、いる人（外していない） */
  readonly members: readonly AmidaPerson[];
  readonly selfId: string | null;
  readonly canOperate: boolean;
  /** 足す欄の字を、1 行として数えているか */
  readonly pendingCounted: boolean;
  /** 共有の用意から始める（画面に出ていた版と、割り振る人の ID を運ぶ） */
  onStart(rev: number, members: readonly string[]): void;
}

export interface DeferredStart {
  /** 保留中 */
  readonly starting: boolean;
  /** 保留をやめた知らせ（無ければ `null`） */
  readonly notice: string | null;
  start(): void;
}

/**
 * 「始める」。送っていない書き換え（足す欄の確定を含む）があるうちに押されたら、押下を捨てず保留する
 * （押すと先に欄を離れて書き換えが送られ、その間は押せなくなって、押下が消えていた）。自分の返事が全部届いたら、その時点の版で始める。
 * 保留の間にほかの人の書き換えが届いたら、返事の保険が切れたら、保留をやめて知らせる（見ていない中身では始めない）
 */
export function useDeferredStart({ shared, draft, block, members, selfId, canOperate, pendingCounted, onStart }: DeferredStartInput): DeferredStart {
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const [startNotice, setStartNotice] = useState<string | null>(null);
  const lapsesAtPress = useRef(0);
  const revSeen = useRef(0);
  const editsAtPress = useRef(0);
  /** 押した時に見ていた、割り振る人の ID（保留の間に顔ぶれが変わったら、見ていない顔ぶれでは始めない） */
  const membersAtPress = useRef<readonly string[]>([]);
  const fireStart = (): void => {
    startingRef.current = false;
    setStarting(false);
    saveLastRows(safeLocalStorage(), shared.model.rows);
    onStart(
      draft.rev,
      members.map((person) => person.id),
    );
  };
  const start = (): void => {
    if (block !== null || !canOperate || startingRef.current) return;
    setStartNotice(null);
    if (!shared.dirty && !pendingCounted) {
      fireStart();
      return;
    }
    startingRef.current = true;
    setStarting(true);
    lapsesAtPress.current = shared.lapses;
    editsAtPress.current = shared.edits;
    revSeen.current = draft.rev;
    membersAtPress.current = members.map((person) => person.id);
    // 足す欄の字を行にして送る（押すと欄を離れる操作と同じ）。送った返事が届くまで保留する
    if (pendingCounted) shared.submit();
  };
  // 用意のどの書き換えでも、始めるの知らせは消す
  useEffect(() => setStartNotice(null), [shared.edits]);
  useEffect(() => {
    if (!starting) return;
    const giveUp = (text: string): void => {
      startingRef.current = false;
      setStarting(false);
      setStartNotice(text);
    };
    // 保留中に利用者が用意を書き換えたら、保留をやめる（押した時点の用意でなくなる。知らせは要らない。自分で変えたため）
    if (shared.edits !== editsAtPress.current) {
      startingRef.current = false;
      setStarting(false);
      return;
    }
    if (shared.lapses !== lapsesAtPress.current) {
      giveUp(START_LAPSED_TEXT);
      return;
    }
    if (draft.rev !== revSeen.current) {
      if (draft.editedBy !== null && draft.editedBy.id !== selfId) {
        giveUp(START_OTHER_CHANGED_TEXT);
        return;
      }
      revSeen.current = draft.rev;
    }
    // 保留の間に、割り振る人が増えた・減った（版は進まない）なら、押した時に見ていた顔ぶれでは始まらない
    const nowIds = members.map((person) => person.id);
    if (nowIds.length !== membersAtPress.current.length || nowIds.some((id) => !membersAtPress.current.includes(id))) {
      giveUp(START_OTHER_CHANGED_TEXT);
      return;
    }
    if (shared.dirty || !canOperate) return;
    // 始められない理由（`block`）は、行き先（自分の書き換えで保留をやめる・ほかの人の書き換えで知らせて止まる）と
    // 割り振る人（上で顔ぶれを比べて止まる）が変わらない限り、押した時のまま変わらない。ここへ来る時点で、押した時に確かめた「始められる」のまま
    fireStart();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fireStart は毎回作り直す。押した時点の値でなく、いまの値で始める
  }, [starting, shared.dirty, shared.lapses, shared.edits, block, draft.rev, draft.editedBy, selfId, canOperate, members.map((person) => person.id).join(',')]);

  return { starting, notice: startNotice, start };
}
