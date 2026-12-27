import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, Mesh, SphereGeometry, TorusKnotGeometry, Vector3 } from 'three';
import { importMini, joined, loadSourceModel, openMini, placeSourceModel } from './miniFile';
import { copyFace, dropFace, loadFaces, miniKey } from './faces';
import { miniSource, modelBytes, saveMini, turnSource } from './miniSource';
import { exportAll, resetForTests } from './persist';
import { sweepArt } from './sweepArt';
import { boxOf, isPlain, MOST_TRIANGLES, readMini, TALL } from './miniModel';

/** A GLB of loose triangles, made here. `more` is laid over the JSON. */
function glb(places: number[], more: Record<string, unknown> = {}, colours?: number[]): ArrayBuffer {
  const corners = places.length / 3;
  const floats = new Float32Array([...places, ...(colours ?? [])]);
  const { min, size } = boxOf(places);
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, ...(colours && { COLOR_0: 1 }) } }] }],
    buffers: [{ byteLength: floats.byteLength }],
    bufferViews: [{ buffer: 0, byteLength: floats.byteLength }],
    accessors: [0, 1].slice(0, colours ? 2 : 1).map((n) => ({
      bufferView: 0, byteOffset: n * corners * 12, componentType: 5126, count: corners, type: 'VEC3',
      min, max: min.map((v, i) => v + size[i]),
    })),
    ...more,
  });
  const text = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4));
  const file = new ArrayBuffer(28 + text.length + floats.byteLength);
  const view = new DataView(file);
  [0x46546c67, 2, file.byteLength, text.length, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  new Uint8Array(file).set(text, 20);
  view.setUint32(20 + text.length, floats.byteLength, true);
  view.setUint32(24 + text.length, 0x004e4942, true);
  new Uint8Array(file).set(new Uint8Array(floats.buffer), 28 + text.length);
  return file;
}

function stl(places: number[]): ArrayBuffer {
  const count = places.length / 9;
  const file = new ArrayBuffer(84 + count * 50);
  const view = new DataView(file);
  view.setUint32(80, count, true);
  places.forEach((v, i) => view.setFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, v, true));
  return file;
}

const loose = (geometry: { toNonIndexed(): { getAttribute(name: string): { array: ArrayLike<number> } } }) =>
  Array.from(geometry.toNonIndexed().getAttribute('position').array);

/** A wedge 1 wide, 4 tall and 2 deep, y up. */
const wedge = [0, 0, 0, 1, 0, 0, 0, 0, 2, 1, 0, 0, 1, 4, 2, 0, 0, 2, 0, 0, 0, 1, 4, 2, 1, 0, 0, 0, 0, 0, 0, 0, 2, 1, 4, 2];
const sizeOf = (src: string) => boxOf(readMini(src)!.at).size;
const near = (got: ArrayLike<number>, want: number[], places = 3) =>
  want.forEach((v, i) => expect(got[i], `${i}`).toBeCloseTo(v, places));
/** The volume inside, which comes out negative when the faces look inwards. */
const inside = (src: string) => {
  const { at, index } = readMini(src)!;
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => at.subarray(index[i + n] * 3, index[i + n] * 3 + 3));
    sum += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return sum;
};

afterEach(() => {
  vi.unstubAllGlobals();
  resetForTests();
});

