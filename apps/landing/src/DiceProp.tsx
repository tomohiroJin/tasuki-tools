/**
 * 玄関の小道具「卓の上のダイス」の絵（#725）。
 *
 * 札の絵（`ToolMark.tsx`）と同じく SVG を JSX で描く。画像ファイルも three も読まない（玄関は静止した絵でよい・設計 §5）。
 * 5 の目と 3 の目の 2 個を、少し傾けて並べる。色は CSS（`index.css` の「卓の小道具」）がトークンから当てる。
 */
export function DiceProp() {
  return (
    <svg viewBox="0 0 64 48" className="dice-prop" aria-hidden="true" focusable="false">
      <ellipse className="dice-prop-shadow" cx="21" cy="41" rx="15" ry="4" />
      <ellipse className="dice-prop-shadow" cx="46" cy="45" rx="11" ry="2.5" />
      {/* 5 の目 */}
      <g transform="rotate(-10 17 23)">
        <rect className="dice-prop-face" x="4" y="10" width="26" height="26" rx="5" />
        <circle className="dice-prop-pip" cx="10.5" cy="16.5" r="2.2" />
        <circle className="dice-prop-pip" cx="23.5" cy="16.5" r="2.2" />
        <circle className="dice-prop-pip" cx="17" cy="23" r="2.2" />
        <circle className="dice-prop-pip" cx="10.5" cy="29.5" r="2.2" />
        <circle className="dice-prop-pip" cx="23.5" cy="29.5" r="2.2" />
      </g>
      {/* 3 の目 */}
      <g transform="rotate(12 44 29)">
        <rect className="dice-prop-face" x="33" y="18" width="22" height="22" rx="4.5" />
        <circle className="dice-prop-pip" cx="38.5" cy="23.5" r="2" />
        <circle className="dice-prop-pip" cx="44" cy="29" r="2" />
        <circle className="dice-prop-pip" cx="49.5" cy="34.5" r="2" />
      </g>
    </svg>
  );
}
