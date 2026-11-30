/**
 * ESLint 設定（flat config・ワークスペース共通）
 *
 * ワークスペースの各パッケージ（apps・packages・e2e）で 1 つの設定を共有する。各パッケージの lint スクリプトは
 * `eslint src tests` のように自分のソースとテストの置き場を渡し（渡す場所の正本は各 package.json の `lint`。
 * `packages/ui` の lint だけは stylelint）、ここのルールが適用される。ESLint 9 以降は flat config が既定で、
 * `--ext` フラグは廃止されているため、対象拡張子は files パターンで指定する。
 *
 * **型情報を要求するルール（typescript-eslint の typeChecked 系）は有効にしていない。**
 * 型の誤りは `pnpm typecheck`（tsc --noEmit）が既に全ファイルを検査しており、
 * lint 側で二重に型情報を読むとワークスペース全体の実行時間が数倍になる。
 * lint はここでは「型では拾えない書き方の問題」に絞る。
 */

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  {
    // ビルド成果物と依存は検査しない。
    ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**"],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // 未使用の識別子は削除する（未使用のインポートも含む）。
      // ただし `_` 始まりは「意図的に受け取るが使わない」の合図として許す
      // （分割代入で特定キーを除外する定型、catch の握り潰し等）。
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      // `any` は禁止。unknown + 型ガードへ寄せる。
      // 導入時点で src・test とも 0 件だったため、警告ではなく error で固定する
      // （警告は exit code に影響せず「通った」の実質を失わせる）。
      "@typescript-eslint/no-explicit-any": "error",
      // var 禁止・const 優先。
      "no-var": "error",
      // ignoreReadBeforeAssign: 宣言と初回代入の間で読まれる変数は const にできない。
      // server.ts の wsAdapter がこれで、broadcaster のクロージャが代入前に参照する
      // （相互参照のための前方宣言）。const に直すと初期化順で壊れる。
      "prefer-const": ["error", { ignoreReadBeforeAssign: true }],
    },
  },

  {
    // React はブラウザ側だけ。フックの依存配列の誤りは実行時バグに直結するため error。
    //
    // **アプリ名に依存しないパターンにすること。** 特定名（apps/web/src/**）に固定
    // していたせいで、S1-a の移設（apps/web → apps/timer-web）で何にもマッチしなく
    // なり、下の 2 ルールが静かに無効化された。次に apps/*-web/src/** へ直したが、
    // それも S3 で apps/landing を足した瞬間に同じ穴が開いた。
    //
    // そこで**全アプリと共有パッケージのソース**を対象にする。この 2 ルールはフック呼び出しが
    // 無いファイルでは何も報告しないので、React を使わない sync 側に当たっても
    // 無害。#269 で invite-ui に移したフックも、移設前と同じ検査を受ける。
    files: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      // 依存配列の漏れは実行時バグに直結するので error にする。警告のままだと
      // exit code 0 のままとなり、lint が通ったことが何も保証しなくなる。
      // 意図的に依存を省く箇所は個別に eslint-disable-next-line で理由を書くこと。
      "react-hooks/exhaustive-deps": "error",
    },
  },

  {
    // テストは `!` や重複定義など、本番コードでは避ける書き方を意図的に使う。
    // timer は test/、poker は tests/ と単複が揃っていないため両方に効かせる。
    files: [
      "**/test/**/*.{ts,tsx}",
      "**/tests/**/*.{ts,tsx}",
      "**/*.test.{ts,tsx}",
    ],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },

  {
    // **packages の相対 import は `.js` を付ける**（#365）。packages は同じ指定子を
    // TypeScript（`moduleResolution: "Bundler"`）・vitest・bun のどれでも解決させるため、
    // 出力のファイル名（`.js`）で書くのが既定である。かつては poker-core・markdown・room-core の
    // 33 か所だけが拡張子を省いていて、書き方が 2 通りあった。apps は対象にしない
    // （Vite の web と同期サーバーで決まりが別。#365 の範囲の外）。
    files: ["packages/*/src/**/*.{ts,tsx}", "packages/*/test/**/*.{ts,tsx}", "packages/*/tests/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...[
          "ImportDeclaration",
          "ExportNamedDeclaration",
          "ExportAllDeclaration",
          "ImportExpression",
        ].map((node) => ({
          selector: `${node}[source.value=/^\\.\\.?\\//]:not([source.value=/\\.(js|json|css)$/])`,
          message: "packages の相対 import には `.js` を付けてください（例: './deck.js'）。#365",
        })),
      ],
    },
  },
);
