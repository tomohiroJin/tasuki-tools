import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { HUB_PORT } from '@tasuki/dev-hub-redirect';

// LP はルート（/）を占める玄関（S4 / #19）。各ツールはサブパスへ移した。
// base は Caddy 断片（90-landing.conf）と app.env の PUBLIC_PATH と揃っていること。
export default defineConfig({
  base: '/',
  plugins: [react()],
  server: {
    // 既定ポートを明示する。画面のアプリを同時に起動するため、既定（5173）のままだと
    // 取り合いになって毎回別のポートに逃げ、起動手順を書けなくなる。
    // 値は @tasuki/dev-hub-redirect の HUB_PORT と共有する（timer / poker / topic / roulette / agenda / checkin / track / vote / dice / amida / memo の
    // dev-only リダイレクト先と同じ値を 2 箇所に書くと食い違うため）。
    port: HUB_PORT,
    // 全インターフェース(IPv4含む)で待受。コンテナ/WSL からホスト側ブラウザへ
    // ポートフォワードできるようにする（既定の localhost だと IPv6 [::1] のみで掴めない）。
    // dev スクリプトの --host と二重指定にならないよう、設定はここに一本化する。
    host: true,
    // WSL の Windows マウントでは FS イベントが届かないためポーリング監視にする
    watch: { usePolling: true, interval: 300 },
    proxy: {
      // 開発時、LP は本番の Caddy と同じ「玄関」の役割を担う。
      //
      // これが無いと、LP の札（/timer/ ・ /poker/ ・ /topic/ ・ /roulette/ ・ /agenda/ ・ /checkin/ ・ /track/ ・ /vote/ ・ /amida/ ・ /memo/ を指す。/dice/ は札に載せないが、開く先として同じ転送が要る）をクリックしても
      // Vite の SPA フォールバックが LP 自身の index.html を 200 で返すため、
      // LP が再描画されるだけで移動できない（エラーにならないので気づきにくい）。
      //
      // 各ツールの dev サーバーへそのまま転送する。ws: true は各ツールの Vite
      // 自身の HMR ソケット用（同期の WS ではない —— 同期は `?tool=` で宣言し、
      // 下の `/ws` を通る。#95 S5c）。
      // ハブ（選択画面）の WS。本番は Caddy の `/ws` 断片が同じことをする（#95 S5a）。
      // **これが無いと dev で繋がらない** —— LP の SPA フォールバックが index.html を
      // 200 で返すので、WebSocket にならずエラーにもならない（静かに壊れる）。
      '/ws': { target: 'ws://127.0.0.1:8787', changeOrigin: true, ws: true },
      '/timer': { target: 'http://127.0.0.1:5173', changeOrigin: true, ws: true },
      '/poker': { target: 'http://127.0.0.1:5174', changeOrigin: true, ws: true },
      '/topic': { target: 'http://127.0.0.1:5176', changeOrigin: true, ws: true },
      '/roulette': { target: 'http://127.0.0.1:5177', changeOrigin: true, ws: true },
      '/agenda': { target: 'http://127.0.0.1:5178', changeOrigin: true, ws: true },
      '/checkin': { target: 'http://127.0.0.1:5179', changeOrigin: true, ws: true },
      '/track': { target: 'http://127.0.0.1:5180', changeOrigin: true, ws: true },
      '/dice': { target: 'http://127.0.0.1:5181', changeOrigin: true, ws: true },
      '/vote': { target: 'http://127.0.0.1:5182', changeOrigin: true, ws: true },
      '/amida': { target: 'http://127.0.0.1:5183', changeOrigin: true, ws: true },
      '/memo': { target: 'http://127.0.0.1:5184', changeOrigin: true, ws: true },
    },
  },
});
