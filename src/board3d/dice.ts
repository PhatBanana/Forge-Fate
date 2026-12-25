import {
  BufferGeometry, CanvasTexture, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene, SRGBColorSpace, Vector3,
} from 'three';
import type { PerspectiveCamera, WebGLRenderer } from 'three';
import { cross, dot, facesOf } from '../diceShapes';
import type { Face, Solid, Vec } from '../diceShapes';
import { diceOf, throwAt, TUMBLE_MS, underlined } from '../diceThrow';
import type { Pictured } from '../diceThrow';
import { DOWN } from '../diceLanding';
import type { Throw } from '../tableTalk';

/**
 * §217: the table's dice, thrown across the 3D board.
 *
 * They are a scene of their own, drawn over the finished board: a wall or an
 * ogre between the eye and the number would make the throw pointless, and dice
 * big enough to read are bigger than anything standing on the squares.
 */

/** A die's radius, as a share of the smaller side of where they land. */
const SIZE = 0.075;
const CELL = 128;
const COLUMNS = 5;
/** Numbers as large as their faces have room for, in pixels of a cell. */
const FONT: Record<Solid, number> = { 4: 56, 6: 72, 8: 54, 10: 46, 12: 60, 20: 46 };
const BONE = '#fbf1d8';
const RIM = '#f1d9a7';

/** The face's corners in its own square of the picture, 0 to 1. */
function flatten(face: Face): [number, number][] {
  const right = cross(face.up, face.normal);
  const spokes = face.corners.map((c): Vec => [c[0] - face.centre[0], c[1] - face.centre[1], c[2] - face.centre[2]]);
  const reach = Math.max(...spokes.map((s) => Math.hypot(...s))) * 2.06;
  return spokes.map((s) => [0.5 + dot(s, right) / reach, 0.5 + dot(s, face.up) / reach]);
}

function solidOf(solid: Solid): BufferGeometry {
  const [at, normal, uv]: number[][] = [[], [], []];
  const faces = facesOf(solid);
  const rows = Math.ceil(faces.length / COLUMNS);
  faces.forEach((face, i) => {
    const flat = flatten(face);
    for (let k = 1; k + 1 < face.corners.length; k++) {
      for (const c of [0, k, k + 1]) {
        at.push(...face.corners[c]);
        normal.push(...face.normal);
        // The picture's first row is its top, and v counts from the bottom.
        uv.push(((i % COLUMNS) + flat[c][0]) / COLUMNS, 1 - (Math.floor(i / COLUMNS) + 1 - flat[c][1]) / rows);
      }
    }
  });
  const made = new BufferGeometry();
  made.setAttribute('position', new Float32BufferAttribute(at, 3));
  made.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  made.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return made;
}

function skin({ solid, labels }: Pictured, colour: string): MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  const faces = facesOf(solid);
  canvas.width = COLUMNS * CELL;
  canvas.height = Math.ceil(faces.length / COLUMNS) * CELL;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = `700 ${FONT[solid]}px Georgia, serif`;
    faces.forEach((face, i) => {
      const [x, y] = [(i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL];
      ctx.beginPath();
      for (const [u, v] of flatten(face)) ctx.lineTo(x + u * CELL, y + (1 - v) * CELL);
      ctx.closePath();
      ctx.strokeStyle = RIM;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = BONE;
      const [cx, cy] = [x + CELL / 2, y + CELL / 2 + 2];
      ctx.fillText(labels[i], cx, cy);
      if (underlined(solid, labels[i])) ctx.fillRect(cx - FONT[solid] / 4, cy + FONT[solid] * 0.42, FONT[solid] / 2, 4);
    });
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return new MeshStandardMaterial({ map, roughness: 0.34, metalness: 0.05 });
}

