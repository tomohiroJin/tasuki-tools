/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/rate-limit` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_910_919,
} from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 11,
    label: "IPv6 の /64 丸めを無効化（アドレス全体を鍵にする）",
    patch: "m11-ipv6-prefix-full-address.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/client-key.test.ts"],
    note:
      "攻撃者が /64 内で送信元アドレスを回すだけでレート制限を回避できる欠陥。" +
      "client-key.test.ts の「下位 64 ビットが違っても同じ鍵になる」が検出する" +
      "（実測確認済み。同義表記の丸めを固定する他のテストも複数連鎖して落ちる）。",
  },
  {
    id: 910,
    label: "IPv6 の `::` の展開で、欠けるグループ数を 8 から頭の数を引く代わりに足す（尻が切れる）",
    patch: "m910-ipv6-expand-missing-plus-head.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/client-key.test.ts"],
    note: RESERVED_910_919 + " " + "#521。IPv6 の `::` の展開（toGroups・expandIPv6Groups）の代表。頭が短く尻の長い射影（0:0::ffff:1.2.3.4）で尻が切れ、射影の IPv4 が v6 の鍵に落ちて、束ねる粒度が変わる。",
  },
  {
    id: 911,
    label: "転送ヘッダーの角括弧剥がしの先頭の錨 `^` を外す（途中の `[` まで剥がす）",
    patch: "m911-forwarded-bracket-strip-unanchored.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/client-key.test.ts"],
    note: RESERVED_910_919 + " " + "#521。転送ヘッダーからのアドレスの取り出し（normalizeClientAddress）の代表。不正な値（203.0.113.[7）が IP として通り、鍵になる。",
  },
  {
    id: 912,
    label: "転送ヘッダーのゾーン ID（`%eth0`）剥がしを無くす",
    patch: "m912-forwarded-zone-id-kept.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/client-key.test.ts"],
    note: RESERVED_910_919 + " " + "#521。転送ヘッダーからのアドレスの取り出しの代表。ゾーン ID つきの射影（::ffff:203.0.113.7%eth0）の IPv4 部が壊れ、同じクライアントが別の鍵になる。",
  },
  {
    id: 913,
    label: "ループバック判定の IPv4 の正規表現から先頭の錨 `^` を外す",
    patch: "m913-loopback-regex-head-anchor-dropped.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/server-env.test.ts"],
    note: RESERVED_910_919 + " " + "#521。ループバックの判定（IPV4_LOOPBACK）の代表。1127.0.0.1 のような外部の値がループバック扱いになり、本番の HOST 検査をすり抜ける。",
  },
  {
    id: 914,
    label: "ループバック判定の 100〜199 のオクテットの `\\d` を `\\D` にする",
    patch: "m914-loopback-regex-octet-digit-class.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/server-env.test.ts"],
    note: RESERVED_910_919 + " " + "#521。ループバックの判定のオクテットの範囲の代表。127.x.x.100〜199 が通らなくなり、正当な設定で本番が起動しなくなる（可用性）。",
  },
  {
    id: 915,
    label: "NODE_ENV の引用符の剥がしを「両側」から「片側でも」にする（&& を || に）",
    patch: "m915-node-env-one-sided-quote.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/server-env.test.ts"],
    note: RESERVED_910_919 + " " + "#521。NODE_ENV の引用符の正規化（normalizeNodeEnv）の代表。片側だけ引用符のある値の先頭と末尾が黙って削られて既知の値に化け、未知の値を throw で止める防御がすり抜ける。",
  },
  {
    id: 917,
    label: "refillPerSec の設定の検査を `<= 0` から `< 0` にする（0 を手前の検査で弾かない）",
    patch: "m917-refill-per-sec-zero-accepted-early.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/token-bucket.test.ts"],
    note: RESERVED_910_919 + " " + "#521。設定の検査（token-bucket.ts の refillPerSec・capacity）の代表。後段の refillFullMs の検査が同じ入力を投げるので throw の有無では見えず、文言（どの設定が悪いか）が別の設定のものにすり替わる。",
  },
  {
    id: 918,
    label: "掃除を始める件数の境目を `size > sweepThreshold` から `>=` にする",
    patch: "m918-sweep-threshold-inclusive.patch",
    pkg: "packages/rate-limit",
    tests: ["tests/token-bucket.test.ts"],
    note: RESERVED_910_919 + " " + "#521。掃除を始める境目の代表。しきい値ちょうどの件数で全走査が走り、掃除の頻度が設計（D4）からずれる。",
  },
];
