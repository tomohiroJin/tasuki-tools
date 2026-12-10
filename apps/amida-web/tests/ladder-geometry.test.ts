import { describe, expect, it } from 'vitest';
import { buildRungs, drawPermutation, trace, type RandomSource } from '@tasuki/amida-core';
import { CARD_GAP, COLUMN_MAX, COLUMN_MIN, FOLDED_FOOT, GLYPH, RAIL_MIN, RAIL_V_CAP, RAIL_V_MIN, ROW_MIN, RUNG_GAP_MIN, layoutBoard, orientationFor, rungLevel, scrollTarget, toPoint, traceLine, verticalLength } from '../src/ladder/geometry';

/** 決まった並びを返す乱数（amida-core の RandomSource の形） */
function seeded(seed: number): RandomSource {
  let state = seed;
  return {
    randomInt: (maxExclusive) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % maxExclusive;
    },
  };
}

/**
 * @requirements #735 設計 §4.4（たどった結果は、組んだ横線をたどった結果と一致する）・#764（道は実際の横線どおりに曲がる）
 */
describe('盤のたどる線', () => {
  it('Given いろいろな列の数と並べ替え / When 全部の列をたどる / Then 着く列は amida-core の trace と一致し、全員の行き先が重ならない（置換になる）', () => {
    for (const lineCount of [2, 3, 5, 8, 13, 30]) {
      for (let seed = 1; seed <= 5; seed++) {
        const random = seeded(seed * 31 + lineCount);
        const permutation = drawPermutation(lineCount, random)._unsafeUnwrap();
        const ladder = buildRungs(permutation, random)._unsafeUnwrap();
        const expected = trace(ladder.rungs, ladder.rows, lineCount);
        const ends = Array.from({ length: lineCount }, (_, start) => traceLine(ladder.rungs, ladder.rows, lineCount, start).end);
        expect(ends).toEqual(expected);
        expect(ends).toEqual(permutation);
        expect(new Set(ends).size).toBe(lineCount);
      }
    }
  });

  it('Given いろいろな横線 / When 道の曲がり角を見る / Then 曲がるのは実際の横線の上だけで、渡るのは隣り合う縦線・段は上から下へ進む', () => {
    for (const lineCount of [2, 5, 10, 30]) {
      const random = seeded(lineCount * 7);
      const ladder = buildRungs(drawPermutation(lineCount, random)._unsafeUnwrap(), random)._unsafeUnwrap();
      for (let start = 0; start < lineCount; start++) {
        const { points } = traceLine(ladder.rungs, ladder.rows, lineCount, start);
        let lastLevel = -1;
        for (let i = 1; i < points.length; i++) {
          const [fromColumn, fromLevel] = points[i - 1]!;
          const [toColumn, toLevel] = points[i]!;
          expect(toLevel).toBeGreaterThanOrEqual(lastLevel);
          lastLevel = toLevel;
          if (toColumn !== fromColumn) {
            // 横に渡る: 同じ高さで、隣り合う縦線。その高さにその横線がある
            expect(toLevel).toBe(fromLevel);
            expect(Math.abs(toColumn - fromColumn)).toBe(1);
            const left = Math.min(toColumn, fromColumn);
            expect(ladder.rungs.some((r) => r.left === left && rungLevel(r) === toLevel)).toBe(true);
          }
        }
      }
    }
  });

  it('Given 同じ段の横線 / When 高さを見る / Then 縦線を共有する横線は同じ高さにならず、横線の高さは段の帯の中に収まる', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const random = seeded(seed);
      const ladder = buildRungs(drawPermutation(12, random)._unsafeUnwrap(), random)._unsafeUnwrap();
      for (const a of ladder.rungs) {
        expect(Math.abs(rungLevel(a) - (a.row + 1))).toBeLessThanOrEqual(0.25);
        for (const b of ladder.rungs) {
          if (a === b || a.row !== b.row) continue;
          // 同じ段の 2 本は縦線を共有しない
          expect(Math.abs(a.left - b.left)).toBeGreaterThan(1);
        }
      }
    }
  });
});

