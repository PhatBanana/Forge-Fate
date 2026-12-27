// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  copyFace, dropFace, faceSender, holdFace, hydrateFaces, isFace, loadFaces, miniKey, setFace, useFaces, withFaces,
} from './faces';
import type { Face } from './faces';
import { addPicture, MINI_HEAD, picturesIn, pictureOf } from './mapArt';
import { sweepArt } from './sweepArt';
import { read, resetForTests, webStorageAdapter } from './persist';
import type { PlayersBoard } from './playersView';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const jpeg = (body: string) => `data:image/jpeg;base64,${body}`;
const mini = (body: string) => MINI_HEAD + body;

beforeEach(() => {
  localStorage.clear();
  resetForTests(webStorageAdapter(localStorage));
});

describe('a face for a monster (§216)', () => {
  it('is kept for a kind, shared with a copy, and taken away again', () => {
    const { result } = renderHook(() => useFaces());
    expect(result.current('goblin')).toBeUndefined();
    act(() => setFace('goblin', jpeg('AAAA')));
    expect(result.current('goblin')).toBe(jpeg('AAAA'));
    act(() => copyFace('goblin', 'custom-boss'));
    act(() => copyFace('ogre', 'custom-ogre'));
    act(() => setFace('goblin', null));
    expect(result.current('goblin')).toBeUndefined();
    expect(result.current('custom-boss')).toBe(jpeg('AAAA'));
    expect(Object.keys(loadFaces())).toEqual(['custom-boss']);
  });

  it('is found by the kept table and the sweep like any other picture', async () => {
    setFace('goblin', jpeg('AAAA'));
    const id = loadFaces().goblin;
    expect(picturesIn(read('dnd-forge:faces:v1')!)).toEqual([id]);
    await sweepArt();
    expect(pictureOf(id)).toBe(jpeg('AAAA'));
    setFace('goblin', null);
    await sweepArt();
    expect(pictureOf(id)).toBeNull();
  });

  it('believes only a picture id', () => {
    const id = 'a1'.repeat(10);
    expect(hydrateFaces({ goblin: id, orc: '../roster', ogre: 5, imp: null })).toEqual({ goblin: id });
    expect(hydrateFaces(null)).toEqual({});
    expect(hydrateFaces('x')).toEqual({});
  });

  it('is kept beside a miniature, and they are copied and dropped together (§274)', () => {
    setFace('goblin', jpeg('AAAA'));
    setFace(miniKey('goblin'), mini('BBBB'));
    setFace(miniKey('ogre'), mini('CCCC'));
    copyFace('goblin', 'custom-boss');
    copyFace('ogre', 'custom-ogre');
    dropFace('goblin');
    expect(Object.keys(loadFaces()).sort()).toEqual(['custom-boss', 'mini:custom-boss', 'mini:custom-ogre', 'mini:ogre']);
    expect(pictureOf(loadFaces()['mini:custom-boss'])).toBe(mini('BBBB'));
  });

  it('comes back from the relay as a miniature, if it is one (§274)', () => {
    expect(addPicture('a', mini('BBBB'))).toBe(true);
    expect(pictureOf('a')).toBe(mini('BBBB'));
    expect(addPicture('b', mini('A'.repeat(600_000)))).toBe(false);
    expect(addPicture('c', mini('<svg>'))).toBe(false);
  });
});

describe('faces on the phones (§216)', () => {
  const sender = (shrink = async (src: string) => src) => {
    const said: Face[] = [];
    const faces = faceSender((face) => said.push(face), shrink);
    const heard = async () => {
      await settle();
      return said.splice(0).map(({ name }) => name);
    };
    return { faces, heard };
  };

  it('go once each, and again for somebody who has just come in', async () => {
    const { faces, heard } = sender();
    faces.show({ a: jpeg('AAAA') });
    faces.show({ a: jpeg('AAAA'), b: jpeg('BBBB') });
    expect(await heard()).toEqual(['a', 'b']);
    faces.show({ b: jpeg('BBBB') });
    expect(await heard()).toEqual([]);
    faces.again();
    expect(await heard()).toEqual(['b']);
    faces.show(undefined);
    faces.again();
    expect(await heard()).toEqual([]);
  });

  it('leave out one that will not open, and go on to the next', async () => {
    const { faces, heard } = sender(async (src) => {
      if (src.endsWith('AAAA')) throw new Error('broken');
      return src;
    });
    faces.show({ a: jpeg('AAAA'), b: jpeg('BBBB') });
    expect(await heard()).toEqual(['b']);
  });

  it('are only ever a small picture under a plain name', () => {
    expect(isFace({ name: 'k3x9', src: jpeg('AAAA') })).toBe(true);
    expect(isFace({ name: '__proto__', src: jpeg('AAAA') })).toBe(false);
    expect(isFace({ name: 'a', src: 'https://example.com/x.png' })).toBe(false);
    expect(isFace({ name: 'a', src: jpeg('A'.repeat(60_000)) })).toBe(false);
    expect(isFace(null)).toBe(false);
    // §274: a miniature may be larger, and no larger than this app makes them.
    expect(isFace({ name: 'a', src: mini('A'.repeat(500_000)) })).toBe(true);
    expect(isFace({ name: 'a', src: mini('A'.repeat(600_000)) })).toBe(false);
  });

  it('send a miniature as it is, with nothing to shrink it (§274)', async () => {
    const said: Face[] = [];
    faceSender((face) => said.push(face)).show({ m: mini('BBBB') });
    await settle();
    expect(said).toEqual([{ name: 'm', src: mini('BBBB') }]);
  });

  it('are put on the tokens that name them, and the oldest is let go', () => {
    const token = { id: 't', label: 'G', at: { x: 0, y: 0 }, kind: 'monster' as const, title: 'Goblin' };
    const board = { tokens: [{ ...token, face: 'a' }, { ...token, face: 'z' }, token] } as unknown as PlayersBoard;
    const held = holdFace({}, { name: 'a', src: jpeg('AAAA') });
    expect(withFaces(board, held)?.tokens.map((t) => t.portrait)).toEqual([jpeg('AAAA'), undefined, undefined]);
    expect(withFaces(null, held)).toBeNull();
    const shaped = { tokens: [{ ...token, shape: 'a' }, { ...token, shape: 'z', face: 'a' }] } as unknown as PlayersBoard;
    expect(withFaces(shaped, held)?.tokens.map((t) => [t.figure, t.portrait])).toEqual([
      [jpeg('AAAA'), undefined],
      [undefined, jpeg('AAAA')],
    ]);
    let many = held;
    for (let i = 0; i < 100; i++) many = holdFace(many, { name: `n${i}`, src: jpeg('AAAA') });
    expect(Object.keys(many)).toHaveLength(100);
    expect(many.a).toBeUndefined();
  });
});
