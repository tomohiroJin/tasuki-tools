import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { hubRedirectPlugin } from '@tasuki/dev-hub-redirect';

// サブパス /dice/ 配信（#725）。公開パスは `deploy/dice/app.env` の PUBLIC_PATH・`deploy/dice/caddy/85-dice.conf`・
// `apps/landing/vite.config.ts` の dev 転送（`/dice`）・e2e の公開パスと揃える（1 つでも取り残すと白画面か 404）。
// ダイスは玄関の `TOOLS`（`apps/landing/src/tools.ts`）には載らないので、そちらとは揃えない。
export default defineConfig({
  base: '/dice/',
  // hubRedirectPlugin: :5181 を直接開いたときの無限リロード対策（dev のみ・詳細は
  // @tasuki/dev-hub-redirect）。ルームコードを伴わない URL は `/` へ送り返すが、
  // :5181 では `/` がこのサーバー自身なので、`/` を玄関（:5175）へ送って断つ。
  plugins: [react(), hubRedirectPlugin()],
  // 3D の舞台の Worker（ADR 0044）は、モジュールの Worker として束ねる（既定の iife だと、動的 import を持つ束が作れない）。
  // 束は同じ配信元の `/dice/assets/` に出る（CSP は変えない）
  worker: { format: 'es' },
  server: {
    // 既定ポートを明示する。画面のアプリを同時に起動するため、既定のままだと取り合いになる。
    port: 5181,
    // 全インターフェースで待受（コンテナ/WSL からホスト側ブラウザへ転送するため）。
    host: true,
    // WSL の Windows マウントでは FS イベントが届かないためポーリング監視にする
    watch: { usePolling: true, interval: 300 },
    proxy: {
      // 本番と同じ `/ws` で繋ぐ。ツールの宣言はクエリ（`?tool=dice`）が持つ。
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
    },
  },
});
