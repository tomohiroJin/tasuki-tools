/**
 * ロビーの時間切れのルール（#742）。交代間隔の下に置く（詳細設定の外・チームの約束として開始前に全員の目に入れる）。
 * 型 → 1 回に足す時間 → 1 人の番で足せる回数 の 3 段。長さは「回数を決めて足す」と「自由に足す」だけ、
 * 回数は「回数を決めて足す」だけが出す。ほかの型は添え書きだけ。
 * 変更は onChange(policy) で通知し、呼び出し側が config.set を送る（セッション中はサーバーが拒む）。
 */
import React from "react";
import {
  DEFAULT_EXTENSION_POLICY,
  EXTENSION_KINDS,
  EXTENSION_MINUTES,
  EXTENSION_PER_TURN,
  type ExtensionPolicy,
} from "@tasuki/timer-core";
import {
  EXTENSION_KIND_HINT,
  EXTENSION_KIND_LABEL,
  EXTENSION_TEXT,
  extensionMinutes,
  extensionTimes,
} from "../extension-text.js";

interface ExtensionSettingsProps {
  /** 設定の方針。無ければ「自由に足す（1 回 1 分）」として読む */
  policy: ExtensionPolicy | undefined;
  onChange: (policy: ExtensionPolicy) => void;
}

export function ExtensionSettings({ policy, onChange }: ExtensionSettingsProps) {
  const current = policy ?? DEFAULT_EXTENSION_POLICY;
  const showMinutes = current.kind === "limited" || current.kind === "free";
  const showPerTurn = current.kind === "limited";

  return (
    <div>
      <p className="instrument-label session-config-label">{EXTENSION_TEXT.settingsLabel}</p>
      <div className="session-config-intervals extension-settings-options" role="group" aria-label={EXTENSION_TEXT.settingsLabel}>
        {EXTENSION_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={current.kind === kind}
            onClick={() => onChange({ ...current, kind })}
            className={
                  current.kind === kind
                    ? "tabular session-config-interval session-config-interval-selected"
                    : "tabular session-config-interval session-config-interval-idle"
                }
          >
            {EXTENSION_KIND_LABEL[kind]}
          </button>
        ))}
      </div>
      <p className="session-config-hint">{EXTENSION_KIND_HINT[current.kind]}</p>

      {showMinutes && (
        <>
          <p className="instrument-label session-config-label extension-settings-sublabel">{EXTENSION_TEXT.minutesLabel}</p>
          <div className="session-config-intervals" role="group" aria-label={EXTENSION_TEXT.minutesLabel}>
            {EXTENSION_MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={current.minutes === minutes}
                onClick={() => onChange({ ...current, minutes })}
                className={
                  current.minutes === minutes
                    ? "tabular session-config-interval session-config-interval-selected"
                    : "tabular session-config-interval session-config-interval-idle"
                }
              >
                {extensionMinutes(minutes)}
              </button>
            ))}
          </div>
        </>
      )}

      {showPerTurn && (
        <>
          <p className="instrument-label session-config-label extension-settings-sublabel">{EXTENSION_TEXT.perTurnLabel}</p>
          <div className="session-config-intervals" role="group" aria-label={EXTENSION_TEXT.perTurnLabel}>
            {EXTENSION_PER_TURN.map((perTurn) => (
              <button
                key={perTurn}
                type="button"
                aria-pressed={current.perTurn === perTurn}
                onClick={() => onChange({ ...current, perTurn })}
                className={
                  current.perTurn === perTurn
                    ? "tabular session-config-interval session-config-interval-selected"
                    : "tabular session-config-interval session-config-interval-idle"
                }
              >
                {extensionTimes(perTurn)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
