/**
 * The part kit the miniatures are built from: painted primitives, the weapons
 * and the humanoid, shared by the heroes (`figures`) and the monsters
 * (`beasts3d`). Space is as `figures` describes it.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------ the part kit */

export type V = [number, number, number];
export type P = [number, number];
export type Parts = BufferGeometry[];

const UP = new Vector3(0, 1, 0);

/** Every part leaves here with exactly position, normal and color, which is
    what merging them needs. */
export function paint(geometry: BufferGeometry, color: Color): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  flat.setAttribute('color', new BufferAttribute(colors, 3));
  return flat;
}

/** Eyes, flames and crystals. There is one material for the whole figure, so
    "glowing" is paint pushed past full brightness and left unshaded. */
export function glow(part: BufferGeometry): BufferGeometry {
  const colors = part.getAttribute('color');
  for (let i = 0; i < colors.count; i++) {
    colors.setXYZ(i, colors.getX(i) * 1.7, colors.getY(i) * 1.7, colors.getZ(i) * 1.7);
  }
  part.userData.glow = true;
  return part;
}

/** A tapered limb between two points. Limbs are placed by their ends rather
    than by angles, so joints meet and nothing floats. */
export function rod(color: Color, from: V, to: V, r0: number, r1 = r0, segments = 7, flat = 1): BufferGeometry {
  const a = new Vector3(...from);
  const along = new Vector3(...to).sub(a);
  const geometry = new CylinderGeometry(r1, r0, along.length(), segments);
  geometry.scale(1, 1, flat);
  const mid = a.addScaledVector(along, 0.5);
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, along.normalize()));
  geometry.translate(mid.x, mid.y, mid.z);
  return paint(geometry, color);
}

/** A chain of rods with a joint at each bend: tails, necks, tentacles. */
export function tube(color: Color, points: V[], r0: number, r1: number, segments = 6): Parts {
  const parts: Parts = [];
  const last = points.length - 1;
  const at = (i: number) => r0 + ((r1 - r0) * i) / last;
  for (let i = 0; i < last; i++) {
    parts.push(rod(color, points[i], points[i + 1], at(i), at(i + 1), segments));
    if (i > 0) parts.push(gem(color, at(i) * 1.08, points[i]));
  }
  return parts;
}

/** A round lump. Small ones use fewer faces; nobody can count them. */
export function ball(color: Color, r: number, at: V, stretch: V = [1, 1, 1]): BufferGeometry {
  const fine = r >= 0.09;
  const geometry = new SphereGeometry(r, fine ? 12 : 8, fine ? 8 : 5);
  geometry.scale(...stretch);
  geometry.translate(...at);
  return paint(geometry, color);
}

/** A faceted lump: fur, leaves, rocks, knuckles, crystals. */
export function gem(color: Color, r: number, at: V, stretch: V = [1, 1, 1]): BufferGeometry {
  const geometry = new IcosahedronGeometry(r, 0);
  geometry.scale(...stretch);
  geometry.translate(...at);
  return paint(geometry, color);
}

export function box(color: Color, size: V, at: V, turn: V = [0, 0, 0]): BufferGeometry {
  const geometry = new BoxGeometry(...size);
  geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)));
  geometry.translate(...at);
  return paint(geometry, color);
}

/** A turned shape from a [radius, height] outline, bottom first. */
export function lathe(color: Color, outline: P[], flat = 1, segments = 12, z = 0): BufferGeometry {
  const geometry = new LatheGeometry(
    outline.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
  geometry.scale(1, 1, flat);
  geometry.translate(0, 0, z);
  return paint(geometry, color);
}

/** A flat cut-out with a little thickness: blades, shields, feathers. */
export function plate(color: Color, outline: P[], depth: number, at: V = [0, 0, 0], turn: V = [0, 0, 0]): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)));
  geometry.translate(...at);
  return paint(geometry, color);
}

/** Cloth and membrane: a grid of points, faced both ways so it never
    vanishes when the camera goes behind it. */
export function sheet(color: Color, rows: V[][]): BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j + 1 < rows[i].length; j++) {
      const a = rows[i][j];
      const b = rows[i][j + 1];
      const c = rows[i + 1][j + 1];
      const d = rows[i + 1][j];
      for (const corner of [a, b, c, a, c, d, a, c, b, a, d, c]) points.push(...corner);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.computeVertexNormals();
  return paint(geometry, color);
}