function softShadow(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const fade = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    fade.addColorStop(0, 'rgba(0,0,0,0.75)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

interface Thrown {
  id: string;
  start: number;
  pitch: number;
  root: Group;
  dice: { die: Pictured; mesh: Mesh; shadow: Mesh<BufferGeometry, MeshBasicMaterial> }[];
}

/** What the camera is doing as they leave the hand. They stay where they fell. */
export interface Stance {
  camera: PerspectiveCamera;
  yaw: number;
  pitch: number;
  /** Squares across the smaller side of the part they have to land in. */
  view: number;
  /** The middle of that part, -1 to 1 across the view. */
  across: number;
  /** How high the ground is at a place. */
  floor: (x: number, z: number) => number;
}

export class DiceTray {
  private scene = new Scene();
  private thrown: Thrown | null = null;
  private solids = new Map<Solid, BufferGeometry>();
  private skins = new Map<string, MeshStandardMaterial>();
  private ground = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private shade: CanvasTexture | null = null;

  constructor() {
    const key = new DirectionalLight(0xfff1d6, 2.6);
    key.position.set(-0.5, 1, 0.45);
    this.scene.add(new HemisphereLight(0xffffff, 0x6d5d4a, 1.5), key);
  }

  place(roll: Throw | null | undefined, now: number, still: boolean, stance: () => Stance) {
    if (roll?.id === this.thrown?.id) return;
    this.clear();
    if (!roll) return;
    const { camera, yaw, pitch, view, across, floor } = stance();
    const ray = new Vector3(across, 1 - 2 * DOWN, 0.5).unproject(camera).sub(camera.position).normalize();
    // Looking along the ground, the spot could be a mile off.
    const reach = Math.min(camera.position.y / Math.max(0.12, -ray.y), camera.position.length() * 2);
    const spot = camera.position.clone().addScaledVector(ray, reach);
    const root = new Group();
    root.position.set(spot.x, floor(spot.x, spot.z) + 0.02, spot.z);
    root.rotation.y = yaw;
    root.scale.setScalar(view * SIZE);
    this.shade ??= softShadow();
    const dice = diceOf(roll).dice.map((die) => {
      const mesh = new Mesh(this.solid(die.solid), this.skin(die));
      mesh.matrixAutoUpdate = false;
      const shadow = new Mesh(
        this.ground,
        // Its own, because each die is at its own height.
        new MeshBasicMaterial({ map: this.shade, transparent: true, depthWrite: false, toneMapped: false }),
      );
      root.add(shadow, mesh);
      return { die, mesh, shadow };
    });
    this.scene.add(root);
    this.thrown = { id: roll.id, start: still ? -Infinity : now, pitch, root, dice };
  }

  /** Draw them over the board. True while they are still rolling. */
  frame(renderer: WebGLRenderer, camera: PerspectiveCamera, now: number): boolean {
    if (!this.thrown) return false;
    const { id, start, pitch, dice } = this.thrown;
    const t = Math.min(1, Math.max(0, (now - start) / TUMBLE_MS));
    dice.forEach(({ die, mesh, shadow }, i) => {
      const { at, turned: m } = throwAt(id, i, dice.length, die, pitch, t);
      mesh.matrix = new Matrix4().set(...m[0], at[0], ...m[1], at[1], ...m[2], at[2], 0, 0, 0, 1);
      mesh.matrixWorldNeedsUpdate = true;
      const up = Math.max(0, at[1] - 1);
      shadow.position.set(at[0], 0, at[2]);
      shadow.scale.setScalar(2.9 + up * 0.5);
      shadow.material.opacity = 1 / (1 + up);
    });
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, camera);
    renderer.autoClear = true;
    return t < 1;
  }

  private solid(solid: Solid): BufferGeometry {
    const made = this.solids.get(solid) ?? solidOf(solid);
    this.solids.set(solid, made);
    return made;
  }

  private skin(die: Pictured): MeshStandardMaterial {
    const colour = die.out ? '#77736b' : die.secret ? '#3f4f63' : '#9b2f27';
    const name = `${die.solid}/${die.labels[0]}/${colour}`;
    const made = this.skins.get(name) ?? skin(die, colour);
    this.skins.set(name, made);
    return made;
  }

  private clear() {
    if (!this.thrown) return;
    for (const { shadow } of this.thrown.dice) shadow.material.dispose();
    this.scene.remove(this.thrown.root);
    this.thrown = null;
  }

  destroy() {
    this.clear();
    for (const geometry of this.solids.values()) geometry.dispose();
    for (const material of this.skins.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.ground.dispose();
    this.shade?.dispose();
  }
}
