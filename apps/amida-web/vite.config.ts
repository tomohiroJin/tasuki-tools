import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { hubRedirectPlugin } from '@tasuki/dev-hub-redirect';

// サブパス /amida/ 配信（#735）。公開パスは `deploy/amida/app.env` の PUBLIC_PATH・`deploy/amida/caddy/87-amida.conf`・
// `apps/landing/vite.config.ts` の dev 転送（`/amida`）・玄関の `TOOLS` の href・e2e の公開パスと揃える
// （1 つでも取り残すと白画面か 404）。
export default defineConfig({
  base: '/amida/',
  // hubRedirectPlugin: :5182 を直接開いたときの無限リロード対策（dev のみ・詳細は
  // @tasuki/dev-hub-redirect）。ルームコードを伴わない URL は `/` へ送り返すが、
  // :5182 では `/` がこのサーバー自身なので、`/` を玄関（:5175）へ送って断つ。
  plugins: [react(), hubRedirectPlugin()],
  server: {
    // 既定ポートを明示する。画面のアプリを同時に起動するため、既定のままだと取り合いになる。
    port: 5182,
    // 全インターフェースで待受（コンテナ/WSL からホスト側ブラウザへ転送するため）。
    host: true,
    // WSL の Windows マウントでは FS イベントが届かないためポーリング監視にする
    watch: { usePolling: true, interval: 300 },
    proxy: {
      // 本番と同じ `/ws` で繋ぐ。ツールの宣言はクエリ（`?tool=amida`）が持つ。
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
    },
  },
});
