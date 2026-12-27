import { sweepArt } from './sweepArt';
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { artOf, artSender, foundByPiece, floorOf, heldPieces, holdArt, hydrateArt, isArtCut, layPicture, mapNameOf, pictureOn } from './mapArt';
import { guessAcross, sizeFor } from './mapArtTake';
import type { ArtCut, HeldArt, MapArt } from './mapArt';
import { read, resetForTests, webStorageAdapter, write } from './persist';

const ART: MapArt = { id: 'abcdef12', x: 0, y: 0, w: 20, h: 10 };
const ATTIC: MapArt = { id: 'abcdef34', x: 999, y: 0, w: 20, h: 10 };
const squares = (...keys: string[]) => new Set(keys);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
  resetForTests(webStorageAdapter(localStorage));
  write('dnd-forge:map-art:abcdef12', 'data:image/jpeg;base64,AAAA');
});

describe('a picture under the map (§175)', () => {
  it('believes a stored one only as far as it makes sense', () => {
    // One picture, as it was saved before a map could have several.
    expect(hydrateArt(ART)).toEqual([ART]);
    expect(hydrateArt([ART, ATTIC, { ...ATTIC, w: 0 }])).toEqual([ART, ATTIC]);
    expect(hydrateArt([{ ...ART, x: 500 }, { ...ART, x: 8000 }, { ...ART, x: -900 }])).toBeUndefined();
    expect(hydrateArt({ ...ART, id: '../roster' })).toBeUndefined();
    expect(hydrateArt({ ...ART, w: 0 })).toBeUndefined();
    expect(hydrateArt({ ...ART, x: NaN })).toBeUndefined();
    expect(hydrateArt(undefined)).toBeUndefined();
  });

  it('is nothing on a device that does not have it', () => {
    expect(artOf([ART])).toHaveLength(1);
    expect(artOf([ART, ATTIC])).toHaveLength(1);
    expect(artOf([ATTIC])).toBeUndefined();
  });

  it('lies one to a floor, and a margin does not move it down one', () => {
    expect([floorOf(ART), floorOf({ x: -3 }) + 0, floorOf(ATTIC)]).toEqual([0, 0, 1]);
    const other = { ...ATTIC, id: 'abcdef56', x: 1000 };
    expect(layPicture([ART, ATTIC], 1, other)).toEqual([ART, other]);
    expect(layPicture([ART, ATTIC], 0)).toEqual([ATTIC]);
    expect(layPicture([ART], 0)).toBeUndefined();
    expect(pictureOn([ART, ATTIC], 1)).toBe(ATTIC);
  });

  it('reads the width off the name, then the pixels, then guesses', () => {
    expect(guessAcross('Old Mill 30x20.jpg', 3000, 2000, 48)).toBe(30);
    // The numbers are the picture's size and not the grid's.
    expect(guessAcross('mill-3000x1000.jpg', 2800, 1400, 48)).toBe(20);
    expect(guessAcross('mill.jpg', 2100, 1400, 48)).toBe(15);
    expect(guessAcross('mill.jpg', 1999, 1333, 48)).toBe(48);
  });

  it('goes on the smallest map it fits', () => {
    expect(sizeFor(30, 20)).toBe('small');
    expect(sizeFor(30, 40)).toBe('large');
    expect(sizeFor(65, 20)).toBe('huge');
    expect(sizeFor(300, 200)).toBe('giant');
  });

  it('is thrown away once nothing names it', async () => {
    write('dnd-forge:dungeons:v1', JSON.stringify({ art: ART }));
    await sweepArt();
    expect(read('dnd-forge:map-art:abcdef12')).not.toBeNull();
    write('dnd-forge:dungeons:v1', '{}');
    await sweepArt();
    expect(read('dnd-forge:map-art:abcdef12')).toBeNull();
  });
});

