# DOM の要らない単体試験の一覧（C2 の材料）

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。

main `a476c6e79` の、DOM 環境で流れる 14 パッケージ・585 ファイルを node 環境で 1 回流した結果。
測り直すとき: 各パッケージで `pnpm exec vitest run --environment node` を流し、ファイルごとの合否を見る（`sync-client` と `invite-ui` は、この形で流し直して下の結果と一致した。残りの 12 は調査のときの 1 回だけ）。

**node で緑だったのは、`.ts` のうち下の 38 本を除いた 263 本。`.tsx` は 0 本。** だから既定を「`.ts` は node・`.tsx` は jsdom」にし、38 本にだけ `// @vitest-environment jsdom` を付ける。

## パッケージごとの数

```
apps/agenda-web        node で緑 22/46（.ts 22/23・.tsx 0/23）
apps/amida-web         node で緑 10/20（.ts 10/11・.tsx 0/9）
apps/checkin-web       node で緑 14/28（.ts 14/15・.tsx 0/13）
apps/dice-web          node で緑 39/70（.ts 39/45・.tsx 0/25）
apps/landing           node で緑 33/67（.ts 33/35・.tsx 0/32）
apps/poker-web         node で緑 16/52（.ts 16/18・.tsx 0/34）
apps/roulette-web      node で緑 23/42（.ts 23/24・.tsx 0/18）
apps/timer-web         node で緑 54/158（.ts 54/66・.tsx 0/92）
apps/topic-web         node で緑 10/16（.ts 10/10・.tsx 0/6）
apps/track-web         node で緑 14/28（.ts 14/16・.tsx 0/12）
apps/vote-web          node で緑 11/18（.ts 11/11・.tsx 0/7）
packages/invite-ui     node で緑 2/5（.ts 2/4・.tsx 0/1）
packages/sync-client   node で緑 5/6（.ts 5/6・.tsx 0/0）
packages/web-kit       node で緑 10/29（.ts 10/17・.tsx 0/12）
合計 {"all":585,"ok":263,"ts":301,"tsOk":263,"tsx":284,"tsxOk":0}
```

## `.ts` で DOM が要る 38 本

- `apps/agenda-web/tests/sound.test.ts`
- `apps/amida-web/tests/templates.test.ts`
- `apps/checkin-web/tests/records-store.test.ts`
- `apps/dice-web/tests/dice-colors.test.ts`
- `apps/dice-web/tests/dice-patterns-storage.test.ts`
- `apps/dice-web/tests/stage-quality-storage.test.ts`
- `apps/dice-web/tests/stage-renderer-unavailable.test.ts`
- `apps/dice-web/tests/stage-worker-entry.test.ts`
- `apps/dice-web/tests/use-saved-patterns.test.ts`
- `apps/landing/tests/index-html-exterior.test.ts`
- `apps/landing/tests/hub/departure.test.ts`
- `apps/poker-web/tests/shortcut-keys.test.ts`
- `apps/poker-web/tests/ws-url.test.ts`
- `apps/roulette-web/tests/regulars-storage.test.ts`
- `apps/timer-web/test/platform/notify.test.ts`
- `apps/timer-web/test/platform/sound.test.ts`
- `apps/timer-web/test/prefs/local-prefs.test.ts`
- `apps/timer-web/test/prefs/notify-hint.test.ts`
- `apps/timer-web/test/prefs/notify-prefs.test.ts`
- `apps/timer-web/test/ui/record-markdown-copy-css.test.ts`
- `apps/timer-web/test/ui/use-break-alert.test.ts`
- `apps/timer-web/test/ui/use-breakpoint.test.ts`
- `apps/timer-web/test/ui/use-countdown-tick.test.ts`
- `apps/timer-web/test/ui/use-extension-alert.test.ts`
- `apps/timer-web/test/ui/use-last-one-guard.test.ts`
- `apps/timer-web/test/ui/use-switch-alert.test.ts`
- `apps/track-web/tests/download.test.ts`
- `apps/track-web/tests/keys.test.ts`
- `packages/invite-ui/tests/use-copy-text.test.ts`
- `packages/invite-ui/tests/use-invite-qr.test.ts`
- `packages/sync-client/tests/resume-identity.test.ts`
- `packages/web-kit/tests/audio-context.test.ts`
- `packages/web-kit/tests/mini-window-copy.test.ts`
- `packages/web-kit/tests/mini-window-platform.test.ts`
- `packages/web-kit/tests/use-join-retry.test.ts`
- `packages/web-kit/tests/use-takeaway-put.test.ts`
- `packages/web-kit/tests/use-tool-room-sync.test.ts`
- `packages/web-kit/tests/versioned-list.test.ts`

## 緑だったが、移す前に見る 26 本

本文に DOM に関わる語があるか、試験の数が CI と違うもの（「node の数 / CI の数」と見つかった語）。多くはコメントで jsdom に触れているだけとみられるが、1 本ずつは読んでいない。

- apps/agenda-web/tests/css-formulas.test.ts node 14 / CI 14 jsdom
- apps/agenda-web/tests/run-controls-opaque.test.ts node 7 / CI 7 jsdom
- apps/agenda-web/tests/site-footer-placement.test.ts node 2 / CI 2 jsdom
- apps/checkin-web/tests/hand-caption-css.test.ts node 4 / CI 4 jsdom
- apps/checkin-web/tests/picker-layout-css.test.ts node 10 / CI 10 jsdom
- apps/dice-web/tests/stage-worker-protocol.test.ts node 10 / CI 10 jsdom
- apps/dice-web/tests/stage-worker-runtime.test.ts node 16 / CI 16 jsdom
- apps/landing/tests/caddy-fragment-order.test.ts node 7 / CI 7 jsdom
- apps/landing/tests/caddy-fragment-port.test.ts node 6 / CI 6 jsdom
- apps/landing/tests/dev-hub-redirect-wiring.test.ts node 19 / CI 19 jsdom
- apps/landing/tests/hub-records-css.test.ts node 2 / CI 2 jsdom
- apps/landing/tests/index-html-loading-placeholder.test.ts node 34 / CI 34 jsdom
- apps/landing/tests/site-files.test.ts node 8 / CI 8 jsdom
- apps/landing/tests/site-images.test.ts node 8 / CI 8 jsdom
- apps/landing/tests/table-css.test.ts node 26 / CI 26 jsdom
- apps/landing/tests/site/site-copy-notice-css.test.ts node 1 / CI 1 jsdom
- apps/landing/tests/site/site-links.test.ts node 3 / CI 2
- apps/landing/tests/site/site-shell-css.test.ts node 1 / CI 1 jsdom
- apps/timer-web/test/session-actions-fit.test.ts node 2 / CI 2 jsdom
- apps/timer-web/test/site-footer-fits-viewport.test.ts node 2 / CI 2 jsdom
- apps/timer-web/test/sync/sync-url.test.ts node 6 / CI 6 jsdom
- apps/timer-web/test/ui/display-css.test.ts node 38 / CI 38 jsdom
- apps/timer-web/test/ui/mini-css.test.ts node 21 / CI 21 jsdom
- apps/timer-web/test/ui/room-url.test.ts node 6 / CI 6 jsdom
- apps/track-web/tests/site-footer-placement.test.ts node 3 / CI 3 jsdom
- packages/web-kit/tests/indexed-db.test.ts node 12 / CI 12 jsdom
