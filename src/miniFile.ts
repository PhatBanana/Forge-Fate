import {
  AnimationMixer, Box3, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, LoadingManager, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, Sphere, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { BufferAttribute, BufferGeometry, Material, Object3D, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { miniGeometry } from './board3d/figures';
import { boxOf, MOST_TRIANGLES, packMini, TALL, WIDE } from './miniModel';
import type { MiniShape } from './miniModel';
import { miniSource, modelBytes, SOURCE_LIMIT } from './miniSource';
import type { MiniSource, ModelFormat } from './miniSource';
import type { DefaultMini } from './board3d/defaultMinis';

/**
 * §274: opening somebody's model file and cutting it down to a miniature.
 *
 * The loaders are fetched when the DM opens a file or displays a previously
 * imported model. Sending the compact copy needs no loaders.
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

type Painted = Material & { color?: Color; map?: Texture | null };
const chooseType = 'Choose a .glb, .gltf, .stl, .obj or .ply model.';

export async function openMini(name: string, bytes: ArrayBuffer): Promise<string> {
  return (await importMini(name, bytes)).compact;
}

/** Keep the exact file separately from the relay's small, self-contained mesh. */
export async function importMini(name: string, bytes: ArrayBuffer) {
  if (bytes.byteLength > MOST_BYTES) throw new Error('That file is over 150 MB. Export a smaller one.');
  const glb = bytes.byteLength > 12 && new DataView(bytes).getUint32(0, true) === 0x46546c67;
  const format = glb ? 'glb' : /\.(glb|gltf|stl|obj|ply)$/i.exec(name)?.[1]?.toLowerCase() as ModelFormat | undefined;
  if (!format) throw new Error(chooseType);
  const scene = await readModel(format, bytes);
  try {
    const meshes: Mesh[] = [];
    scene.traverseVisible((node) => {
      if ((node as Mesh).isMesh) meshes.push(node as Mesh);
    });
    const all = meshes.reduce((sum, { geometry }) =>
      sum + Math.floor((geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) / 3), 0,
    );
    if (!all) throw new Error(NOTHING);
    const bare = /^(stl|obj|ply)$/.test(format) && meshes.every((mesh) => !mesh.geometry.hasAttribute('color'));
    const compact = packMini(await joined(format === 'stl' && bare
      ? looseStl(meshes[0].geometry)
      : looseMeshes(meshes, all)));
    return { compact, source: bytes.byteLength <= SOURCE_LIMIT && all <= 600_000 ? { format, bytes, bare } : undefined };
  } finally {
    disposeModel(scene);
  }
}

function looseStl(geometry: BufferGeometry): Loose {
  const from = geometry.getAttribute('position').array;
  const rgb = new Uint8Array(from.length);
  for (let i = 0; i < from.length; i += 3) rgb.set(PLAIN, i);
  return { at: from, rgb };
}

async function readModel(format: ModelFormat, bytes: ArrayBuffer, pose?: number): Promise<Object3D> {
  try {
    if (format === 'glb' || format === 'gltf') {
      // Nothing is fetched because a model named it.
      const manager = new LoadingManager();
      let external = false;
      manager.setURLModifier((url) => {
        if (/^(blob|data):/.test(url)) return url;
        external = true;
        return 'data:,';
      });
      const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '').catch((why) => {
        throw external ? new Error('External model resource') : why;
      });
      if (external) {
        disposeModel(gltf.scene);
        throw new Error('External model resource');
      }
      const idle = pose === undefined
        ? gltf.animations.find((clip) => /idle|stand|rest/i.test(clip.name))
        : gltf.animations[0];
      if (idle) {
        const mixer = new AnimationMixer(gltf.scene);
        mixer.clipAction(idle).play();
        // Some clips start on a rig's bind pose before reaching the idle.
        mixer.setTime(pose ?? Math.min(0.2, idle.duration / 2));
      }
      const lights: Object3D[] = [];
      gltf.scene.traverse((object) => {
        if ('isLight' in object) lights.push(object);
      });
      for (const light of lights) light.removeFromParent();
      gltf.scene.updateMatrixWorld(true);
      return gltf.scene;
    }
    if (format === 'obj') {
      const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
      const scene = new OBJLoader().parse(new TextDecoder().decode(bytes));
      scene.updateMatrixWorld(true);
      return scene;
    }
    const geometry = format === 'stl'
      ? new STLLoader().parse(bytes).rotateX(-Math.PI / 2)
      : new (await import('three/examples/jsm/loaders/PLYLoader.js')).PLYLoader().parse(bytes);
    if (format === 'stl') fillStlNormals(geometry);
    else if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
    const vertexColors = geometry.hasAttribute('color');
    const alpha = (geometry as BufferGeometry & { alpha?: number }).alpha ?? 1;
    return new Mesh(geometry, new MeshStandardMaterial({
      color: vertexColors ? 0xffffff : 0xb9b2a4,
      vertexColors, roughness: 0.62, side: DoubleSide, opacity: alpha, transparent: alpha < 1,
    }));
  } catch (why) {
    if (/DRACO/i.test(String(why))) throw new Error('That file uses Draco compression. Export it as an uncompressed GLB.');
    if (/KTX2/i.test(String(why))) throw new Error('That file uses KTX2 textures. Export a GLB with PNG or JPEG textures.');
    if (format === 'gltf' || /External model resource/i.test(String(why))) {
      throw new Error('Choose a self-contained glTF file or export a GLB with its textures embedded.');
    }
    throw new Error(`That .${format} file would not open.`);
  }
}

/** Some exporters leave zero normals in an otherwise valid STL. */
function fillStlNormals(geometry: BufferGeometry) {
  const place = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i + 2 < normal.count; i += 3) {
    const length = a.fromBufferAttribute(normal, i).lengthSq();
    if (length > 0 && Number.isFinite(length)) continue;
    a.fromBufferAttribute(place, i);
    b.fromBufferAttribute(place, i + 1).sub(a);
    c.fromBufferAttribute(place, i + 2).sub(a);
    b.cross(c).normalize();
    for (let j = i; j < i + 3; j++) normal.setXYZ(j, b.x, b.y, b.z);
  }
}

