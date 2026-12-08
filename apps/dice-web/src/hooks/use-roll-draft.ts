/**
 * 組んでいる式と、式の欄・伏せて振る・知らせの状態（#725 設計 §4.1・§4.2・§12.2。#769 で `RollForm` から取り出した）。
 *
 * - 組んでいる式は 1 つ（`Draft`）。ボタン（枠の中）・保存したパターン・記法の欄は同じ式を指し、式が変わると欄の文字を書き直す
 * - 欄を打つと `fromNotation` で読み、読めれば式を差し替える。読めない間は最後に読めた式を保つ
 *   （その間にボタンを押すと、最後に読めた式に足して欄を書き直す）。エラーの文言は送信か欄から離れたときに出す
 * - 自分の振りが転がっている間は振れない（式は組める。サーバーが `DICE_STILL_ROLLING` で拒むのを先に止める）
 * - 振った後も式は残す。振ったとき、面ごとの色の並びを覚えた色へ重ね、端末にも書く（開いたときに端末から読む）
 */
import { useState, type FormEvent } from 'react';
import { diceErrorMessageFor, validateSpec, type RollSpec } from '@tasuki/dice-core';
import { emptyDraft, fromNotation, notationOf, rememberColors, type Draft } from '../input/draft';
import { loadFaceColors, saveRolledColors } from '../storage/dice-colors';

export interface RollDraftOptions {
  /** 接続中か（切断中は押させない） */
  readonly canOperate: boolean;
  /** 自分の振りが転がっている */
  readonly rolling: boolean;
  readonly onRoll: (spec: RollSpec, secret: boolean) => void;
}

export interface RollDraft {
  readonly draft: Draft;
  readonly text: string;
  readonly secret: boolean;
  readonly error: string | null;
  readonly canRoll: boolean;
  readonly rolling: boolean;
  readonly setSecret: (secret: boolean) => void;
  /** ボタン・パターンで式を変える。欄の文字は式から書き直す */
  readonly apply: (next: Draft) => void;
  /** 式を空に戻す（覚えた色は保つ。この画面で使った色の控えは空に戻す） */
  readonly clear: () => void;
  readonly typeNotation: (value: string) => void;
  readonly leaveNotation: () => void;
  /** 振る。欄の文字を読み直し、読めなければ知らせを出す */
  readonly submit: (event?: FormEvent) => boolean;
}

export function useRollDraft({ canOperate, rolling, onRoll }: RollDraftOptions): RollDraft {
  // 開いたときに端末から面ごとの色の並びを読む（読めなければ空＝既定の順。読み込みは 1 回だけ）
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(loadFaceColors()));
  const [text, setText] = useState('');
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = (next: Draft): void => {
    setDraft(next);
    setText(notationOf(next));
    setError(null);
  };

  const typeNotation = (value: string): void => {
    setText(value);
    setError(null);
    const parsed = fromNotation(draft, value);
    if (parsed.isOk()) setDraft(parsed.value);
  };

  const leaveNotation = (): void => {
    const parsed = fromNotation(draft, text);
    if (parsed.isErr()) setError(diceErrorMessageFor(parsed.error.code));
  };

  /** 振れたら true（振れなかった理由は知らせに出す） */
  const submit = (event?: FormEvent): boolean => {
    event?.preventDefault();
    if (!canOperate || rolling) return false;
    const parsed = fromNotation(draft, text);
    if (parsed.isErr()) {
      setError(diceErrorMessageFor(parsed.error.code));
      return false;
    }
    const valid = validateSpec(draft.spec);
    if (valid.isErr()) {
      setError(diceErrorMessageFor(valid.error.code));
      return false;
    }
    setError(null);
    onRoll(valid.value, secret);
    // 端末に覚えるのは振ったときだけ（読めない保存・書けない端末では書かない。失敗は知らせず、このタブの中では覚える）
    saveRolledColors(valid.value);
    setDraft((current) => ({ ...current, faceColors: rememberColors(current.faceColors, valid.value) }));
    return true;
  };

  return {
    draft,
    text,
    secret,
    error,
    canRoll: canOperate && !rolling,
    rolling,
    setSecret,
    apply,
    clear: () => apply(emptyDraft(draft.faceColors)),
    typeNotation,
    leaveNotation,
    submit,
  };
}