export function ring(color: Color, radius: number, thick: number, at: V, turn: V = [Math.PI / 2, 0, 0], arc = Math.PI * 2): BufferGeometry {
  const geometry = new TorusGeometry(radius, thick, 4, 16, arc);
  geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)));
  geometry.translate(...at);
  return paint(geometry, color);
}

/** Part of a sphere with the face side left open: hoods, hair, helmets.
    `gap` is how wide the opening is either side of straight ahead, `drop`
    how far down from the crown the shell reaches. */
export function shell(color: Color, r: number, at: V, gap: number, drop: number): BufferGeometry {
  const geometry = new SphereGeometry(r, 12, 6, Math.PI / 2 + gap, Math.PI * 2 - gap * 2, 0, drop);
  geometry.translate(...at);
  return paint(geometry, color);
}

/** Moves parts built around a grip (pointing +y) into a hand, aimed. */
export function held(parts: Parts, at: V, toward: V = [0, 1, 0], roll = 0): Parts {
  const aim = new Quaternion().setFromUnitVectors(UP, new Vector3(...toward).normalize());
  aim.multiply(new Quaternion().setFromAxisAngle(UP, roll));
  for (const part of parts) {
    part.applyQuaternion(aim);
    part.translate(...at);
  }
  return parts;
}

/**
 * One geometry out of the parts, with the light half painted on.
 *
 * A miniature painter shades the recesses and drybrushes the tops because a
 * small figure under room light reads as one flat blob otherwise. Same here:
 * faces that look up are lifted, faces that look down and everything near
 * the base are darkened, and the scene's own lights work on top of that.
 */
