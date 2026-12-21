/**
 * 変異の ID の形（#802・ADR 0043）。
 *
 * - **既存の変異**: 数字の ID（`id: 1234`・パッチ `m1234-<名前>.patch`）。凍結する。{@link LEGACY_ID_CEILING} を超える数字は使えない
 * - **新しい変異**: 宣言に `id` を書かない。ID はパッチのファイル名から `.patch` を除いたもの
 *   （`<pkg の / を - に替えた名前>--<短い名前>`。例: `packages-room-core--seat-limit`）
 *
 * 並列の枝が別々の変異を足しても、ファイル名が違えば ID は違う。同じ名前を足したときは、同じパッチのファイル名が
 * 両方の枝で足されるので、git の衝突として見える（通しの連番では、別のファイルの同じ番号が衝突に見えなかった）。
 */

/** 数字の ID の最大（凍結。これより大きい数字は新しく使わない）。 */
export const LEGACY_ID_CEILING = 5701;

const NAME = "[a-z0-9]+(?:-[a-z0-9]+)*";
const PATCH_NAME = new RegExp(`^(${NAME})--(${NAME})\\.patch$`);
const ID_NAME = new RegExp(`^${NAME}--${NAME}$`);

/** 置き場（`pkg`）の名前。宣言のファイル名・パッチの接頭辞に使う（`/` を `-` に替える）。 */
export function pkgSlug(pkg) {
  return pkg.replaceAll("/", "-");
}

/**
 * 宣言に ID を決めて返す。数字の `id` はそのまま（凍結値以下だけ）、無ければパッチのファイル名から導く。
 * @throws {Error} 形に合わない宣言（呼び出し側の読み込みが落ちるので、足した人がその場で気づく）
 */
export function withMutationId(declaration) {
  const { id, patch, pkg } = declaration;
  if (id !== undefined) {
    if (!Number.isInteger(id) || id <= 0) throw new Error(`変異の数字の ID は正の整数です: ${id}`);
    if (id > LEGACY_ID_CEILING) {
      throw new Error(
        `変異の数字の ID は ${LEGACY_ID_CEILING} までです（${id}）。新しい変異は id を書かず、パッチを <pkg>--<短い名前>.patch にします`,
      );
    }
    return declaration;
  }
  const match = PATCH_NAME.exec(patch);
  if (!match) {
    throw new Error(
      `パッチ名が <pkg>--<短い名前>.patch の形（小文字・数字・ハイフン）ではありません: ${patch}`,
    );
  }
  if (match[1] !== pkgSlug(pkg)) {
    throw new Error(`パッチ名の接頭辞が pkg と合いません: ${patch}（${pkg} なら ${pkgSlug(pkg)}--）`);
  }
  return { ...declaration, id: patch.slice(0, -".patch".length) };
}

/** `--id` の値（カンマ区切り）を、数字は数・名前は文字列にして返す。 */
export function parseIdList(value) {
  const parts = value.split(",");
  return parts.map((p) => {
    if (/^[1-9]\d*$/.test(p)) return Number(p);
    if (ID_NAME.test(p)) return p;
    throw new Error(
      `--id は正の整数か <pkg>--<短い名前> をカンマで区切って書きます: ${value}`,
    );
  });
}
