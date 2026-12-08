/**
 * 投票の小さな絵（#765）。どれも飾りで読み上げから外す（状態は字と `checked` で伝える）。
 * 線の太さは玄関の札の意匠（ToolMark）と同じ 2.5 前後。色は `currentColor`。
 */

/** 選んだ印。1 つ選ぶは輪（選ぶと塗る）、いくつでも選ぶは四角（選ぶと塗ってレ点）。形でも「選んだ」が分かる */
export function SelectMark({ on, multiple }: { on: boolean; multiple: boolean }) {
  return (
    <svg className="vote-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {multiple ? (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" />
          {on && <path d="M7 12.5l3.2 3.2L17 8.8" fill="none" stroke="var(--on-gold)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
          {on && <circle cx="12" cy="12" r="5.5" fill="currentColor" />}
        </>
      )}
    </svg>
  );
}

/** レ点 */
export function CheckMark() {
  return (
    <svg className="vote-check" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 封の印（丸にレ点）。入れた票の行に付く */
export function Seal() {
  return (
    <span className="vote-seal" aria-hidden="true">
      <CheckMark />
    </span>
  );
}

/** 親指の絵。`down` なら下向き（いまいち） */
export function Thumb({ down }: { down: boolean }) {
  return (
    <svg className={down ? "vote-thumb vote-thumb--down" : "vote-thumb"} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        d="M7 11v9H4v-9h3zm0 0 4-8c1.7 0 2.6 1.1 2.3 2.7L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7"
      />
    </svg>
  );
}