describe('段が多い縦の盤の縦線（9 回目の直し）', () => {
  it('Given 8 段の縦の盤 / When 縦線が段の間隔の下限（8px × 段数・上限 RAIL_V_CAP）に足りない高さ / Then 横倒しへ落ち、足りる高さでは縦の盤のまま縦線が足りる', () => {
    const rows = 8;
    const need = Math.max(RAIL_V_MIN, Math.min(RAIL_V_CAP, RUNG_GAP_MIN * (rows + 1)));
    for (const height of [260, 300, 340, 380, 420, 480, 560]) {
      const board = layoutBoard({ width: 740, height, count: 8, scale: 1, headLength: 60, footLength: 60, rows });
      if (board.orient === 'v') expect(board.railTo - board.railFrom, `h=${height}`).toBeGreaterThanOrEqual(need);
    }
    // 縦線が 48px より少し長いだけ（札の帯を取って約 51px）の高さでは、段の数を知らなければ縦の盤・8 段と分かれば横倒し（高さ 318px）
    const unknown = layoutBoard({ width: 740, height: 318, count: 8, scale: 1, headLength: 60, footLength: 60 });
    expect(unknown.orient).toBe('v');
    expect(unknown.railTo - unknown.railFrom).toBeGreaterThanOrEqual(RAIL_V_MIN);
    expect(unknown.railTo - unknown.railFrom).toBeLessThan(need);
    expect(layoutBoard({ width: 740, height: 318, count: 8, scale: 1, headLength: 60, footLength: 60, rows }).orient).toBe('h');
  });
});

