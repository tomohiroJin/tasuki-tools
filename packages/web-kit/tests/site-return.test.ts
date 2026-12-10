/**
 * 説明のページから元のルームへ戻る先の引数（`?back=`）の読み書き（#763）。
 *
 * 戻る先は同じオリジンの経路（`/…`）だけ。外のサイトへ飛ばす形（オープンリダイレクト）は、読む側で必ず落とす。
 */
import { describe, expect, it } from 'vitest';
import { SITE_BACK_PARAM, parseReturnTo, returnTargetOf, withReturnTo } from '../src/room/site-pages.js';

const query = (from: string): string => `?${SITE_BACK_PARAM}=${encodeURIComponent(from)}`;

describe('parseReturnTo', () => {
  it.each([
    ['/?room=ABC123', '/?room=ABC123'],
    ['/poker/?room=ABC123', '/poker/?room=ABC123'],
    ['/dice/?room=Z9', '/dice/?room=Z9'],
  ])('Given %s / When 読む / Then 同じオリジンの経路としてそのまま返る', (from, expected) => {
    expect(parseReturnTo(query(from))).toBe(expected);
  });

  it.each([
    ['https://evil.example/'],
    ['http://evil.example/'],
    ['//evil.example/'],
    ['///evil.example/'],
    ['/\\evil.example/'],
    ['\\evil.example'],
    ['\\\\evil.example'],
    ['/%5Cevil.example/'],
    ['/%5cevil.example/'],
    ['javascript:alert(1)'],
    ['data:text/html,x'],
    ['evil.example/'],
    ['poker/?room=A'],
    ['/\t/evil.example'],
    ['/\n/evil.example'],
    ['/%0d%0aSet-Cookie:x=1'],
    ['/%0A/evil.example'],
    ['/%7f'],
    ['/..//evil.example'],
    ['/./\\evil.example'],
    ['/a/..//evil.example'],
    [''],
    [' '],
    [' /poker/'],
  ])('Given 危ない・壊れた戻る先 %j / When 読む / Then null（トップのまま）', (from) => {
    expect(parseReturnTo(query(from))).toBeNull();
  });

  it('Given 引数が無い・空の search / When 読む / Then null', () => {
    expect(parseReturnTo('')).toBeNull();
    expect(parseReturnTo('?')).toBeNull();
    expect(parseReturnTo('?other=1')).toBeNull();
    expect(parseReturnTo(`?${SITE_BACK_PARAM}=`)).toBeNull();
  });

  it('Given 引数が 2 つある / When 読む / Then 最初の 1 つだけを見る', () => {
    expect(parseReturnTo(`?${SITE_BACK_PARAM}=%2Fa%2F&${SITE_BACK_PARAM}=https%3A%2F%2Fevil.example%2F`)).toBe('/a/');
  });

  it('Given 長すぎる戻る先 / When 読む / Then null（URL を膨らませない）', () => {
    expect(parseReturnTo(query(`/?room=${'A'.repeat(600)}`))).toBeNull();
  });
});

describe('withReturnTo', () => {
  it('Given ページの経路と戻る先 / When 付ける / Then 戻る先を符号化した ?back= が付き、読み直すと同じ', () => {
    const href = withReturnTo('/privacy/', '/poker/?room=ABC123');
    expect(href).toBe('/privacy/?back=%2Fpoker%2F%3Froom%3DABC123');
    expect(parseReturnTo(href.slice(href.indexOf('?')))).toBe('/poker/?room=ABC123');
  });
});

describe('returnTargetOf', () => {
  it('Given ルームの中（?room= がある）の場所 / When 戻る先を決める / Then 経路と引数をそのまま返す', () => {
    expect(returnTargetOf({ pathname: '/poker/', search: '?room=ABC123' })).toBe('/poker/?room=ABC123');
    expect(returnTargetOf({ pathname: '/', search: '?room=ABC123' })).toBe('/?room=ABC123');
  });

  it('Given ルームの外（?room= が無い・空）の場所 / When 戻る先を決める / Then null（トップへ戻る）', () => {
    expect(returnTargetOf({ pathname: '/', search: '' })).toBeNull();
    expect(returnTargetOf({ pathname: '/poker/', search: '' })).toBeNull();
    expect(returnTargetOf({ pathname: '/', search: '?room=' })).toBeNull();
    expect(returnTargetOf({ pathname: '/track/records/', search: '' })).toBeNull();
  });

  it('Given ルームの中だが説明のページ自身 / When 戻る先を決める / Then null（説明のページどうしを戻る先にしない）', () => {
    expect(returnTargetOf({ pathname: '/privacy/', search: '?room=ABC' })).toBeNull();
  });

  it('Given 戻る先として読めない場所 / When 戻る先を決める / Then null', () => {
    expect(returnTargetOf({ pathname: '//evil.example/', search: '?room=A' })).toBeNull();
  });
});
