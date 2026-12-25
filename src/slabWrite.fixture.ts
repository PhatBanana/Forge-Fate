import type { Piece } from './slabText';

/** §222: slab text for the tests, written from the format's description. */
export async function slabText(pieces: Piece[], version = 2): Promise<string> {
  const kinds = [...new Set(pieces.map((p) => p.id))];
  const bytes = new Uint8Array(10 + kinds.length * 20 + pieces.length * 8 + 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0xd1ceface, true);
  view.setUint16(4, version, true);
  view.setUint16(6, kinds.length, true);
  let at = 10 + kinds.length * 20;
  kinds.forEach((id, k) => {
    const raw = id.match(/../g)!.map((hex) => parseInt(hex, 16));
    [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15].forEach((from, i) => (bytes[10 + k * 20 + i] = raw[from]));
    const mine = pieces.filter((p) => p.id === id);
    view.setUint16(10 + k * 20 + 16, mine.length, true);
    for (const { x, y, z, turn } of mine) {
      const [a, b, c] = [x, y, z].map((n) => BigInt(Math.round(n * 100)));
      view.setBigUint64(at, a | (b << 18n) | (c << 36n) | (BigInt(turn) << 54n), true);
      at += 8;
    }
  });
  const pipe = new CompressionStream('gzip');
  const into = pipe.writable.getWriter();
  void into.write(bytes);
  void into.close();
  const from = pipe.readable.getReader();
  let packed = '';
  for (let part = await from.read(); !part.done; part = await from.read()) packed += String.fromCharCode(...part.value);
  return btoa(packed);
}
