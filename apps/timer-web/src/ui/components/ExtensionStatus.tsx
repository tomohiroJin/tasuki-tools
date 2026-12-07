/**
 * セッションの時間切れのルール（#742）。円の下に置く 1 つの区画。
 * ルールの 1 行・足す操作（残り 60 秒を切ったら）・使い切り・「交代を待つ」で過ぎた時間の帯と「交代する」・足した知らせ。
 *
 * 足す操作の置き場は操作の帯（`.ui-actions--dock`）ではない。帯は 4 つまで（`packages/ui/README.md`）で、
 * 休憩のあるルームではもう 4 つある。表示の判断（出すか・何回か・段）は `extension-view.ts`、読み上げは `use-extension-alert.ts`。
 *
 * 読み上げは、役割を名乗らない `aria-live="polite"` の要素へ流す。`role="status"` の領域を増やさない
 * （既存の画面と E2E が、その領域は 1 つという前提で知らせを読んでいる）。
 */
import React, { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { ExtensionPolicy } from "@tasuki/timer-core";
import {
  EXTENSION_TEXT,
  extendButtonAriaLabel,
  extendButtonLabel,
  extendsLeftLabel,
  overtimeLabel,
} from "../extension-text.js";
import {
  extensionRuleLine,
  formatOvertime,
  type ExtendOffer,
  type OvertimeTier,
} from "../extension-view.js";

export interface ExtensionStatusProps {
  policy: ExtensionPolicy;
  /** 足す操作を出すか・使い切りか（`extendOffer`） */
  offer: ExtendOffer;
  /** 過ぎた時間の帯を出すか・段（`overtimeBand`） */
  band: { visible: boolean; tier: OvertimeTier };
  /** 過ぎた時間（秒） */
  overtime: number;
  /** 「交代する」を押せるか（時計が走っているか。スキップと同じ条件） */
  canSwitch: boolean;
  /** いまの運転者の席の識別子（押した人ではない。行き違いの検出に使う） */
  driverId: string;
  /** 会の合計の足した回数（`session.extension.totalCount`）。増えたら、押した結果が届いたとみなす */
  extendedCount: number;
  /** 足した知らせ（表示と読み上げ）。無ければ null */
  notice: string | null;
  /** 過ぎた時間の読み上げ。無ければ空文字 */
  announcement: string;
  reducedMotion: boolean;
  onExtend: (driverId: string) => void;
  onSwitch: () => void;
}

/**
 * 押してから、結果が届かなくても操作を戻すまでの時間(ms)。断り（バナーが出る）と、接続が切れて snapshot が来ない場合の保険。
 * 通常は次の snapshot（足した回数が増える・番が替わる）で先に戻る。
 */
export const EXTEND_PENDING_MS = 3000;

export function ExtensionStatus({
  policy,
  offer,
  band,
  overtime,
  canSwitch,
  driverId,
  extendedCount,
  notice,
  announcement,
  reducedMotion,
  onExtend,
  onSwitch,
}: ExtensionStatusProps) {
  // 押したあと、次の snapshot（足した回数・番の変化）が届くまで操作を止める。連打で 2 回分足されるのを防ぐ。
  // 押した時点の（運転者, 足した回数）を覚え、どちらかが変われば自動で外れる。届かないときは時間で外す
  const extendKey = `${driverId}:${extendedCount}`;
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const pending = pendingKey === extendKey;
  // 描き直す前の 2 回目の押下は、state（古い pending）では見えない。送った直後の鍵を ref にも持つ
  const sentKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (pendingKey === null) return;
    const id = setTimeout(() => {
      sentKeyRef.current = null;
      setPendingKey(null);
    }, EXTEND_PENDING_MS);
    return () => clearTimeout(id);
  }, [pendingKey]);
  const handleExtend = () => {
    if (pending || sentKeyRef.current === extendKey) return;
    sentKeyRef.current = extendKey;
    setPendingKey(extendKey);
    onExtend(driverId);
  };

  return (
    <div className="extension-status">
      <p className="extension-rule">{extensionRuleLine(policy)}</p>

      {offer.visible && (
        <div className="extension-extend">
          <button
            type="button"
            className="ui-button ui-button--secondary"
            aria-label={extendButtonAriaLabel(offer.minutes)}
            disabled={pending}
            onClick={handleExtend}
          >
            {extendButtonLabel(offer.minutes)}
          </button>
          {Number.isFinite(offer.left) && <span className="extension-left">{extendsLeftLabel(offer.left)}</span>}
        </div>
      )}
      {offer.exhausted && <p className="extension-exhausted">{EXTENSION_TEXT.exhausted}</p>}

      {band.visible && (
        <div className="extension-overtime" data-tier={band.tier}>
          <p className="extension-overtime-time tabular">{overtimeLabel(formatOvertime(overtime))}</p>
          <p className="extension-overtime-wait">{EXTENSION_TEXT.waitingForSwitch}</p>
          {band.tier === "alert" && (
            <p className="extension-overtime-alert">
              <TriangleAlert className="extension-overtime-mark" aria-hidden="true" />
              <span>{EXTENSION_TEXT.overtimeAlert}</span>
            </p>
          )}
          <button type="button" className="ui-button" onClick={onSwitch} disabled={!canSwitch}>
            {EXTENSION_TEXT.switchButton}
          </button>
        </div>
      )}

      {/* 足した知らせ（表示と読み上げ）。領域は空のときも残す（後から入る文言が読み上げられる） */}
      <p
        aria-live="polite"
        className={notice !== null && !reducedMotion ? "extension-notice extension-notice-motion" : "extension-notice"}
      >
        {notice}
      </p>
      {/* 過ぎた時間の読み上げ（画面には出さない。帯の文言は表示のたびに読まれないので、変化のときだけここへ流す） */}
      <div aria-live="polite" className="ui-visually-hidden">
        {announcement}
      </div>
    </div>
  );
}