describe('盤の向きは 1 回のくじの中で段によらず同じ（10 回目の直し）', () => {
  // 実測した舞台（E2E・字 100%）: 1366x768・1280x800・1024x768・1920x1080・768x1024・390x844 の盤を置ける大きさ
  const STAGES = [
    { name: '1920x1080', width: 1402, height: 684 },
    { name: '1366x768', width: 1232, height: 372 },
    { name: '1280x800', width: 1146, height: 404 },
    { name: '1024x768', width: 904, height: 373 },
    { name: '768x1024', width: 669, height: 632 },
    { name: '390x844', width: 320, height: 448 },
  ] as const;
  const COUNTS = [2, 3, 4, 6, 8, 10, 12, 14, 16, 20, 24, 30];
  const ROWS = [3, 8, 18, 30, 54, 118];

  it('Given 選ぶ段（行き先が伏せた札）と結果の段（行き先の字が長い）/ When 同じ舞台・同じ段の数で盤を決める / Then どの舞台・列・文字の大きさでも向きが同じ', () => {
    for (const stage of STAGES) {
      for (const count of COUNTS) {
        for (const scale of [1, 1.25, 2]) {
          for (const rows of ROWS) {
            const input = { width: stage.width, height: stage.height, count, scale, headLength: 93, rows };
            const picking = layoutBoard({ ...input, footLength: verticalLength('？') });
            const result = layoutBoard({ ...input, footLength: verticalLength('朝会の進行 12') });
            const longest = layoutBoard({ ...input, footLength: 40 * 15.5 });
            expect(result.orient, `${stage.name} n=${count} s=${scale} rows=${rows}`).toBe(picking.orient);
            expect(longest.orient, `${stage.name} n=${count} s=${scale} rows=${rows} 最長`).toBe(picking.orient);
            // 縦の盤なら、どの段でも縦線が下限を割らない
            if (picking.orient === 'v') {
              const need = Math.max(RAIL_V_MIN, Math.min(RAIL_V_CAP, RUNG_GAP_MIN * (rows + 1)));
              for (const board of [picking, result, longest]) expect(board.railTo - board.railFrom, `${stage.name} n=${count} s=${scale} rows=${rows}`).toBeGreaterThanOrEqual(need);
            }
          }
        }
      }
    }
  });

  it('Given 舞台の高さを 1px ずつ変える（縦線の下限の境目を必ず通る）/ When 行き先の字が伏せた札・7 字・40 字 / Then どの高さでも向きが同じ', () => {
    for (const count of [8, 12, 16]) {
      for (const rows of [3, 8, 30]) {
        for (let height = 200; height <= 700; height += 1) {
          const input = { width: 1146, height, count, scale: 1, headLength: 93, rows };
          const picking = layoutBoard({ ...input, footLength: verticalLength('？') });
          for (const footLength of [verticalLength('朝会の進行 12'), 40 * 15.5]) {
            expect(layoutBoard({ ...input, footLength }).orient, `h=${height} n=${count} rows=${rows} foot=${footLength}`).toBe(picking.orient);
          }
        }
      }
    }
  });

  it('Given 普段のノートの大きさ（1024x768・1280x800・1366x768）/ When 列が 47px 取れる 10〜24 列・段が 30〜118 / Then 縦の盤（横倒しにして縦に送らせない）', () => {
    const notebooks = STAGES.filter((stage) => ['1366x768', '1280x800', '1024x768'].includes(stage.name));
    for (const stage of notebooks) {
      for (const count of [10, 12, 14, 16, 19, 20, 24]) {
        if (stage.width / count < COLUMN_MIN) continue; // 列が取れない幅は、向きの規則どおり横倒し
        for (const rows of [30, 54, 118]) {
          for (const headLength of [31, 93, 200]) {
            const board = layoutBoard({ width: stage.width, height: stage.height, count, scale: 1, headLength, footLength: verticalLength('朝会の進行 12'), rows });
            expect(board.orient, `${stage.name} n=${count} rows=${rows} head=${headLength}`).toBe('v');
          }
        }
      }
    }
  });

  it('Given 段の数と縦線 / When 定数 / Then 横線の間隔の下限は 8px・縦線の下限の上限は 54px（ノートの舞台 372px の札の帯を取った残り）', () => {
    expect(RUNG_GAP_MIN).toBe(8);
    expect(RAIL_V_CAP).toBe(54);
  });
});

describe('低い舞台での盤（8 回目の直し）', () => {
  it('Given 低い舞台（高さ 160〜360）× 列 8〜30・字 100%/125%/200% / When 盤を決める / Then 縦の盤なら縦線が上から下へ 48px 以上・札が縦線に重ならない（収まらなければ横倒し）', () => {
    for (const height of [160, 200, 240, 270, 300, 360]) {
      for (const count of [8, 10, 20, 30]) {
        for (const scale of [1, 1.25, 2]) {
          for (const width of [358, 700, 1200]) {
            const board = layoutBoard({ width, height, count, scale, headLength: 60, footLength: 60 });
            if (board.orient === 'v') {
              expect(board.railTo - board.railFrom, `${width}x${height} n=${count} s=${scale}`).toBeGreaterThanOrEqual(RAIL_V_MIN);
              expect(board.head + 10).toBeLessThanOrEqual(board.railFrom);
              expect(board.railTo + board.foot + 10).toBeLessThanOrEqual(board.height);
            }
          }
        }
      }
    }
  });

  it('Given 舞台の高さが足りない縦の盤 / When 盤を決める / Then 横倒しへ落とす', () => {
    expect(layoutBoard({ width: 1200, height: 200, count: 30, scale: 1, headLength: 60, footLength: 60 }).orient).toBe('h');
    expect(layoutBoard({ width: 1200, height: 600, count: 8, scale: 1 }).orient).toBe('v');
  });
});

