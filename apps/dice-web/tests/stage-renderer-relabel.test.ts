// @vitest-environment jsdom
/**
 * 描画器（主スレッドと Worker が同じものを使う）が、止まった盤の字の差し替えを描くこと。
 * three の `WebGLRenderer`・`PMREMGenerator` だけを偽物にして、描かれた場面の材質を読む。
 */
import { Mesh, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createDiceRenderer } from '../src/stage/dice-renderer';
import type { TrayLabels } from '../src/stage/face-labels';
import { settingsOf } from '../src/stage/quality-settings';
import { physicalDiceOf } from '../src/stage/simulate';
import type { StageTokens } from '../src/stage/stage-colors';
import type { DieBuild, TrayDraw } from '../src/stage/stage-scene';

const rendered = vi.hoisted(() => [] as unknown[]);

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    autoClear = true;
    shadowMap = { enabled: false };
    setClearColor(): void {}
    setPixelRatio(): void {}
    setSize(): void {}
    setScissorTest(): void {}
    setScissor(): void {}
    setViewport(): void {}
    clear(): void {}
    render(scene: unknown): void {
      rendered.push(scene);
    }
    dispose(): void {}
    forceContextLoss(): void {}
  }
  class FakePmrem {
    fromScene() {
      return { texture: new actual.Texture(), dispose: vi.fn() };
    }
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePmrem };
});

const color = { css: '#112233', value: 0x112233 };
const tokens: StageTokens = {
  floor: color,
  wall: color,
  ink: color,
  outline: color,
  dice: { ruby: color, sapphire: color, emerald: color, amethyst: color, amber: color, clear: color },
  fontDisplay: 'serif',
  fontBody: 'serif',
};

const dice = [{ sides: 6 as const, color: 'ruby' as const }];
const labels: TrayLabels = { kind: 'labels', perDie: [['1', '2', '3', '4', '5', '6'].map((text) => ({ text, underline: false }))] };

function frame(trayLabels: TrayLabels, atlas: Texture): TrayDraw {
  const build: DieBuild = { physical: physicalDiceOf(dice), colors: ['ruby'], labels: trayLabels, atlasFor: () => atlas };
  return { key: 'r1', slot: 0, board: { width: 16, depth: 12 }, build, pose: new Float32Array([0, 1, 0, 0, 0, 0, 1]) };
}

/** 最後に描いた場面の、ダイスの平らな面の地図 */
function mapsOfLastScene(): (Texture | null)[] {
  const scene = rendered.at(-1) as { traverse(visit: (object: unknown) => void): void };
  const maps: (Texture | null)[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh && Array.isArray(object.material)) maps.push((object.material[0] as MeshStandardMaterial).map);
  });
  return maps;
}

describe('描画器', () => {
  it('Given 数字なしで描いた盤 / When 同じ鍵を数字つきの組み立てで描く / Then 描く場面に数字が貼られ、姿も当たる', () => {
    // Given
    const canvas = document.createElement('canvas');
    const renderer = createDiceRenderer(canvas, settingsOf({ material: 'standard', lite: false }), tokens, vi.fn())!;
    const rects = [{ slot: 0 as const, x: 0, y: 0, width: 100, height: 100 }];
    const atlas = new Texture();
    renderer.draw([frame({ kind: 'none' }, atlas)], rects);
    expect(mapsOfLastScene()).toEqual([null]);

    // When
    renderer.draw([frame(labels, atlas)], rects);

    // Then
    expect(mapsOfLastScene()).toEqual([atlas]);
  });

  it('Given 数字つきで描いた盤 / When 字だけが替わった組み立て（表記の切り替え。#914）で描く / Then 新しい格子を貼り直す。同じ字なら貼り直さない', () => {
    const renderer = createDiceRenderer(document.createElement('canvas'), settingsOf({ material: 'standard', lite: false }), tokens, vi.fn())!;
    const rects = [{ slot: 0 as const, x: 0, y: 0, width: 100, height: 100 }];
    const digits = new Texture();
    const kanji = new Texture();
    const kanjiLabels: TrayLabels = { kind: 'labels', perDie: [['一', '二', '三', '四', '五', '六'].map((text) => ({ text, underline: false }))] };
    renderer.draw([frame(labels, digits)], rects);

    renderer.draw([frame(kanjiLabels, kanji)], rects);
    expect(mapsOfLastScene()).toEqual([kanji]);

    renderer.draw([frame(structuredClone(kanjiLabels), digits)], rects);
    expect(mapsOfLastScene()).toEqual([kanji]);
  });
});
