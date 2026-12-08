/**
 * timer をどの入口で開いたかを決める純粋関数（#95 S5c・R9）。
 *
 * **旧入口（`Setup` / `Join`）を撤去したので、ルームコードを伴わない URL には
 * 行き先が無い。** 玄関（`/`）へ送る。名乗りと合言葉の入力はそこに 1 つだけある。
 *
 * **`?view=history` は `?room=` より先に見る。** 端末に残った完了記録は
 * ルームと無関係に見られるもので（`Setup` が持っていた性質）、順序を逆にすると
 * ルームへ入ってしまい履歴へ着けない。戻り先は開いた元 —— 玄関から来たなら `/`、
 * 選択画面から来たなら `/?room=CODE` —— を URL 自身が運ぶ。
 *
 * **`?room=CODE&view=display` は映す画面**（会議室の画面に映す読むだけの画面・#736）。
 * ルームのコードが無ければ行き先が無いので、ほかと同じく玄関へ送る。
 */
import { DEPARTURE_PARAM, RETURN_PARAM, roomHubPath, type DepartureReason } from "@tasuki/room-core";

export type Entry =
  | { kind: "history"; backTo: string }
  | { kind: "display"; code: string }
  | { kind: "room"; code: string }
  | { kind: "redirect"; to: string };

const HISTORY_VIEW = "history";
const DISPLAY_VIEW = "display";

export function decideEntry(search: string): Entry {
  const params = new URLSearchParams(search);
  const code = params.get("room");
  const view = params.get("view");
  if (view === HISTORY_VIEW) {
    return { kind: "history", backTo: hubRoomPath(code) };
  }
  if (code && view === DISPLAY_VIEW) return { kind: "display", code };
  if (code) return { kind: "room", code };
  return { kind: "redirect", to: "/" };
}

/**
 * 映す画面の URL（セッション画面から新しいタブで開く・#736）。綴りはここ 1 か所に持つ。
 *
 * いまのツールの中で開くので、相対の検索文字列で返す（`/timer/` という公開パスをここへ書かない。
 * `?view=history` と同じ）。ルームのコードには日本語や `&` が入りうるので符号化する。
 */
export function displayHref(code: string): string {
  return `?room=${encodeURIComponent(code)}&view=${DISPLAY_VIEW}`;
}

/**
 * サイトのフッター（#738）を DOM に置くか。映す画面は押せる部品を置かない画面なので置かない
 * （うちわけの `showsSiteFooter` と同じ理由。CSS で隠すだけだと、リンクが DOM に残る）。
 */
export function showsSiteFooter(entry: Entry): boolean {
  return entry.kind !== "display";
}

/**
 * 玄関のそのルーム（参加用 URL と同じ形・`docs/adr/0018` 決定 2）。
 *
 * **ルームコードにはルーム名がそのまま入り、日本語も許される**（例: `朝会モブ-a1b2`）ので、
 * 素の連結ではなく符号化を通す。行き先が増えた（履歴の戻り先・同一性が無いときの送り先・
 * 退出したときの送り先）ので、綴りをここ 1 箇所に持つ。
 *
 * `code` が `null` なら玄関そのもの（`/`）。`departure` を渡すと、**退出したことを
 * 玄関へ伝える印**（`@tasuki/room-core` の {@link DEPARTURE_PARAM}）を載せる ——
 * 遷移でバナーが失われるため、理由を URL で運んで玄関側に告知させる（#95 S5c・I-1）。
 * `returnTo` は、名乗り・合言葉のために送るときの元の道具（{@link RETURN_PARAM}・#638）で、
 * 通ったあとに玄関が元の道具へ戻す。
 */
export function hubRoomPath(code: string | null, departure?: DepartureReason, returnTo?: string): string {
  // コードがあるときは、各道具と同じ `@tasuki/room-core` の `roomHubPath` に任せる（写しを持たない）。
  if (code !== null && code !== "") return roomHubPath(code, departure, returnTo);
  // コードを失っている（退出の印だけを運ぶ）ときだけ、ここで組む。
  const params = new URLSearchParams();
  if (departure !== undefined) params.set(DEPARTURE_PARAM, departure);
  if (returnTo !== undefined) params.set(RETURN_PARAM, returnTo);
  const query = params.toString();
  return query === "" ? "/" : `/?${query}`;
}
