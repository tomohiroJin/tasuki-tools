/**
 * セッション画面の見せ方の区画（#736）。ほかの見せ方（映す画面・ミニ表示）へ行く口を 1 か所に集める。
 *
 * 「映す画面を開く」は新しいタブで開くリンク（会議室の画面へ持っていく・読むだけの画面）。行き先は
 * `entry.ts` の `displayHref` 1 か所で組む。`children` は、あとで足す「ミニ表示で出す」のボタンが入る口。
 */
import React from "react";
import { DISPLAY_TEXT } from "../display-text.js";
import { displayHref } from "../entry.js";

export interface ViewOptionsProps {
  /** いまのルームのコード（映す画面の URL に載せる） */
  readonly roomCode: string;
  /** 同じ区画に並べるほかの見せ方（ミニ表示のボタンなど） */
  readonly children?: React.ReactNode;
}

export function ViewOptions({ roomCode, children }: ViewOptionsProps) {
  return (
    <section className="view-options" aria-label={DISPLAY_TEXT.viewOptions}>
      <div className="ui-actions">
        <a className="ui-button ui-button--secondary" href={displayHref(roomCode)} target="_blank" rel="noopener">
          {DISPLAY_TEXT.openDisplay}
          <span className="ui-visually-hidden">{DISPLAY_TEXT.newTab}</span>
        </a>
        {children}
      </div>
    </section>
  );
}