function looseMeshes(meshes: Mesh[], all: number): Loose {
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

export interface ModelAsset {
  scene: Object3D;
  tall: number;
  dispose: () => void;
}

export async function loadSourceModel(id: string): Promise<ModelAsset | null> {
  const source = miniSource(id);
  const bytes = source && modelBytes(source);
  if (!source || !bytes) return null;
  return readSourceModel(source.format, bytes, source);
}

export async function loadDefaultMini({ url, pose }: DefaultMini, signal?: AbortSignal): Promise<ModelAsset> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('The default miniature could not be loaded.');
  return readSourceModel('glb', await response.arrayBuffer(), { axes: [1, 2, 3] }, pose);
}

type Placement = Pick<MiniSource, 'axes' | 'colour'>;

async function readSourceModel(format: ModelFormat, bytes: ArrayBuffer, placement: Placement, pose?: number) {
  const scene = await readModel(format, bytes, pose);
  try {
    return fitSourceModel(scene, placement);
  } catch (why) {
    disposeModel(scene);
    throw why;
  }
}

function fitSourceModel(model: Object3D, { axes, colour }: Placement): ModelAsset {
  const oriented = new Group();
  const rows = axes.flatMap((axis) => [
    ...[1, 2, 3].map((n) => Math.abs(axis) === n ? Math.sign(axis) : 0), 0,
  ]);
  oriented.matrix.fromArray([...rows, 0, 0, 0, 1]).transpose();
  oriented.matrixAutoUpdate = false;
  oriented.add(model);
  oriented.updateMatrixWorld(true);
  const box = new Box3().setFromObject(oriented, true);
  const { x, y, z } = box.getSize(new Vector3());
  const scale = Math.min(TALL / y, WIDE / Math.max(x, z));
  if (!Number.isFinite(scale) || !(scale > 0)) throw new Error(NOTHING);
  const scene = new Group();
  const center = box.getCenter(new Vector3());
  scene.add(oriented);
  scene.scale.setScalar(scale);
  scene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    if (colour) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        (material as Painted).color?.set(colour);
      }
    }
  });
  return { scene, tall: y * scale, dispose: () => disposeModel(scene) };
}

export function placeSourceModel(asset: ModelAsset, scale: number, down?: boolean, hiding?: boolean) {
  const scene = clone(asset.scene);
  scene.scale.multiplyScalar(scale);
  scene.position.multiplyScalar(scale);
  scene.updateMatrixWorld(true);
  const materials = new Map<Material, Material>();
  const copy = (material: Material) => {
    const ready = materials.get(material);
    if (ready) return ready;
    const next = material.clone();
    if (down) (next as Painted).color?.multiplyScalar(0.5);
    if (hiding) {
      next.transparent = true;
      next.opacity *= 0.45;
      next.depthWrite = false;
    }
    materials.set(material, next);
    return next;
  };
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
  });
  return {
    scene, tall: scale * asset.tall,
    dispose: () => {
      scene.removeFromParent();
      for (const material of materials.values()) material.dispose();
      scene.traverse((node) => (node as SkinnedMesh).skeleton?.dispose());
    },
  };
}

function disposeModel(root: Object3D) {
  const resources = new Set<BufferGeometry | Material | Texture>();
  const bitmaps = new Set<ImageBitmap>();
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.geometry) return;
    (mesh as SkinnedMesh).skeleton?.dispose();
    resources.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      resources.add(material);
      for (const value of Object.values(material)) {
        if (!(value instanceof Texture)) continue;
        resources.add(value);
        if (typeof ImageBitmap !== 'undefined' && value.image instanceof ImageBitmap) bitmaps.add(value.image);
      }
    }
  });
  for (const resource of resources) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

/** What it looks like, from a little to one side, for the panel it was chosen in. */
export function drawMini(src: string, side = 320): string | null {
  const geometry = miniGeometry(src);
  if (!geometry) return null;
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: DoubleSide });
  try {
    return renderModel(new Mesh(geometry, material), side);
  } finally {
    geometry.dispose();
    material.dispose();
  }
}

export async function drawSourceModel(id: string): Promise<string | null> {
  const asset = await loadSourceModel(id);
  if (!asset) return null;
  try {
    return renderModel(asset.scene, 320);
  } finally {
    asset.dispose();
  }
}

function renderModel(model: Object3D, side: number): string {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(side, side, false);
    renderer.setClearColor(0x3b3a42);
    const scene = new Scene();
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(1.5, 3, 3);
    scene.add(model, sun, new HemisphereLight(0xffffff, 0x776655, 1.6));
    scene.updateMatrixWorld(true);
    const { center, radius } = new Box3().setFromObject(model, true)
      .getBoundingSphere(new Sphere());
    const camera = new PerspectiveCamera(28, 1, 0.01, 50);
    camera.position.copy(center).add(new Vector3(0.45, 0.3, 1).setLength(radius * 4.3));
    camera.lookAt(center);
    renderer.render(scene, camera);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
