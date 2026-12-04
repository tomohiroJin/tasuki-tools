/**
 * 画面の見た目を測る spec が共に使う、小さな補助（#723 で spec から寄せた）。
 */
import type { Page } from '@playwright/test';

/** トークンを画面上で解いて、その性質の計算値にする（`support/a11y.ts` の `resolveColors` の性質を選べる版）。 */
export async function resolveStyle(page: Page, property: string, token: string): Promise<string> {
  return page.evaluate(
    ([prop, tok]) => {
      const probe = document.createElement('div');
      document.body.append(probe);
      probe.style.setProperty(prop, `var(${tok})`);
      const value = getComputedStyle(probe).getPropertyValue(prop);
      probe.remove();
      return value;
    },
    [property, token] as const,
  );
}

/**
 * 幅を変えた直後の移り変わり（段組みの列・配る動き・傾きの戻り）が終わるまで待つ。
 * 状態を替えた直後は移り変わりがまだ始まっていないので、2 フレーム進めてから待つ。取り消された移り変わりは reject するので、握りつぶす。
 */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });
}
