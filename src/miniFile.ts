import {
  AnimationMixer, Color, DirectionalLight, DoubleSide, HemisphereLight, LoadingManager, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { BufferAttribute, BufferGeometry, Material, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { miniGeometry } from './board3d/figures';
import { boxOf, MOST_TRIANGLES, packMini } from './miniModel';
import type { MiniShape } from './miniModel';

/**
 * §274: opening somebody's model file and cutting it down to a miniature.
 *
 * All of this runs on the DM's device, once, when a file is chosen. It is the
 * only part that needs the loaders, so nobody fetches them who never opens a
 * file.
 */

const MOST_BYTES = 150_000_000;
/** Bare plastic, for a file with no colours. */
const PLAIN = [0xb9, 0xb2, 0xa4] as const;
/** A picture is read this small, so that a corner takes the colour around it and not one speck. */
const SIDE = 512;
const NOTHING = 'There is no shape in that file.';

/** Corners in threes, not yet joined up: what every kind of file is turned into first. */
interface Loose {
  at: ArrayLike<number>;
  rgb: ArrayLike<number>;
}

export async function openMini(name: string, bytes: ArrayBuffer): Promise<string> {
  if (bytes.byteLength > MOST_BYTES) throw new Error('That file is over 150 MB. Export a smaller one.');
  // By what is in it: a file picker does not always keep the name.
  const isGlb = bytes.byteLength > 12 && new DataView(bytes).getUint32(0, true) === 0x46546c67;
  if (!isGlb && !/\.stl$/i.test(name)) throw new Error('Choose a .glb or an .stl file.');
  return packMini(await joined(isGlb ? await looseGlb(bytes) : looseStl(bytes)));
}

function looseStl(bytes: ArrayBuffer): Loose {
  let geometry: BufferGeometry;
  try {
    geometry = new STLLoader().parse(bytes);
  } catch {
    throw new Error('That .stl file would not open.');
  }
  // Printers have z up and look at the front from -y.
  const from = geometry.getAttribute('position').array;
  const at = new Float32Array(from.length);
  const rgb = new Uint8Array(from.length);
  for (let i = 0; i < from.length; i += 3) {
    at[i] = from[i];
    at[i + 1] = from[i + 2];
    at[i + 2] = -from[i + 1];
    rgb.set(PLAIN, i);
  }
  return { at, rgb };
}

type Painted = Material & { color?: Color; map?: Texture | null };

async function looseGlb(bytes: ArrayBuffer): Promise<Loose> {
  // A model may name files elsewhere. Nothing is fetched because a file said so.
  const manager = new LoadingManager();
  manager.setURLModifier((url) => (/^(blob|data):/.test(url) ? url : 'data:,'));
  const gltf = await new GLTFLoader(manager)
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes, '')
    .catch((why: unknown) => {
      throw new Error(
        /DRACO/i.test(String(why))
          ? 'That file is packed with Draco, which this cannot open. Export it without compression.'
          : 'That .glb file would not open.',
      );
    });
  // Most animated figures are saved with their arms straight out. One that has
  // a way of standing about is caught doing that.
  const idle = gltf.animations.find((clip) => /idle|stand|rest/i.test(clip.name));
  if (idle) {
    const mixer = new AnimationMixer(gltf.scene);
    mixer.clipAction(idle).play();
    mixer.setTime(0.01);
  }
  gltf.scene.updateMatrixWorld(true);

  const meshes: Mesh[] = [];
  gltf.scene.traverseVisible((each: Object3D) => {
    if ((each as Mesh).isMesh) meshes.push(each as Mesh);
  });
  const all = meshes.reduce(
    (sum, { geometry }) => sum + Math.floor((geometry.index?.count ?? geometry.getAttribute('position').count) / 3),
    0,
  );
  if (!all) throw new Error(NOTHING);

  const loose = { at: [] as number[], rgb: [] as number[] };
  for (const mesh of meshes) {
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Painted;
    if (material.opacity < 0.1) continue;
    const picture = material.map ? pixelsOf(material.map) : null;
    /*
      Colour goes on corners, so a few large triangles with a face painted
      across them would lose the face. While there is room, each is cut into
      smaller ones first.
    */
    const cuts = picture ? Math.min(12, Math.max(1, Math.floor(Math.sqrt(MOST_TRIANGLES / all)))) : 1;
    cut(mesh, material, picture, cuts, loose);
  }
  if (!loose.at.length) throw new Error(NOTHING);
  return loose;
}

function pixelsOf(texture: Texture): ImageData | null {
  const image = texture.image as (CanvasImageSource & { width: number; height: number }) | null;
  if (!image?.width || !image.height) return null;
  const shrink = Math.min(1, SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * shrink));
  canvas.height = Math.max(1, Math.round(image.height * shrink));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

interface Corner {
  at: Vector3;
  uv: Vector2;
  tint: Color;
}

/** The point `u` of the way to the second corner and `v` to the third. */
function between([a, b, c]: Corner[], u: number, v: number): Corner {
  const w = 1 - u - v;
  const tint = new Color(0, 0, 0);
  for (const [corner, share] of [[a, w], [b, u], [c, v]] as const) tint.add(corner.tint.clone().multiplyScalar(share));
  return {
    at: new Vector3().addScaledVector(a.at, w).addScaledVector(b.at, u).addScaledVector(c.at, v),
    uv: new Vector2().addScaledVector(a.uv, w).addScaledVector(b.uv, u).addScaledVector(c.uv, v),
    tint,
  };
}

/** One mesh of a file, where its bones and its place in the scene put it. */
function cut(mesh: Mesh, material: Painted, picture: ImageData | null, cuts: number, into: { at: number[]; rgb: number[] }): void {
  const { geometry } = mesh;
  const { index } = geometry;
  const colours = geometry.getAttribute('color') as BufferAttribute | undefined;
  const map = picture && material.map;
  const uvs = map && (geometry.getAttribute(map.channel ? `uv${map.channel}` : 'uv') as BufferAttribute | undefined);
  const flipped = mesh.matrixWorld.determinant() < 0;
  const gaps = material.alphaTest > 0 || material.transparent;

  const corner = (i: number): Corner => {
    const tint = new Color(1, 1, 1);
    if (colours) tint.fromBufferAttribute(colours, i);
    if (material.color) tint.multiply(material.color);
    const uv = new Vector2();
    if (uvs) uv.fromBufferAttribute(uvs, i);
    return { at: mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld), uv, tint };
  };
  const speck = (uv: Vector2): Uint8ClampedArray => {
    const { data, width, height } = picture!;
    const { x, y } = map!.transformUv(uv.clone());
    const across = Math.min(width - 1, Math.max(0, Math.floor(x * width)));
    const down = Math.min(height - 1, Math.max(0, Math.floor(y * height)));
    const from = (down * width + across) * 4;
    return data.subarray(from, from + 4);
  };
  const add = (three: Corner[]) => {
    // Hair and cloaks are often a flat card with the gaps painted clear.
    if (uvs && gaps && speck(between(three, 1 / 3, 1 / 3).uv)[3] < 128) return;
    for (const { at, uv, tint } of three) {
      const paint = tint.clone();
      if (uvs) {
        const [r, g, b] = speck(uv);
        paint.multiply(new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace));
      }
      const hex = paint.getHex(SRGBColorSpace);
      into.at.push(at.x, at.y, at.z);
      into.rgb.push(hex >> 16, (hex >> 8) & 255, hex & 255);
    }
  };

  const total = index?.count ?? geometry.getAttribute('position').count;
  for (let i = 0; i + 2 < total; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map((n) => corner(index ? index.getX(n) : n));
    const three = flipped ? [a, c, b] : [a, b, c];
    const grid = (row: number, col: number) => between(three, row / cuts, col / cuts);
    for (let row = 0; row < cuts; row++) {
      for (let col = 0; row + col < cuts; col++) {
        add([grid(row, col), grid(row + 1, col), grid(row, col + 1)]);
        if (row + col + 1 < cuts) add([grid(row + 1, col), grid(row + 1, col + 1), grid(row, col + 1)]);
      }
    }
  }
}