describe('what the players are sent of it', () => {
  it('groups found squares by piece, and only those on the picture', () => {
    const found = foundByPiece({ art: [ART], squares: squares('1,1', '7,7', '8,0', '19,9', '20,3', '3,10', '1001,1') });
    expect(Object.fromEntries(found)).toEqual({ '0,0': ['1,1', '7,7'], '1,0': ['8,0'], '2,1': ['19,9'] });
  });

  function sender() {
    const said: ArtCut[] = [];
    const art = artSender(
      (cut) => said.push(cut),
      (_picture, _art, piece, found) => `${piece}:${found.join(' ')}`,
      async () => new Image(),
    );
    const heard = async () => {
      await settle();
      return said.splice(0).map((cut) => cut.src || `gone ${cut.at.join()}`);
    };
    return { art, heard };
  }

  it('sends a piece when what is found of it changes, and not otherwise', async () => {
    const { art, heard } = sender();
    art.show({ art: [ART], squares: squares('1,1', '9,1') });
    expect(await heard()).toEqual(['0,0:1,1', '1,0:9,1']);
    art.show({ art: [ART], squares: squares('9,1', '1,1') });
    expect(await heard()).toEqual([]);
    art.show({ art: [ART], squares: squares('1,1', '9,1', '9,2') });
    expect(await heard()).toEqual(['1,0:9,1 9,2']);
  });

  it('takes a piece back when the fog closes, newcomers or not', async () => {
    const { art, heard } = sender();
    art.show({ art: [ART], squares: squares('1,1', '9,1') });
    await heard();
    art.show({ art: [ART], squares: squares('1,1') });
    art.again();
    // Once for the fog, and again for whoever has just come in.
    expect(await heard()).toEqual(['gone 1,0', '0,0:1,1', 'gone 1,0']);
  });

  it('says everything again to a phone that has just joined', async () => {
    const { art, heard } = sender();
    art.show({ art: [ART], squares: squares('1,1') });
    await heard();
    art.again();
    expect(await heard()).toEqual(['0,0:1,1']);
  });

  it('cuts each floor from its own picture', async () => {
    write('dnd-forge:map-art:abcdef34', 'data:image/jpeg;base64,BBBB');
    const said: ArtCut[] = [];
    const art = artSender(
      (cut) => said.push(cut),
      (picture, { id }) => `${id} from ${picture.src.slice(-4)}`,
      async (src) => Object.assign(new Image(), { src }),
    );
    art.show({ art: [ART, ATTIC], squares: squares('1,1', '1001,1', '2001,1') });
    await settle();
    expect(said.map(({ at, src }) => [at, src])).toEqual([
      [[0, 0], 'abcdef12 from AAAA'],
      [[125, 0], 'abcdef34 from BBBB'],
    ]);
    expect(said.every((cut) => isArtCut({ ...cut, src: '' }))).toBe(true);
  });

  it('sends the floors it has when one picture is not on the device', async () => {
    const { art, heard } = sender();
    art.show({ art: [ATTIC, ART], squares: squares('1001,1', '1,1') });
    expect(await heard()).toEqual(['0,0:1,1']);
    write('dnd-forge:map-art:abcdef34', 'data:image/jpeg;base64,BBBB');
    art.show({ art: [ATTIC, ART], squares: squares('1001,1', '1,1') });
    expect(await heard()).toEqual(['125,0:1001,1']);
  });

  it('has a name that says nothing of a floor nobody has found', () => {
    expect(mapNameOf([ART, ATTIC])).toMatch(/^[a-z0-9]{2,14}$/);
    const names = [[ART], [ART, ATTIC], [ATTIC], [{ ...ART, x: 0.1 }]].map(mapNameOf);
    expect(new Set(names).size).toBe(4);
  });

  it('is only ever a picture', () => {
    const cut = { map: 'm', at: [0, 1], src: 'data:image/jpeg;base64,AAAA' };
    expect(isArtCut(cut)).toBe(true);
    expect(isArtCut({ ...cut, src: '' })).toBe(true);
    expect(isArtCut({ ...cut, src: 'https://example.com/seen.png' })).toBe(false);
    expect(isArtCut({ ...cut, src: 'data:image/svg+xml;base64,AAAA' })).toBe(false);
    expect(isArtCut({ ...cut, at: [0, 900] })).toBe(false);
    expect(isArtCut({ ...cut, at: [130, 1] })).toBe(true);
    expect(isArtCut({ ...cut, at: [90, 1] })).toBe(false);
    expect(isArtCut({ ...cut, at: [1000, 1] })).toBe(false);
  });

  it('is held by map, so a late piece does not land on the next one', () => {
    let held: HeldArt | null = null;
    const map = mapNameOf([ART]);
    held = holdArt(held, { map, at: [1, 0], src: 'a' });
    held = holdArt(held, { map, at: [0, 0], src: 'b' });
    held = holdArt(held, { map, at: [0, 0], src: '' });
    expect(heldPieces(held, map)).toEqual([{ src: 'a', x: 8, y: 0, w: 8, h: 8 }]);
    expect(heldPieces(held, 'another')).toBeUndefined();
    expect(heldPieces(holdArt(held, { map: 'another', at: [2, 2], src: 'c' }), 'another')).toHaveLength(1);
  });
});
