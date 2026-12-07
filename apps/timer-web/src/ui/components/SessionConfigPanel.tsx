/**
 * ロビーのセッション設定パネル（交代間隔＋詳細設定）。ConfigPanel から分割（v2.9）。
 * 変更は onChange(patch) で通知し、呼び出し側が config.set を送る。
 * かつては canEdit=false（見学者）向けの読み取り表示を持っていた（#95 S3 で廃止）。
 */
import React from "react";
import { Settings2, ChevronDown } from "lucide-react";
import { VALID_INTERVAL_MINUTES, type IntervalMinutes } from "@tasuki/timer-core/aggregate";
import type { SessionConfig } from "@tasuki/timer-core";
import { SectionHeader } from "../primitives.js";
import { BreakSettings } from "./BreakSettings.js";
import { ExtensionSettings } from "./ExtensionSettings.js";
import { RANDOM_ROTATION_TEXT } from "../random-rotation-text.js";

interface SessionConfigPanelProps {
  config: SessionConfig;
  /** 適格な席（番が回る席）の数。休憩の周回の目安に使う */
  eligibleSeats: number;
  onChange: (patch: Partial<SessionConfig>) => void;
  /** サーバーが時間切れのルールを配るか（#742）。旧サーバーでは欄を出さない */
  extensionSupported?: boolean;
}

export function SessionConfigPanel({ config, eligibleSeats, onChange, extensionSupported = false }: SessionConfigPanelProps) {
  const navigatorEnabled = config.navigatorEnabled === true;
  const assertiveSwitch = config.assertiveSwitch === true;
  // 交代先の決め方（#660）。省略は輪の順
  const randomRotation = config.rotationMode === "random";

  return (
    // 縦の間は親が gap で持つ（ADR 0035 決定 1）。見出し → 交代間隔は 1rem（内側の組）、組 → 詳細設定は 1.25rem（根）。
    <div className="ui-stack panel-stack">
      <div className="ui-stack panel-stack">
      <SectionHeader icon={Settings2} title="セッション設定" />
      <div>
        <p className="instrument-label session-config-label">交代間隔</p>
        <div className="session-config-intervals" role="group" aria-label="交代間隔">
          {VALID_INTERVAL_MINUTES.map((min: IntervalMinutes) => {
            const selected = config.intervalMinutes === min;
            return (
              <button
                key={min}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange({ intervalMinutes: min })}
                className={
                  selected
                    ? "tabular session-config-interval session-config-interval-selected"
                    : "tabular session-config-interval session-config-interval-idle"
                }
              >
                {min}分
              </button>
            );
          })}
        </div>
        <p className="session-config-hint">推奨は 5〜10 分。短いほど集中と学習が高まります。</p>
      </div>
      {/* 時間切れのルール（#742）。詳細設定の外に置く。旧サーバー（ルールを配らない）では出さない */}
      {extensionSupported && (
        <ExtensionSettings policy={config.extension} onChange={(p) => onChange({ extension: p })} />
      )}
      </div>

      {/* 詳細設定（オプション 2 点と休憩の条件）。最初は折りたたみ。 */}
      <details className="session-config-details">
        <summary className="session-config-summary">
          <Settings2 className="session-config-summary-icon" aria-hidden="true" />
          詳細設定
          <ChevronDown className="session-config-summary-chevron" aria-hidden="true" />
        </summary>
        <div className="session-config-toggles">
          <Toggle
            checked={randomRotation}
            onChange={(v) => onChange({ rotationMode: v ? "random" : "order" })}
            label={RANDOM_ROTATION_TEXT.toggleLabel}
            hint={RANDOM_ROTATION_TEXT.toggleHint}
          />
          <Toggle
            checked={navigatorEnabled}
            onChange={(v) => onChange({ navigatorEnabled: v })}
            label="ナビゲーター役を明示する"
            hint="直前にドライバーをした人をナビゲーター（指示役）として強調表示します。"
          />
          <Toggle
            checked={assertiveSwitch}
            onChange={(v) => onChange({ assertiveSwitch: v })}
            label="強い交代通知"
            hint="交代の瞬間に全画面で割り込み、見落としを防ぎます。"
          />
        </div>
        <BreakSettings
          policy={config.break}
          intervalMinutes={config.intervalMinutes}
          eligibleSeats={eligibleSeats}
          onChange={(p) => onChange({ break: p })}
        />
      </details>
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
}

function Toggle({ checked, onChange, label, hint }: ToggleProps) {
  return (
    <label className="session-config-toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="session-config-toggle-input"
      />
      <span>
        <span className="session-config-toggle-label">{label}</span>
        <span className="session-config-toggle-hint">{hint}</span>
      </span>
    </label>
  );
}