export function assemble(parts: Parts): BufferGeometry {
  for (const part of parts) {
    if (part.userData.glow) continue;
    const position = part.getAttribute('position');
    const normal = part.getAttribute('normal');
    const colors = part.getAttribute('color');
    for (let i = 0; i < position.count; i++) {
      const height = Math.min(1, Math.max(0, position.getY(i) / 0.8));
      const k = (0.74 + 0.3 * height) * (1 + 0.18 * normal.getY(i));
      colors.setXYZ(i, colors.getX(i) * k, colors.getY(i) * k, colors.getZ(i) * k);
    }
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  merged.userData = {};
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------------------------------------ paint */

export const hex = (value: number) => new Color(value);

/* One skin tone, as the sprites have (§67): these are game pieces, and a
   piece is not a claim about anybody's character. */
export const SKIN = hex(0xe6ab7d);
export const DARK = hex(0x1c1618);
export const STEEL = hex(0xb9c4d6);
export const IRON = hex(0x666e7e);
export const GOLD = hex(0xf0bc36);
export const BRASS = hex(0xc8913c);
export const LEATHER = hex(0x8a542c);
export const HIDE = hex(0x55331f);
export const WOOD = hex(0x97642f);
export const CREAM = hex(0xf2ead6);
export const WHITE = hex(0xe9e7e2);
export const BONE = hex(0xe4dcc0);
export const FUR = hex(0x7d5a3a);

/* --------------------------------------------------------------- weapons */
/* Each is built upright around its grip at the origin; `held` aims it.
   Blades are flat in x-y, so roll 0 shows the flat to the front. */

export function sword(length: number, width = 0.042, blade = STEEL, hilt = GOLD): Parts {
  return [
    rod(HIDE, [0, -0.075, 0], [0, 0.05, 0], 0.02),
    gem(hilt, 0.033, [0, -0.09, 0]),
    box(hilt, [width * 4, 0.034, 0.05], [0, 0.065, 0]),
    plate(
      blade,
      [
        [-width, 0.08],
        [width, 0.08],
        [width * 0.85, length - 0.09],
        [0, length],
        [-width * 0.85, length - 0.09],
      ],
      0.022,
    ),
  ];
}

/** A haft with a crescent head either side. */
export function greataxe(): Parts {
  const head = (side: number): BufferGeometry =>
    plate(
      STEEL,
      [
        [0, 0.33],
        [side * 0.07, 0.34],
        [side * 0.17, 0.27],
        [side * 0.2, 0.39],
        [side * 0.17, 0.52],
        [side * 0.07, 0.45],
        [0, 0.46],
      ],
      0.03,
    );
  return [
    rod(WOOD, [0, -0.2, 0], [0, 0.5, 0], 0.025),
    head(1),
    head(-1),
    rod(IRON, [0, 0.31, 0], [0, 0.48, 0], 0.035),
    rod(STEEL, [0, 0.48, 0], [0, 0.56, 0], 0.025, 0, 5),
    gem(BRASS, 0.035, [0, -0.21, 0]),
  ];
}

export function mace(): Parts {
  const parts: Parts = [rod(WOOD, [0, -0.08, 0], [0, 0.22, 0], 0.022), gem(IRON, 0.085, [0, 0.27, 0])];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    parts.push(box(STEEL, [0.036, 0.11, 0.07], [Math.sin(a) * 0.065, 0.27, Math.cos(a) * 0.065], [0, a, 0]));
  }
  parts.push(rod(GOLD, [0, 0.33, 0], [0, 0.4, 0], 0.025, 0, 5));
  return parts;
}

/** A staff that stands `below` under the hand and `above` over it. */
export function staff(below: number, above: number, wood = WOOD): Parts {
  return [rod(wood, [0, -below, 0], [0, above, 0], 0.022, 0.026), gem(BRASS, 0.032, [0, -below + 0.03, 0])];
}

export function javelin(below: number, above: number): Parts {
  return [
    rod(WOOD, [0, -below, 0], [0, above, 0], 0.015),
    rod(STEEL, [0, above, 0], [0, above + 0.11, 0], 0.042, 0, 4),
    rod(HIDE, [0, above - 0.04, 0], [0, above, 0], 0.024),
  ];
}

/** A round shield facing +z, turned by whoever carries it. */
export function roundShield(face: Color, rim: Color, r: number, at: V, turn: number): Parts {
  const parts: Parts = [
    rod(face, [0, 0, -0.018], [0, 0, 0.018], r, r, 14),
    ring(rim, r, 0.022, [0, 0, 0.01], [0, 0, 0]),
    gem(rim, r * 0.3, [0, 0, 0.03], [1, 1, 0.6]),
  ];
  for (const part of parts) {
    part.rotateY(turn);
    part.translate(...at);
  }
  return parts;
}

/** Flame as a cluster of tongues over a hot core. */
export function flame(color: Color, hot: Color, at: V, size: number): Parts {
  const [x, y, z] = at;
  const tongue = (dx: number, dy: number, dz: number, h: number, r: number) =>
    glow(rod(color, [x + dx * size, y + dy * size, z + dz * size], [x + dx * size * 1.7, y + (dy + h) * size, z + dz * size * 1.7], r * size, 0, 5));
  return [
    glow(gem(hot, size * 0.55, at)),
    tongue(0, 0.1, 0, 1.7, 0.55),
    tongue(0.45, 0, 0.1, 1.1, 0.35),
    tongue(-0.45, -0.05, -0.1, 1.2, 0.35),
  ];
}

/* ------------------------------------------------------------ the humanoid */

export interface Body {
  torso: Color;
  legs: Color;
  boots: Color;
  arms: Color;
  /** Below the elbow, when it differs: bare arms, bracers, gauntlets. */
  forearms?: Color;
  hands?: Color;
  neck?: Color;
  belt?: Color;
  /** Half the width across the upper chest. */
  chest?: number;
  rHand: V;
  lHand: V;
  rElbow?: V;
  lElbow?: V;
  /** How far the left foot steps forward and the right one back. */
  step?: number;
  spread?: number;
  /** Hip height; lower is a crouch. */
  hip?: number;
  /** How far the chest and head lean forward of the feet. */
  lean?: number;
  /** False when the recipe draws its own face, or a helmet over it. */
  face?: boolean;
}

/** Legs, trunk, arms, hands and a big head. Returns the head's centre too,
    so hats and hair can be put on it. */
export function humanoid(b: Body): { parts: Parts; head: V } {
  const hip = b.hip ?? 0.33;
  const lean = b.lean ?? 0;
  const wide = b.chest ?? 0.14;
  const step = b.step ?? 0.07;
  const spread = b.spread ?? 0.095;
  const head: V = [0, hip + 0.43, lean * 1.3];
  const parts: Parts = [];
  for (const side of [1, -1]) {
    const z = side * step;
    const knee: V = [side * (spread * 0.85), hip * 0.52, z * 0.5 + 0.025];
    parts.push(
      rod(b.legs, [side * 0.065, hip + 0.02, 0], knee, 0.064, 0.052),
      rod(b.legs, knee, [side * spread, 0.07, z], 0.052, 0.045),
      rod(b.boots, [side * spread, 0.04, z], [side * spread, 0.13, z], 0.056, 0.064),
      box(b.boots, [0.11, 0.062, 0.155], [side * spread, 0.033, z + 0.025], [0, side * 0.18, 0]),
    );
  }
  parts.push(
    rod(b.torso, [0, hip - 0.04, 0], [0, hip + 0.27, lean], 0.11, wide, 10, 0.74),
    ball(b.torso, wide, [0, hip + 0.26, lean], [1, 0.42, 0.74]),
    rod(b.belt ?? HIDE, [0, hip - 0.01, 0], [0, hip + 0.045, lean * 0.15], 0.123, 0.123, 10, 0.78),
  );
  const forearm = b.forearms ?? b.arms;
  for (const side of [1, -1]) {
    const hand = side === 1 ? b.lHand : b.rHand;
    const shoulder: V = [side * (wide + 0.02), hip + 0.235, lean];
    const elbow = (side === 1 ? b.lElbow : b.rElbow) ?? [
      (shoulder[0] + hand[0]) / 2 + side * 0.055,
      (shoulder[1] + hand[1]) / 2 - 0.05,
      (shoulder[2] + hand[2]) / 2 - 0.035,
    ];
    parts.push(
      ball(b.arms, 0.062, shoulder),
      rod(b.arms, shoulder, elbow, 0.052, 0.042),
      gem(forearm, 0.045, elbow),
      rod(forearm, elbow, hand, 0.042, 0.047),
      ball(b.hands ?? SKIN, 0.055, hand),
    );
  }
  parts.push(rod(b.neck ?? SKIN, [0, hip + 0.26, lean], head, 0.055));
  if (b.face !== false) {
    const [, y, z] = head;
    parts.push(ball(SKIN, 0.138, head, [1, 1, 0.96]), gem(SKIN, 0.024, [0, y - 0.032, z + 0.136]));
    for (const side of [1, -1]) parts.push(gem(DARK, 0.022, [side * 0.05, y + 0.004, z + 0.127], [0.9, 1.2, 0.6]));
  }
  return { parts, head };
}

/** A hem-to-collar robe, worn over the humanoid's legs and trunk. */
export function robe(color: Color, trim: Color): Parts {
  return [
    lathe(
      color,
      [
        [0.215, 0.045],
        [0.175, 0.16],
        [0.128, 0.33],
        [0.126, 0.38],
        [0.152, 0.52],
        [0.14, 0.58],
        [0.06, 0.63],
      ],
      0.82,
      14,
    ),
    lathe(
      trim,
      [
        [0.224, 0.035],
        [0.204, 0.09],
      ],
      0.82,
      14,
    ),
    rod(trim, [0, 0.32, 0], [0, 0.375, 0], 0.136, 0.134, 12, 0.82),
    box(trim, [0.055, 0.27, 0.02], [0, 0.19, 0.152], [-0.24, 0, 0]),
  ];
}

/** A cape from the shoulders, curving away behind. */
export function cape(color: Color, hem: number, spread: number, top: number, back: number): BufferGeometry {
  const row = (y: number, half: number, z: number): V[] => [
    [-half, y, z + 0.055],
    [-half * 0.5, y, z],
    [0, y, z - 0.012],
    [half * 0.5, y, z],
    [half, y, z + 0.055],
  ];
  return sheet(color, [row(top, 0.15, -0.105), row((top + hem) / 2, (0.15 + spread) / 2, -0.165), row(hem, spread, -back)]);
}

/** A moustache and a tapering tuft under the chin. */
export function beard(color: Color, head: V, length: number): Parts {
  const [, y, z] = head;
  return [
    ball(color, 0.085, [0, y - 0.085, z + 0.072], [1.15, 0.7, 0.72]),
    rod(color, [0, y - 0.09, z + 0.095], [0, y - 0.09 - length, z + 0.12], 0.07, 0.006, 6),
    box(color, [0.11, 0.025, 0.03], [0, y - 0.058, z + 0.135]),
  ];
}

/** A cap over the crown, tipped back so it stops at the brow. Without it a
    hood or a head of hair reads as a bald head from above, which is where
    this board is looked at from. */
export function crown(color: Color, r: number, head: V, drop = 0.85): BufferGeometry {
  const geometry = new SphereGeometry(r, 12, 3, 0, Math.PI * 2, 0, drop);
  geometry.rotateX(-0.22);
  geometry.translate(...head);
  return paint(geometry, color);
}

export function hair(color: Color, head: V): Parts {
  return [shell(color, 0.153, head, 1.25, 2.05), crown(color, 0.152, head)];
}

export function hood(color: Color, r: number, head: V, gap: number): Parts {
  return [shell(color, r, head, gap, 2.3), crown(color, r, head, 0.9)];
}

/* ----------------------------------------------------- parts of creatures */

export interface Coat {
  body: Color;
  second: Color;
  eye: Color;
  /** The body colour pushed darker or toward white, for claws and shading. */
  dim: Color;
  pale: Color;
}

/** Two glowing eyes either side of x = 0. */
export function eyes(color: Color, x: number, y: number, z: number, r = 0.028): Parts {
  return [glow(gem(color, r, [x, y, z])), glow(gem(color, r, [-x, y, z]))];
}

/** A bat or dragon wing: the bones and a scalloped membrane. */
export function membraneWing(bone: Color, skin: Color, side: number, root: V, elbow: V, tip: V, trail: V[]): Parts {
  const flip = ([x, y, z]: V): V => [x * side, y, z];
  const mid = (a: V, b: V): V => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const lead = [root, mid(root, elbow), elbow, mid(elbow, tip), tip].map(flip);
  const edge = [...trail, tip].map(flip);
  return [
    sheet(skin, [lead, edge]),
    rod(bone, flip(root), flip(elbow), 0.038, 0.028, 6),
    rod(bone, flip(elbow), flip(tip), 0.028, 0.006, 6),
    rod(bone, flip(elbow), edge[2], 0.016, 0.004, 4),
    rod(BONE, flip(elbow), flip([elbow[0], elbow[1] + 0.09, elbow[2]]), 0.022, 0.003, 4),
  ];
}

/** A clawed foot resting on the ground at `at`. */
export function paw(color: Color, claw: Color, at: V, r: number): Parts {
  const [x, , z] = at;
  const parts: Parts = [ball(color, r, [x, r * 0.62, z], [1, 0.62, 1.2])];
  for (const dx of [-0.55, 0, 0.55]) {
    parts.push(rod(claw, [x + dx * r, r * 0.34, z + r * 0.9], [x + dx * r * 1.2, r * 0.24, z + r * 1.75], r * 0.24, 0, 4));
  }
  return parts;
}

/** A bird's or an angel's wing: an arm of bone, a feather hung at each step
    along it, wide enough to overlap, and a shorter row lying over their
    roots so that no bare bone shows. `long` is the length of a feather. */
export function featherWing(bone: Color, other: Color, side: number, root: V, elbow: V, tip: V, count: number, long: number): Parts {
  const flip = ([x, y, z]: V): V => [x * side, y, z];
  const points = [root, elbow, tip].map(flip);
  const parts = tube(bone, points, long * 0.09, long * 0.05);
  parts.push(
    sheet(bone, [
      points.map(([x, y, z]): V => [x, y + long * 0.04, z + 0.004]),
      points.map(([x, y, z], i): V => [x, y - long * (0.42 - i * 0.11), z + 0.004]),
    ]),
  );
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * 2;
    const [a, b] = t < 1 ? [points[0], points[1]] : [points[1], points[2]];
    const f = t < 1 ? t : t - 1;
    const length = long * (0.66 + Math.sin((i / (count - 1)) * Math.PI) * 0.34 + i * 0.03);
    const half = long * 0.165;
    parts.push(
      plate(
        i % 2 ? bone : other,
        [[-half, 0.02], [half, 0.02], [half * 0.93, -length * 0.75], [0, -length], [-half * 0.93, -length * 0.75]],
        0.016,
        [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f - 0.01 - (i % 2) * 0.012],
        [0, 0, side * (0.05 + (i / (count - 1)) ** 2 * 0.46)],
      ),
    );
  }
  return parts;
}