describe('盤の向きと大きさ', () => {
  it('Given 舞台の幅と列の数 / When 向きを決める / Then 列が 47px 取れれば縦・取れなければ横倒し（字の大きさに合わせる）', () => {
    expect(orientationFor(470, 10, 1)).toBe('v');
    expect(orientationFor(469, 10, 1)).toBe('h');
    // 文字 200%: 札の最小も 2 倍
    expect(orientationFor(470, 10, 2)).toBe('h');
    expect(orientationFor(940, 10, 2)).toBe('v');
    expect(COLUMN_MIN).toBe(47);
  });

  it('Given 縦の盤 / When 2 列と 30 列 / Then 列の間は上限（220px）で止まり中央に寄る・30 列は幅いっぱいに収まる', () => {
    const two = layoutBoard({ width: 1200, height: 384, count: 2, scale: 1 });
    expect(two.orient).toBe('v');
    expect(two.colSize).toBe(COLUMN_MAX);
    // 2 列の盤は中央（左右の余りが等しい）
    expect(two.colPos(0) - two.colSize / 2).toBeCloseTo(1200 - (two.colPos(1) + two.colSize / 2), 5);
    const thirty = layoutBoard({ width: 1432, height: 664, count: 30, scale: 1 });
    expect(thirty.orient).toBe('v');
    expect(thirty.colPos(29) + thirty.colSize / 2).toBeLessThanOrEqual(1432 + 0.001);
    expect(thirty.colSize).toBeGreaterThanOrEqual(44);
  });

  it('Given 列の幅 / When 100px 未満 / Then 名前と行き先を縦書きにする（narrow）。100px 以上なら横書き', () => {
    expect(layoutBoard({ width: 1500, height: 384, count: 30, scale: 1 }).narrow).toBe(true);
    expect(layoutBoard({ width: 1200, height: 384, count: 5, scale: 1 }).narrow).toBe(false);
  });

  it('Given 狭い幅 / When 10 列・30 列 / Then 横倒しで行は 48px 以上・横には収まり、盤が舞台より高いときは縦に送る', () => {
    const ten = layoutBoard({ width: 358, height: 320, count: 10, scale: 1 });
    expect(ten.orient).toBe('h');
    expect(ten.colSize).toBeGreaterThanOrEqual(ROW_MIN);
    expect(ten.width).toBe(358);
    expect(ten.height).toBeGreaterThanOrEqual(320);
    const thirty = layoutBoard({ width: 358, height: 320, count: 30, scale: 1 });
    expect(thirty.height).toBe(30 * thirty.colSize);
    expect(thirty.railTo).toBeGreaterThan(thirty.railFrom);
  });

  it('Given 横倒しの盤 / When 道の始まりと終わりへ送る / Then 両方が入るなら両方が見える位置・縦の盤は送らない', () => {
    const board = layoutBoard({ width: 358, height: 320, count: 30, scale: 1 });
    const viewport = 320;
    const top = scrollTarget(board, viewport, 20, 24);
    expect(top).toBeGreaterThanOrEqual(0);
    for (const column of [20, 24]) {
      const y = board.colPos(column);
      expect(y - board.colSize / 2).toBeGreaterThanOrEqual(top);
      expect(y + board.colSize / 2).toBeLessThanOrEqual(top + viewport);
    }
    expect(scrollTarget(layoutBoard({ width: 1200, height: 384, count: 10, scale: 1 }), 384, 0, 9)).toBe(0);
  });

  it('Given 横倒しの 30 列で両端が入らない / When 始まりと終わりのどの組でも送る / Then 終わり（◆）の行が必ず見える範囲に入り、始まりは入る限り近づける（行 48px・表示 320px）', () => {
    // 行を 48px に固定する（舞台 320px の中に 6 行ちょっとしか入らない）
    const board = layoutBoard({ width: 358, height: 320, count: 30, scale: 1 });
    expect(board.colSize).toBe(48);
    const viewport = 320;
    const max = board.height - viewport;
    const cases: readonly (readonly [start: number, end: number])[] = [
      [11, 28],
      [28, 11],
      [0, 29],
      [29, 0],
      [12, 29],
      [29, 12],
      [3, 15],
      [15, 3],
    ];
    for (const [start, end] of cases) {
      const top = scrollTarget(board, viewport, start, end);
      expect(top, `${start}→${end}`).toBeGreaterThanOrEqual(0);
      expect(top, `${start}→${end}`).toBeLessThanOrEqual(max);
      // 終わりの行は全体が見える
      expect(board.colPos(end) - board.colSize / 2, `${start}→${end} の終わり（上端）`).toBeGreaterThanOrEqual(top - 0.001);
      expect(board.colPos(end) + board.colSize / 2, `${start}→${end} の終わり（下端）`).toBeLessThanOrEqual(top + viewport + 0.001);
    }
    // 離れすぎて両方は入らないとき、始まりが終わりの上にあれば上へ、下にあれば下へ寄せて、入る限り始まりに近づける
    const farUp = scrollTarget(board, viewport, 0, 29);
    expect(farUp).toBe(max);
    const farDown = scrollTarget(board, viewport, 29, 0);
    expect(farDown).toBe(0);
    // 始まりが入る距離なら、両方が見える
    const near = scrollTarget(board, viewport, 12, 17);
    for (const column of [12, 17]) {
      expect(board.colPos(column) - board.colSize / 2).toBeGreaterThanOrEqual(near - 0.001);
      expect(board.colPos(column) + board.colSize / 2).toBeLessThanOrEqual(near + viewport + 0.001);
    }
  });

  it('Given 横倒しの 30 列 / When 終わりが 13 列目から 30 列目（Codex のレビューの例）/ Then 始まりが終わりの上にあるとき、◆ を舞台の下端の内側へ置く', () => {
    const board = layoutBoard({ width: 358, height: 320, count: 30, scale: 1 });
    const viewport = 320;
    const top = scrollTarget(board, viewport, 12, 29);
    const endBottom = board.colPos(29) + board.colSize / 2;
    expect(endBottom).toBeLessThanOrEqual(top + viewport + 0.001);
    expect(board.colPos(29) - board.colSize / 2).toBeGreaterThanOrEqual(top - 0.001);
  });

  it('Given 横倒しで線の帯が足りない幅 / When 盤を組む / Then 行き先の札を畳み（44px）、線の帯は 96px 以上に保つ。足りる幅では畳まない', () => {
    const tight = layoutBoard({ width: 280, height: 500, count: 10, scale: 2 });
    expect(tight.orient).toBe('h');
    expect(tight.footFolded).toBe(true);
    expect(tight.foot).toBe(FOLDED_FOOT);
    expect(tight.railTo - tight.railFrom).toBeGreaterThanOrEqual(RAIL_MIN - 24);
    expect(tight.head + tight.foot + 24 + RAIL_MIN).toBeLessThanOrEqual(280.001);
    const roomy = layoutBoard({ width: 342, height: 500, count: 10, scale: 1 });
    expect(roomy.orient).toBe('h');
    expect(roomy.footFolded).toBe(false);
    expect(roomy.foot).toBeGreaterThan(FOLDED_FOOT);
  });

  it('Given 横倒しで畳んだ行き先の札 / When 盤を組む / Then 札そのもの（置き場から余白を引いた大きさ）が押せる大きさ 44px 以上になる', () => {
    for (const scale of [1, 2]) {
      for (const width of [225, 238, 270, 295, 320]) {
        const board = layoutBoard({ width, height: 600, count: 10, scale });
        if (board.footFolded) expect(board.foot - CARD_GAP, `幅 ${width}・字 ${scale * 100}%`).toBeGreaterThanOrEqual(44);
      }
    }
    expect(FOLDED_FOOT).toBe(44 + CARD_GAP);
  });

  it('Given 幅 225・字 200% の横倒し（幅 320 の端末で字を 2 倍） / When 盤を組む / Then 名前の札は先頭の 2 字と省略の印が見える幅を持ち、番号と印を畳む（tight）', () => {
    const board = layoutBoard({ width: 225, height: 600, count: 10, scale: 2 });
    expect(board.orient).toBe('h');
    expect(board.footFolded).toBe(true);
    // 名前の札の中身の幅（置き場の余白 3px・縁 3px × 2 を引く）に、字（`GLYPH` × 字の倍率）が 3 字分（先頭の 2 字と省略の「…」）入る
    expect(board.head - CARD_GAP - 6).toBeGreaterThanOrEqual(3 * GLYPH * 2 - 0.5);
    expect(board.tight).toBe(true);
    // 線の帯は足りる限り `RAIL_MIN`、足りなければ詰める（札の字を優先する）。ここでは 48px は残る
    const rail = board.railTo - board.railFrom;
    expect(rail).toBeGreaterThanOrEqual(48 - 24);
    expect(rail).toBeLessThan(RAIL_MIN);
    expect(board.head + board.foot + 24 + 48).toBeLessThanOrEqual(225.001);
    // 線の帯に余りがあれば、名前の札を広げて番号・「自分」の札・選んだ印も載せる（幅 380・字 100% は、線の帯を 96px 以上に保って名前の札を 131px まで広げる）
    const normal = layoutBoard({ width: 380, height: 600, count: 10, scale: 1 });
    expect(normal.tight).toBe(false);
    expect(normal.footFolded).toBe(false);
    expect(normal.head).toBeGreaterThanOrEqual(Math.ceil(3 * GLYPH + 76 + 9));
    expect(normal.width - normal.head - normal.foot - 24).toBeGreaterThanOrEqual(RAIL_MIN);
    // 幅 295・字 200%（幅 390 の端末）も、2 字が見える
    const mid = layoutBoard({ width: 295, height: 600, count: 10, scale: 2 });
    expect(mid.head - CARD_GAP - 6).toBeGreaterThanOrEqual(3 * GLYPH * 2 - 0.5);
  });

  it('Given 縦の盤の細い列 / When 最長の行き先が長い / Then 札を字の長さに合わせて高くする（数字の連なりは 1 字分）', () => {
    expect(verticalLength('朝会の進行 12')).toBe(verticalLength('朝会の進行 1'));
    expect(verticalLength('朝会')).toBeLessThan(verticalLength('朝会の進行'));
    const short = layoutBoard({ width: 1500, height: 700, count: 30, scale: 1, footLength: verticalLength('朝会') });
    const long = layoutBoard({ width: 1500, height: 700, count: 30, scale: 1, footLength: verticalLength('朝会の進行の打ち合わせ 30') });
    expect(short.narrow).toBe(true);
    expect(long.foot).toBeGreaterThan(short.foot);
    expect(long.foot).toBeGreaterThanOrEqual(verticalLength('朝会の進行の打ち合わせ 30'));
  });

  it('Given 縦と横倒し / When 点を座標へ写す / Then 縦は上から下・横倒しは左から右へ進む', () => {
    const v = layoutBoard({ width: 800, height: 400, count: 4, scale: 1 });
    expect(toPoint(v, 3, [1, 0])[1]).toBeLessThan(toPoint(v, 3, [1, 4])[1]);
    expect(toPoint(v, 3, [0, 1])[0]).toBeLessThan(toPoint(v, 3, [3, 1])[0]);
    const h = layoutBoard({ width: 300, height: 400, count: 10, scale: 1 });
    expect(toPoint(h, 3, [1, 0])[0]).toBeLessThan(toPoint(h, 3, [1, 4])[0]);
    expect(toPoint(h, 3, [0, 1])[1]).toBeLessThan(toPoint(h, 3, [3, 1])[1]);
  });
});
