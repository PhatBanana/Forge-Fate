import { useMemo, useSyncExternalStore } from 'react';
import { isMini, isPicture, openPicture, pictureOf, storePicture } from './mapArt';
import { KEY_PREFIX, read, write } from './persist';
import type { PlayersBoard } from './playersView';

/**
 * §216: a face for a monster, and faces for the players' phones.
 *
 * A picture belongs to a *kind*: five goblins wear one, the way §149 gives
 * them one shape and one colour. A boss who should look like nobody else is a
 * copy in the bestiary, which has an id of its own. Pictures are kept with the
 * map's (§175) and this only names them, so the sweep, the backup and the kept
 * table look after them without being told.
 *
 * ## What the players get
 *
 * A token on the shared board names its face by a word made up on this device,
 * and the picture under that word goes out once, by itself and small. Only a
 * token they have been shown gets that far (`playersView`), so a picture says
 * nothing about a monster round the corner, and the word never does.
 */

/** Monster id to picture id. */
export type Faces = Record<string, string>;

const KEY = `${KEY_PREFIX}faces:v1`;

export const hydrateFaces = (raw: unknown): Faces =>
  Object.fromEntries(
    Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([, id]) => /^[0-9a-f]{20}$/.test(id)),
  );

function parsed(raw: string | null): Faces {
  try {
    return hydrateFaces(JSON.parse(raw ?? '{}'));
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
const listen = (heard: () => void) => {
  listeners.add(heard);
  return () => void listeners.delete(heard);
};

export const loadFaces = (): Faces => parsed(read(KEY));

export function saveFaces(faces: Faces): void {
  write(KEY, JSON.stringify(faces));
  for (const heard of listeners) heard();
}

/** Keep a picture for this kind of monster, or take away the one it has. */
export function setFace(monsterId: string, src: string | null): void {
  const { [monsterId]: _old, ...rest } = loadFaces();
  saveFaces(src ? { ...rest, [monsterId]: storePicture(src) } : rest);
}

/** §274: where a monster's or a character's miniature is kept, beside the pictures. */
export const miniKey = (id: string): string => `mini:${id}`;

/** A copy of a monster looks like the one it was made from. */
export function copyFace(from: string, to: string): void {
  const faces = loadFaces();
  const copies = [[from, to], [miniKey(from), miniKey(to)]].filter(([had]) => faces[had]);
  if (copies.length) saveFaces({ ...faces, ...Object.fromEntries(copies.map(([had, now]) => [now, faces[had]])) });
}

/** One that is gone leaves neither behind. */
export function dropFace(id: string): void {
  setFace(id, null);
  setFace(miniKey(id), null);
}

/** The picture for a kind of monster, if it has one and it is on this device. */
export function useFaces() {
  const raw = useSyncExternalStore(listen, () => read(KEY));
  return useMemo(() => {
    const faces = parsed(raw);
    return Object.assign(
      (monsterId: string) => (faces[monsterId] && pictureOf(faces[monsterId])) || undefined,
      { idOf: (monsterId: string) => faces[monsterId] },
    );
  }, [raw]);
}

// ----------------------------------------------------------- to the phones

/** One face on the wire. */
export interface Face {
  name: string;
  src: string;
}

/** Pixels a side. A token is seldom drawn larger, on the sharpest phone. */
const SIDE = 128;

const NAME = /^[a-z0-9]{1,12}$/;

export const isFace = (raw: unknown): raw is Face => {
  const face = raw as Partial<Face> | null;
  return (
    !!face &&
    typeof face.name === 'string' &&
    NAME.test(face.name) &&
    ((isPicture(face.src) && face.src.length < 60_000) || isMini(face.src))
  );
};

async function shrinkFace(src: string): Promise<string> {
  if (isMini(src)) return src; // made small when it was opened
  const image = await openPicture(src);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, SIDE, SIDE);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/**
 * Sends each face once. `show` is called on every change to the fight; `again`
 * says them all over, for a phone that has just joined or come back.
 */
export function faceSender(send: (face: Face) => void, shrink = shrinkFace) {
  let want: Record<string, string> = {};
  const sent = new Set<string>();
  const small = new Map<string, string>();
  let busy = false;

  const work = async () => {
    if (busy) return;
    busy = true;
    for (;;) {
      const next = Object.entries(want).find(([name]) => !sent.has(name));
      if (!next) break;
      const [name, src] = next;
      sent.add(name);
      // One that will not open is left as initials, and not tried again.
      if (!small.has(name)) small.set(name, await shrink(src).catch(() => ''));
      if (small.get(name)) send({ name, src: small.get(name)! });
    }
    busy = false;
  };

  return {
    show: (faces: Record<string, string> = {}) => {
      want = faces;
      void work();
    },
    again: () => {
      sent.clear();
      void work();
    },
  };
}

/** As many as a phone holds on to. The oldest goes first. */
const MOST_HELD = 100;

export const holdFace = (held: Record<string, string>, { name, src }: Face): Record<string, string> =>
  Object.fromEntries([...Object.entries(held).filter(([had]) => had !== name), [name, src]].slice(-MOST_HELD));

/** The board with the faces that have come so far put on its tokens. */
export const withFaces = (board: PlayersBoard | null, held: Record<string, string>): PlayersBoard | null =>
  board && {
    ...board,
    tokens: board.tokens.map((token) => {
      const come = (name?: string) => (name && Object.hasOwn(held, name) ? held[name] : undefined);
      const portrait = come(token.face);
      const figure = come(token.shape);
      return portrait || figure ? { ...token, ...(portrait && { portrait }), ...(figure && { figure }) } : token;
    }),
  };