describe('a mini out of a .glb (§274)', () => {
  it('has its shape, its colours, and corners shared between triangles', async () => {
    const red = wedge.map((_, i) => (i % 3 === 0 ? 1 : 0));
    const src = await openMini('post.glb', glb(wedge, {}, red));
    near(sizeOf(src), [TALL / 4, TALL, TALL / 2]);
    const shape = readMini(src)!;
    expect(shape.index).toHaveLength(12);
    expect(shape.at).toHaveLength(12);
    expect([...shape.rgb.subarray(0, 3)]).toEqual([255, 0, 0]);
  });

  it('is told by what is in it, whatever the file is called', async () => {
    near(sizeOf(await openMini('download', glb(wedge))), [TALL / 4, TALL, TALL / 2]);
  });

  it('is put together the way its scene says', async () => {
    // On its side, by a node: a quarter turn about z.
    const nodes = [{ mesh: 0, rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }];
    const [wide, tall] = sizeOf(await openMini('a.glb', glb(wedge, { nodes })));
    expect(wide / tall).toBeCloseTo(4, 2);
  });

  it('is not inside out when half of it was made with a mirror', async () => {
    const plain = inside(await openMini('a.glb', glb(wedge)));
    const mirrored = inside(await openMini('a.glb', glb(wedge, { nodes: [{ mesh: 0, scale: [-1, 1, 1] }] })));
    expect(plain).not.toBeCloseTo(0, 3);
    expect(mirrored).toBeCloseTo(plain, 3);
  });

  it('is caught standing about, if it knows how', async () => {
    // Two stills. Only the second is one of standing, and it is three times as wide.
    const clip = (name: string, output: number) => ({
      name, channels: [{ sampler: 0, target: { node: 0, path: 'scale' } }], samplers: [{ input: 2, output }],
    });
    const at = wedge.length * 4;
    const values = [0, 5, 5, 5, 3, 1, 1];
    const file = glb([...wedge, ...values, 0, 0], {
      accessors: [
        { bufferView: 0, componentType: 5126, count: 12, type: 'VEC3', min: [0, 0, 0], max: [1, 4, 2] },
        { bufferView: 0, componentType: 5126, count: 12, type: 'VEC3' },
        { bufferView: 0, byteOffset: at, componentType: 5126, count: 1, type: 'SCALAR', min: [0], max: [0] },
        { bufferView: 0, byteOffset: at + 4, componentType: 5126, count: 1, type: 'VEC3' },
        { bufferView: 0, byteOffset: at + 16, componentType: 5126, count: 1, type: 'VEC3' },
      ],
      animations: [clip('Run', 3), clip('Idle_01', 4)],
    });
    const [wide, tall] = sizeOf(await openMini('a.glb', file));
    expect(wide / tall).toBeCloseTo(3 / 4, 2);
  });

  it('uses an idle frame beyond an opening bind pose', async () => {
    const floats = [...wedge, 0, 0.1, 0.8, 3, 1, 1, 1, 1, 1, 1, 1, 1];
    const file = glb(floats, {
      accessors: [
        { bufferView: 0, componentType: 5126, count: 12, type: 'VEC3', min: [0, 0, 0], max: [1, 4, 2] },
        { bufferView: 0, byteOffset: wedge.length * 4, componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [0.8] },
        { bufferView: 0, byteOffset: (wedge.length + 3) * 4, componentType: 5126, count: 3, type: 'VEC3' },
      ],
      animations: [{
        name: 'TPoseIdleWalk',
        channels: [{ sampler: 0, target: { node: 0, path: 'scale' } }],
        samplers: [{ input: 1, output: 2 }],
      }],
    });
    near(sizeOf(await openMini('idle.glb', file)), [TALL / 4, TALL, TALL / 2]);
  });

  it('says why when it cannot', async () => {
    const packed = { extensionsRequired: ['KHR_draco_mesh_compression'], extensionsUsed: ['KHR_draco_mesh_compression'] };
    const draco = {
      ...packed,
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0 } } } }] }],
    };
    await expect(openMini('a.glb', glb(wedge, draco))).rejects.toThrow('Draco');
    await expect(openMini('a.glb', glb(wedge, { nodes: [{}] }))).rejects.toThrow('no shape');
    await expect(openMini('a.glb', glb(wedge).slice(0, 60))).rejects.toThrow('would not open');
    await expect(openMini('a.txt', new ArrayBuffer(100))).rejects.toThrow('Choose a .glb');
    await expect(openMini('a.stl', { byteLength: 2e8 } as ArrayBuffer)).rejects.toThrow('150 MB');
  });

  it('never fetches what a file names', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (request: Request | string) => {
      asked.push(typeof request === 'string' ? request : request.url);
      return new Response(new ArrayBuffer(0));
    });
    const away = { buffers: [{ byteLength: 144, uri: 'https://example.com/body.bin' }] };
    await openMini('a.glb', glb(wedge, away)).catch(() => {});
    expect(asked.filter((url) => !url.startsWith('data:'))).toEqual([]);
  });
});

describe('a mini out of an .stl (§274)', () => {
  it('stands up, faces the table, and is all one colour', async () => {
    // As a printer has it: z up, and the front looking along -y.
    const printed = wedge.map((_, i, all) => (i % 3 === 0 ? all[i] : i % 3 === 1 ? -all[i + 1] : all[i - 1]));
    const src = await openMini('Post.STL', stl(printed));
    near(sizeOf(src), [TALL / 4, TALL, TALL / 2]);
    near(readMini(src)!.at, [...readMini(await openMini('a.glb', glb(wedge)))!.at]);
    expect(isPlain(readMini(src)!)).toBe(true);
    expect(inside(src)).toBeCloseTo(inside(await openMini('a.glb', glb(wedge))), 3);
  });
});

