import { loadFaces, saveFaces } from './faces';
import { storePicture } from './mapArt';
import { KEY_PREFIX, read, write } from './persist';

export const SOURCE = `${KEY_PREFIX}mini-source:`;
export const FILE = `${KEY_PREFIX}mini-file:`;
export const SOURCE_LIMIT = 32_000_000;
export type ModelFormat = 'glb' | 'gltf' | 'stl' | 'obj' | 'ply';

type Axes = readonly [number, number, number];
export interface MiniSource {
  file: string;
  format: ModelFormat;
  axes: Axes;
  bare: boolean;
  colour?: string;
}

export function miniSource(id?: string): MiniSource | undefined {
  const saved = id && read(SOURCE + id);
  if (!saved) return;
  const [file, format, axes, bare, colour] = saved.split(':');
  if (!/^[0-9a-f]{20}$/.test(file) || !/^(glb|gltf|stl|obj|ply)$/.test(format)) return;
  const basis = axes?.split(',').map(Number);
  if (!basis || basis.map(Math.abs).sort().join(',') !== '1,2,3') return;
  const [x, y, z] = basis;
  return { file, format: format as ModelFormat, axes: [x, y, z], bare: bare === '1',
    colour: /^#[0-9a-f]{6}$/i.test(colour) ? colour : undefined };
}

export function modelBytes({ file }: MiniSource): ArrayBuffer | undefined {
  const text = read(FILE + file);
  if (!text || text.length > Math.ceil(SOURCE_LIMIT / 3) * 4) return;
  const decoded = atob(text);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes.buffer;
}

/** The relay copy names the optional local source. Copies of a kind share both. */
export function saveMini(
  key: string,
  compact: string,
  source?: MiniSource | { format: ModelFormat; bytes: ArrayBuffer; bare: boolean },
) {
  const id = storePicture(compact);
  if (source && 'bytes' in source) {
    const view = new Uint8Array(source.bytes);
    const chunks: string[] = [];
    // Multiples of three keep padding on the last chunk only.
    for (let start = 0; start < view.length; start += 12_288) {
      chunks.push(btoa(String.fromCharCode(...view.subarray(start, start + 12_288))));
    }
    write(FILE + id, chunks.join(''));
    source = { file: id, format: source.format, bare: source.bare, axes: [1, 2, 3] };
  }
  if (source) {
    write(SOURCE + id, [source.file, source.format, source.axes.join(','), +source.bare, source.colour].join(':'));
  }
  saveFaces({ ...loadFaces(), [key]: id });
}

export function turnSource(source: MiniSource, turn: 'turn' | 'tip'): MiniSource {
  const [x, y, z] = source.axes;
  return { ...source, axes: turn === 'turn' ? [z, y, -x] : [x, -z, y] };
}
