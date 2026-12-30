/**
 * jsdom は大きさも重なりも持たず、`document.elementFromPoint` が無い。試験が差し替えた箱（`getBoundingClientRect`）で
 * その位置のボタンを返す形を用意する（重なりを見る試験は、これをさらに差し替える。実画面の重なりは E2E が見る）。
 */
export function installHitTest(): void {
  document.elementFromPoint = (x, y) =>
    [...document.querySelectorAll('button')].find((button) => {
      const box = button.getBoundingClientRect();
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    }) ?? document.body;
}