describe('cutting a sculpt down (§274)', () => {
  it('keeps the shape of one with far too many triangles', async () => {
    const knot = loose(new TorusKnotGeometry(1, 0.3, 400, 60));
    expect(knot.length / 9).toBeGreaterThan(MOST_TRIANGLES * 3);
    const src = await openMini('knot.stl', stl(knot));
    const small = readMini(src)!;
    expect(small.index.length / 3).toBeLessThanOrEqual(MOST_TRIANGLES);
    expect(small.index.length / 3).toBeGreaterThan(MOST_TRIANGLES / 2);
    const [w, h, d] = sizeOf(src);
    const { size } = boxOf(knot);
    near([w / h, d / h], [size[0] / size[2], size[1] / size[2]], 1);
  });

  it('keeps a painted line where it was', async () => {
    const at = loose(new SphereGeometry(1, 200, 150));
    // Black above the middle and white below it.
    const rgb = at.map((_, i) => (at[i - (i % 3) + 1] > 0 ? 0 : 255));
    const small = await joined({ at, rgb });
    let wrong = 0;
    for (let i = 0; i < small.at.length; i += 3) {
      const y = small.at[i + 1] / 65_535 - 0.5;
      if (Math.abs(y) > 0.05 && small.rgb[i] !== (y > 0 ? 0 : 255)) wrong++;
    }
    expect(wrong).toBe(0);
  });

  it('makes something of thousands of loose bits', async () => {
    const at: number[] = [];
    for (let i = 0; i < 40_000; i++) {
      const [x, y, z] = [(i * 37) % 101, (i * 53) % 103, (i * 71) % 107];
      at.push(x, y, z, x + 1, y, z, x, y + 1, z);
    }
    const small = await joined({ at, rgb: at.map(() => 90) });
    expect(small.index.length).toBeGreaterThan(0);
    expect(small.index.length / 3).toBeLessThanOrEqual(MOST_TRIANGLES);
  });
});

describe('the model used on the DM board', () => {
  it('keeps every STL triangle and recovers the original bytes after edits and copying', async () => {
    const teeth = loose(new TorusKnotGeometry(1, 0.3, 180, 40));
    const file = stl(teeth);
    const { compact, source } = await importMini('sculpt.stl', file);
    const key = miniKey('original');
    saveMini(key, compact, source!);
    const saved = miniSource(loadFaces()[key])!;
    expect(saved.bare).toBe(true);
    expect(new Uint8Array(modelBytes(saved)!)).toEqual(new Uint8Array(file));
    copyFace('original', 'another');
    const id = loadFaces()[miniKey('another')];
    saveMini(key, compact, { ...turnSource(saved, 'tip'), colour: '#274671' });
    const edited = miniSource(loadFaces()[key])!;
    expect(edited.file).toBe(saved.file);
    const native = (await loadSourceModel(loadFaces()[key]))!;
    let triangles = 0;
    try {
      native.scene.traverse((node) => {
        const mesh = node as Mesh;
        if (mesh.isMesh) {
          triangles += mesh.geometry.getAttribute('position').count / 3;
          expect(new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('normal'), 0).length()).toBeCloseTo(1);
          expect((mesh.material as import('three').MeshStandardMaterial).color.getHexString()).toBe('274671');
        }
      });
      expect(triangles).toBe(teeth.length / 9);
      expect(readMini(compact)!.index.length / 3).toBeLessThan(triangles);
    } finally {
      native.dispose();
    }
    dropFace('original');
    await sweepArt();
    expect(modelBytes(miniSource(id)!)).toBeDefined();
    expect(Object.keys((await exportAll()).data).filter((key) => key.includes(':mini-file:'))).toHaveLength(1);
    dropFace('another');
    await sweepArt();
    expect(Object.keys((await exportAll()).data).some((key) => key.includes(':mini-file:'))).toBe(false);
  });

  it('imports OBJ and PLY geometry and fits native instances to the token scale', async () => {
    const obj = 'v 0 0 0\nv 1 0 0\nv 0 4 2\nf 1 2 3';
    const ply = ['ply', 'format ascii 1.0', 'element vertex 3', 'property float x',
      'property float y', 'property float z', 'element face 1',
      'property list uchar int vertex_indices', 'end_header', '0 0 0', '1 0 0', '0 4 2', '3 0 1 2'].join('\n');
    for (const [kind, text] of [['obj', obj], ['ply', ply]]) {
      const { compact, source } = await importMini(`model.${kind}`, new TextEncoder().encode(text).buffer);
      near(sizeOf(compact), [TALL / 4, TALL, TALL / 2]);
      const key = miniKey(kind);
      saveMini(key, compact, source!);
      const native = (await loadSourceModel(loadFaces()[key]))!;
      const placed = placeSourceModel(native, 2);
      try {
        const box = new Box3().setFromObject(placed.scene, true);
        near(box.min.toArray(), [-TALL / 4, 0, -TALL / 2]);
        near(box.getSize(new Vector3()).toArray(), [TALL / 2, 2 * TALL, TALL]);
        expect(placed.tall).toBeCloseTo(TALL * 2);
      } finally {
        placed.dispose();
        native.dispose();
      }
    }
  });
});
