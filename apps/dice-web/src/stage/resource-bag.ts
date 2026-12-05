/**
 * GPU の資源の袋（#725 3D の Task 6）。`dispose()` を持つもの（形・材質・テクスチャ・描画の的・描画器）を集め、解くときに全部呼ぶ。
 * 純粋（何にも触れない）。解くのは 1 度だけで、2 度目は何も呼ばない。解いた後に足したものは、その場で解く（取り残さない）。
 */
export interface Disposable {
  dispose(): void;
}

export interface ResourceBag {
  /** 袋へ入れる（入れたものをそのまま返す）。解いた後の袋へ入れたら、その場で解く */
  add<T extends Disposable>(resource: T): T;
  /** 入れたものを全部解く。2 度目は何も呼ばない */
  disposeAll(): void;
  readonly size: number;
}

export function createResourceBag(): ResourceBag {
  const items: Disposable[] = [];
  let disposed = false;
  return {
    add<T extends Disposable>(resource: T): T {
      if (disposed) resource.dispose();
      else items.push(resource);
      return resource;
    },
    disposeAll(): void {
      if (disposed) return;
      disposed = true;
      // 1 つが投げても、残りは解く
      const failures: unknown[] = [];
      for (const item of items.splice(0).reverse()) {
        try {
          item.dispose();
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length > 0) throw failures[0];
    },
    get size(): number {
      return items.length;
    },
  };
}
