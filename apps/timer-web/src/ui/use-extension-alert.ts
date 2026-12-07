/**
 * 時間切れのルール（#742）の知らせ。snapshot の値の変化から、足した知らせ（表示・読み上げ・音）と、
 * 過ぎた時間の読み上げを導く。シグナルではなく値の比べなので、交代と同じ snapshot で足されても取りこぼさない。
 *
 * - **足した知らせ**: 会の合計の回数（`totalCount`）が、同じ運転者のまま増えたとき。足した秒は合計の秒の差から出す
 *   （続けて足されて 1 回の snapshot にまとまっても、分は合う）。最初の描画（入り直した直後）は前の値を今の値で始めるので出さない
 * - **過ぎた時間の読み上げ**: 「交代を待つ」の帯が出たとき・過ぎた時間が 2 分を越えたとき
 * - **時間切れの知らせ**: 「交代を待つ」で時計が走ったまま帯が出た瞬間に、交代の知らせと同じ手段（音・振動・OS 通知。
 *   個人の通知の設定に従う）で 1 回だけ。全画面の演出は出さない（交代していない）。入り直した直後・一時停止中は鳴らさない
 *
 * 読み上げは、役割を名乗らない `aria-live="polite"` の要素へ流す（既存の `role="status"` の領域を増やさない）。
 * 同じ文言が続いても読み直されるよう、末尾にゼロ幅スペースを交互に付ける（`use-discrete-announcement.ts` と同じ）。
 */
import { useEffect, useRef, useState } from "react";
import { notifyTimeUp } from "../platform/notify.js";
import { playChime, vibrateSwitch } from "../platform/sound.js";
import type { NotifyPreferences } from "../prefs/local-prefs.js";
import { EXTENSION_TEXT, extendedNotice } from "./extension-text.js";
import type { OvertimeTier } from "./extension-view.js";

/** 足した知らせの表示を消すまでの時間(ms) */
const NOTICE_MS = 5000;
const ZERO_WIDTH_SPACE = "\u200b";

export interface ExtensionAlertInput {
  /** サーバーが `session.extension` を配るか */
  supported: boolean;
  /** 会の合計（`session.extension.totalCount`・`totalSeconds`）。配らないときは 0 */
  totalCount: number;
  totalSeconds: number;
  driverIndex: number;
  driverName: string;
  /** 「交代を待つ」の帯が出ているか */
  bandVisible: boolean;
  tier: OvertimeTier;
  /** 時計が走っているか（一時停止中は時間切れを知らせない） */
  running: boolean;
  /**
   * サーバーの時計の事実として、アンカーの時点で残りがあるか（`secondsLeftAtAnchor > 0`）。
   * 帯が消えたと数えてよいのは、これが true（交代・時間リセット・足した）のときだけ。
   * 一時停止から再開した最初の描画は、画面の時計（`now`）がまだ古く、帯が 1 描画だけ消える。それを消えたと数えると、
   * 続く描画で立ち上がりと取り違えて時間切れを知らせ直す
   */
  clockHasTime: boolean;
  notify: NotifyPreferences;
}

export interface ExtensionAlertState {
  /** 足した知らせ（表示と読み上げ）。無ければ null */
  notice: string | null;
  /** 過ぎた時間の読み上げ。無ければ空文字 */
  announcement: string;
}

export function useExtensionAlert(input: ExtensionAlertInput): ExtensionAlertState {
  const { supported, totalCount, totalSeconds, driverIndex, driverName, bandVisible: bandShown, tier, running, clockHasTime, notify } = input;
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const seqRef = useRef(0);
  const prevRef = useRef({ totalCount, totalSeconds, driverIndex, bandVisible: bandShown, tier });
  // 時計に残りが無いのに帯が消えたのは、画面の時計の一時的な古さ。出たままとして扱う
  const bandVisible = bandShown || (prevRef.current.bandVisible && !clockHasTime);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { totalCount, totalSeconds, driverIndex, bandVisible, tier };
    if (!supported) return;
    const spoken = (text: string) => {
      seqRef.current += 1;
      return text + ZERO_WIDTH_SPACE.repeat(seqRef.current % 2);
    };

    // 足した知らせ。別の番へ替わった snapshot の増分は、その番の分ではないので出さない
    const addedSeconds = totalSeconds - prev.totalSeconds;
    if (totalCount > prev.totalCount && driverIndex === prev.driverIndex && addedSeconds > 0) {
      setNotice(spoken(extendedNotice(driverName, addedSeconds / 60)));
      if (notify.enabled) playChime(notify.soundId, notify.volume);
    }

    // 「交代を待つ」で時間が切れた瞬間の知らせ（交代の知らせと同じ手段・利用者の通知の設定に従う）。
    // 交代していないので全画面の演出は出さない。入り直した直後（最初から帯が出ている）・一時停止中は鳴らさない。
    if (bandVisible && !prev.bandVisible && running && notify.enabled) {
      playChime(notify.soundId, notify.volume);
      vibrateSwitch();
      if (notify.osNotify) notifyTimeUp(EXTENSION_TEXT.timeUpNotice);
    }

    // 過ぎた時間の読み上げ
    const parts: string[] = [];
    if (bandVisible && !prev.bandVisible) parts.push(`${EXTENSION_TEXT.overtimeHeading}。${EXTENSION_TEXT.waitingForSwitch}`);
    if (tier === "alert" && prev.tier !== "alert") parts.push(EXTENSION_TEXT.overtimeAlert);
    if (parts.length > 0) setAnnouncement(spoken(parts.join("。")));
    // 通知の設定は音の可否だけに効くので、変わっても知らせは出し直さない（prev との比べで決まる）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, totalCount, totalSeconds, driverIndex, bandVisible, tier, running]);

  // 表示だけを消す（読み上げは表示の有無に依らない）。検知の effect と分けて、表示中に別の値が変わっても消える時刻を延ばさない
  useEffect(() => {
    if (notice === null) return;
    const id = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(id);
  }, [notice]);

  return { notice, announcement };
}
