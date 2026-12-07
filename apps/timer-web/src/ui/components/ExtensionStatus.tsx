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
import React from "react";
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
  /** 足した知らせ（表示と読み上げ）。無ければ null */
  notice: string | null;
  /** 過ぎた時間の読み上げ。無ければ空文字 */
  announcement: string;
  reducedMotion: boolean;
  onExtend: (driverId: string) => void;
  onSwitch: () => void;
}

export function ExtensionStatus({
  policy,
  offer,
  band,
  overtime,
  canSwitch,
  driverId,
  notice,
  announcement,
  reducedMotion,
  onExtend,
  onSwitch,
}: ExtensionStatusProps) {
  return (
    <div className="extension-status">
      <p className="extension-rule">{extensionRuleLine(policy)}</p>

      {offer.visible && (
        <div className="extension-extend">
          <button
            type="button"
            className="ui-button ui-button--secondary"
            aria-label={extendButtonAriaLabel(offer.minutes)}
            onClick={() => onExtend(driverId)}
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