/** Corners that are the same corner made one, then as few triangles as will do. */
export async function joined({ at, rgb }: Loose): Promise<MiniShape> {
  const { min, size } = boxOf(at);
  const widest = Math.max(...size);
  if (!(widest > 0) || !Number.isFinite(widest)) throw new Error(NOTHING);
  const count = at.length / 3;

  // A table of its own: a `Map` of six million strings would not fit.
  const room = 2 ** Math.ceil(Math.log2(count * 2));
  const slots = new Int32Array(room).fill(-1);
  const grid = new Uint16Array(count * 3);
  const shade = new Uint8Array(count * 3);
  let corners = 0;
  const same = (a: number, b: number) => {
    for (let n = 0; n < 3; n++) if (grid[a + n] !== grid[b + n] || shade[a + n] !== shade[b + n]) return false;
    return true;
  };
  const which = (i: number): number => {
    const next = corners * 3;
    let hash = 0;
    for (let n = 0; n < 3; n++) {
      grid[next + n] = Math.round(((at[i * 3 + n] - min[n]) / widest) * 65_535);
      shade[next + n] = rgb[i * 3 + n];
      hash = Math.imul(hash ^ grid[next + n], 0x9e3779b1) ^ (hash >>> 15);
      hash = Math.imul(hash ^ shade[next + n], 0x85ebca6b) ^ (hash >>> 13);
    }
    let slot = (hash ^ (hash >>> 16)) & (room - 1);
    while (slots[slot] >= 0) {
      if (same(slots[slot] * 3, next)) return slots[slot];
      slot = (slot + 1) & (room - 1);
    }
    slots[slot] = corners;
    return corners++;
  };
  let index = new Uint32Array(count);
  let used = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    const [a, b, c] = [which(i), which(i + 1), which(i + 2)];
    if (a === b || b === c || a === c) continue;
    index.set([a, b, c], used);
    used += 3;
  }
  index = index.slice(0, used);
  if (!used) throw new Error(NOTHING);

  const most = MOST_TRIANGLES * 3;
  if (used > most) {
    await MeshoptSimplifier.ready;
    const places = Float32Array.from(grid.subarray(0, corners * 3), (v) => v / 65_535);
    const paint = Float32Array.from(shade.subarray(0, corners * 3), (v) => v / 255);
    [index] = MeshoptSimplifier.simplifyWithAttributes(index, places, 3, paint, 3, [0.5, 0.5, 0.5], null, most, 1, ['Prune']);
    // One in a thousand loose bits will not go down that far and stay whole.
    if (index.length > most) [index] = MeshoptSimplifier.simplifySloppy(index, places, 3, null, most, 1);
    if (!index.length || index.length > most) throw new Error('That model is too broken up to make a mini of.');
  }

  const seen = new Map<number, number>();
  for (const corner of index) if (!seen.has(corner)) seen.set(corner, seen.size);
  const shape: MiniShape = {
    at: new Float32Array(seen.size * 3),
    index: Uint16Array.from(index, (corner) => seen.get(corner)!),
    rgb: new Uint8Array(seen.size * 3),
  };
  for (const [from, to] of seen) {
    shape.at.set(grid.subarray(from * 3, from * 3 + 3), to * 3);
    shape.rgb.set(shade.subarray(from * 3, from * 3 + 3), to * 3);
  }
  return shape;
}

/** What it looks like, from a little to one side, for the panel it was chosen in. */
export function drawMini(src: string, side = 320): string | null {
  const geometry = miniGeometry(src);
  if (!geometry) return null;
  const canvas = document.createElement('canvas');
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: DoubleSide });
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(side, side, false);
    renderer.setClearColor(0x3b3a42);
    const scene = new Scene();
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(1.5, 3, 3);
    scene.add(new Mesh(geometry, material), sun, new HemisphereLight(0xffffff, 0x776655, 1.6));
    geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    const camera = new PerspectiveCamera(28, 1, 0.01, 50);
    camera.position.copy(center).add(new Vector3(0.45, 0.3, 1).setLength(radius * 4.3));
    camera.lookAt(center);
    renderer.render(scene, camera);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
