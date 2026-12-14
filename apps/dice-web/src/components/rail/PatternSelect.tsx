/**
 * 保存したパターンを選ぶ欄（狭い幅・#769 設計 §2.2）。件数と名前の長さに左右されない 1 つの `select`。
 * 選ぶと式を置き換え、欄は選んだパターンを示したままにする。ラベルは `htmlFor` で結ぶ（選択肢の字が名前に混ざらない）。
 *
 * **欄を「選ぶ」へ戻さない（12 回目）。** Chrome（Windows・Linux）と Firefox は、閉じた欄で矢印キーを押すたびに `change` を出す。
 * 毎回「選ぶ」へ戻すと、↓ を何度押しても 1 つ目にしか届かない。選んだ値を持てば、↓ で次のパターンへ進み、式も追って替わる（読み上げは選んだ名前を言う）。
 * 同じパターンをもう一度選べるよう、式（`current`）が選んだパターンの式から変わったときだけ「選ぶ」へ戻す（欄を離れても戻さない。一覧を開くと blur が先に出るため、blur で戻すと選んだ表示が消える）。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { PATTERNS_HEADING, PATTERN_SELECT_PLACEHOLDER } from '../../copy-input';
import { patternLabel, type Pattern } from '../../input/patterns';

export interface PatternSelectProps {
  readonly items: readonly Pattern[];
  readonly onPick: (pattern: Pattern) => void;
  /** いまの式の下書き（選んだ後に直されたかを見る鍵。変わったら「選ぶ」へ戻す） */
  readonly current: string;
}

export function PatternSelect({ items, onPick, current }: PatternSelectProps) {
  const selectId = useId();
  const [picked, setPicked] = useState('');
  const baseline = useRef<string | null>(null);
  useEffect(() => {
    if (picked === '') {
      baseline.current = null;
    } else if (baseline.current === null) {
      baseline.current = current;
    } else if (baseline.current !== current) {
      baseline.current = null;
      setPicked('');
    }
  }, [picked, current]);
  return (
    <div className="dice-pick-field">
      <label htmlFor={selectId}>{PATTERNS_HEADING}</label>
      <select
        id={selectId}
        className="ui-select"
        value={picked}
        onChange={(event) => {
          const found = items.find((pattern) => pattern.id === event.target.value);
          if (found === undefined) {
            setPicked('');
            return;
          }
          baseline.current = null;
          setPicked(found.id);
          onPick(found);
        }}
      >
        <option value="">{PATTERN_SELECT_PLACEHOLDER}</option>
        {items.map((pattern) => (
          <option key={pattern.id} value={pattern.id}>
            {patternLabel(pattern)}
          </option>
        ))}
      </select>
    </div>
  );
}
