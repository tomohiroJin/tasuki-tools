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
import { diceErrorMessageFor, validateSpec, type RollPower, type RollSpec } from '@tasuki/dice-core';
import { emptyDraft, fromNotation, notationOf, rememberColors, type Draft } from '../input/draft';
import { loadFaceColors, saveRolledColors } from '../storage/dice-colors';

export interface RollDraftOptions {
  /** 接続中か（切断中は押させない） */
  readonly canOperate: boolean;
  /** 自分の振りが転がっている */
  readonly rolling: boolean;
  /** `power` は長押しで選んだ強さ（短く押したときは渡さない）。`name` は名前のあるパターンで振ったときだけ渡す */
  readonly onRoll: (spec: RollSpec, secret: boolean, power?: RollPower, name?: string) => void;
}

export interface RollDraft {
  readonly draft: Draft;
  readonly text: string;
  readonly secret: boolean;
  readonly error: string | null;
  /** 送信（「振る」・Enter）が誤りで終わった回数。増えた時だけ、知らせを見える所まで送る */
  readonly rejected: number;
  readonly canRoll: boolean;
  readonly rolling: boolean;
  readonly setSecret: (secret: boolean) => void;
  /** ボタン・パターンで式を変える。欄の文字は式から書き直す */
  readonly apply: (next: Draft) => void;
  /** 保存したパターンで振る。式を置き換えてそのまま振る。振れない間は何もしない（式も変えない・#897） */
  readonly rollWith: (next: Draft, power?: RollPower, name?: string) => void;
  /** 式を空に戻す（覚えた色は保つ。この画面で使った色の控えは空に戻す）。戻した後の式を返す */
  readonly clear: () => Draft;
  readonly typeNotation: (value: string) => void;
  readonly leaveNotation: () => void;
  /** 振る。欄の文字を読み直し、読めなければ知らせを出す。`power` は長押しで選んだ強さ（#900） */
  readonly submit: (event?: FormEvent, power?: RollPower) => boolean;
}

export function useRollDraft({ canOperate, rolling, onRoll }: RollDraftOptions): RollDraft {
  // 開いたときに端末から面ごとの色の並びを読む（読めなければ空＝既定の順。読み込みは 1 回だけ）
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(loadFaceColors()));
  const [text, setText] = useState('');
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState(0);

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

  const canRoll = canOperate && !rolling;

  /**
   * 下書き（`target`）と欄の文字（`typed`）を確かめて振る。状態は次の描画まで古いので、
   * 式を置き換えた直後に振るときも読めるように、引数で受ける。
   */
  const send = (target: Draft, typed: string, power?: RollPower, name?: string): boolean => {
    if (!canRoll) return false;
    const parsed = fromNotation(target, typed);
    if (parsed.isErr()) {
      setError(diceErrorMessageFor(parsed.error.code));
      return false;
    }
    const valid = validateSpec(target.spec);
    if (valid.isErr()) {
      setError(diceErrorMessageFor(valid.error.code));
      return false;
    }
    setError(null);
    // 無い引数は渡さない（名前は強さの後ろなので、名前があれば強さの位置も埋める）
    if (name) onRoll(valid.value, secret, power, name);
    else onRoll(valid.value, secret, ...(power === undefined ? [] : ([power] as const)));
    // 端末に覚えるのは振ったときだけ（読めない保存・書けない端末では書かない。失敗は知らせず、このタブの中では覚える）
    saveRolledColors(valid.value);
    setDraft((current) => ({ ...current, faceColors: rememberColors(current.faceColors, valid.value) }));
    return true;
  };

  /** 振れたら true（振れなかった理由は知らせに出す） */
  const submit = (event?: FormEvent, power?: RollPower): boolean => {
    event?.preventDefault();
    const sent = send(draft, text, power);
    if (!sent && canRoll) setRejected((count) => count + 1);
    return sent;
  };

  const rollWith = (next: Draft, power?: RollPower, name?: string): void => {
    // 振れないのに式だけが変わると、振れたと取り違える
    if (!canRoll) return;
    apply(next);
    send(next, notationOf(next), power, name);
  };

  return {
    draft,
    text,
    secret,
    error,
    rejected,
    canRoll,
    rolling,
    setSecret,
    apply,
    rollWith,
    clear: () => {
      const next = emptyDraft(draft.faceColors);
      apply(next);
      return next;
    },
    typeNotation,
    leaveNotation,
    submit,
  };
}
