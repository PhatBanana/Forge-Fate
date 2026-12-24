/**
 * §181: a whisper, sealed on the device it is typed on.
 *
 * The relay hands every frame to every device in the room and reads none of
 * them. That stays true: what changes is that a whisper is now a frame only one
 * other device can open. Each page makes a key pair when it loads and tells the
 * table the public half. Two devices work out one shared key from their own
 * private half and the other's public one (ECDH on P-256), and AES-GCM does the
 * rest. Nothing is written down, so a reload is a new pair.
 *
 * What it does not do is prove who somebody is. The room code is still the only
 * lock (§95), so a player who sits in another's chair is told what that chair
 * is told, exactly as they would be at the board.
 */

/** One sealed frame. `to` and `key` are public halves: the reader's, the writer's. */
export interface Sealed {
  t: 'sealed';
  to: string;
  key: string;
  iv: string;
  box: string;
}

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
/** Padded to steps of this many characters, so a length says little. */
const STEP = 512;
const MOST_BOX = 8000;

const pack = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const unpack = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** 65 bytes, an uncompressed point. */
export const isPublicKey = (v: unknown): v is string =>
  typeof v === 'string' && v.length === 88 && BASE64.test(v);

export const isSealed = (v: Record<string, unknown>): boolean =>
  isPublicKey(v.to) &&
  isPublicKey(v.key) &&
  typeof v.iv === 'string' &&
  v.iv.length === 16 &&
  BASE64.test(v.iv) &&
  typeof v.box === 'string' &&
  v.box.length <= MOST_BOX &&
  BASE64.test(v.box);

export interface Sealer {
  /** This page's public half, or null where the browser will not do it: a page
      that came over plain http has no `crypto.subtle`. */
  key(): Promise<string | null>;
  /** Throws when `to` is no key at all. */
  seal(to: string, words: unknown): Promise<Sealed>;
  /** Null when it is for somebody else, or has been touched on the way. */
  open(sealed: Sealed): Promise<unknown>;
}

export function makeSealer(subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle): Sealer {
  type Pair = { secret: CryptoKey; open: string };
  let made: Promise<Pair | null> | undefined;
  const pair = () =>
    (made ??= (async () => {
      if (!subtle) return null;
      const { privateKey, publicKey } = await subtle.generateKey(CURVE, false, ['deriveKey']);
      const open = pack(new Uint8Array(await subtle.exportKey('raw', publicKey)));
      return { secret: privateKey, open };
    })().catch(() => null));

  const shared = async (mine: Pair, theirs: string) =>
    subtle!.deriveKey(
      { name: 'ECDH', public: await subtle!.importKey('raw', unpack(theirs), CURVE, false, []) },
      mine.secret,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );

  return {
    key: async () => (await pair())?.open ?? null,
    seal: async (to, words) => {
      const mine = await pair();
      if (!mine) throw new Error('This page cannot seal a whisper.');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const text = JSON.stringify(words);
      // JSON does not mind the spaces.
      const padded = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / STEP) * STEP));
      const box = await subtle!.encrypt({ name: 'AES-GCM', iv }, await shared(mine, to), padded);
      return { t: 'sealed', to, key: mine.open, iv: pack(iv), box: pack(new Uint8Array(box)) };
    },
    open: async (sealed) => {
      const mine = await pair();
      if (!mine || sealed.to !== mine.open) return null;
      try {
        const words = await subtle!.decrypt(
          { name: 'AES-GCM', iv: unpack(sealed.iv) },
          await shared(mine, sealed.key),
          unpack(sealed.box),
        );
        return JSON.parse(new TextDecoder().decode(words));
      } catch {
        return null;
      }
    },
  };
}
