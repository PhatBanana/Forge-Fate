/**
 * The miniatures on the 3D board, built in code.
 *
 * No models and no textures: every figure is a short recipe of chunky parts
 * with a colour per part, merged into one geometry so a token is one draw
 * call. Seventeen classes and fifteen monster families is the same coverage
 * the 2D sprites have, for the same reason: nobody is sculpting 334
 * monsters, and a family, a palette and a size already tell them apart.
 *
 * The proportions are a painted tabletop miniature's, not a person's. Head,
 * hands and weapons are oversized because the board is read from ten or
 * twenty squares away, looking down. That is also why each class puts its
 * signature colour on something seen from above (a hat, a cape, a shield)
 * and why the paint is shaded into the vertices (see `assemble`).
 *
 * Space: one grid square is 1.0, feet at y = 0, facing +z. A figure facing
 * +z therefore holds its right-hand weapon on the -x side.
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
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BeastArt, BeastFamily } from '../engine/beasts';
import type { Rgb } from '../engine/gl/types';

/* ------------------------------------------------------------ the part kit */

type V = [number, number, number];
type P = [number, number];
type Parts = BufferGeometry[];

const UP = new Vector3(0, 1, 0);

/** Every part leaves here with exactly position, normal and color, which is
    what merging them needs. */
function paint(geometry: BufferGeometry, color: Color): BufferGeometry {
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
function glow(part: BufferGeometry): BufferGeometry {
  const colors = part.getAttribute('color');
  for (let i = 0; i < colors.count; i++) {
    colors.setXYZ(i, colors.getX(i) * 1.7, colors.getY(i) * 1.7, colors.getZ(i) * 1.7);
  }
  part.userData.glow = true;
  return part;
}

/** A tapered limb between two points. Limbs are placed by their ends rather
    than by angles, so joints meet and nothing floats. */
function rod(color: Color, from: V, to: V, r0: number, r1 = r0, segments = 7, flat = 1): BufferGeometry {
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
function tube(color: Color, points: V[], r0: number, r1: number, segments = 6): Parts {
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
function ball(color: Color, r: number, at: V, stretch: V = [1, 1, 1]): BufferGeometry {
  const fine = r >= 0.09;
  const geometry = new SphereGeometry(r, fine ? 12 : 8, fine ? 8 : 5);
  geometry.scale(...stretch);
  geometry.translate(...at);
  return paint(geometry, color);
}

/** A faceted lump: fur, leaves, rocks, knuckles, crystals. */
function gem(color: Color, r: number, at: V, stretch: V = [1, 1, 1]): BufferGeometry {
  const geometry = new IcosahedronGeometry(r, 0);
  geometry.scale(...stretch);
  geometry.translate(...at);
  return paint(geometry, color);
}

function box(color: Color, size: V, at: V, turn: V = [0, 0, 0]): BufferGeometry {
  const geometry = new BoxGeometry(...size);
  geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)));
  geometry.translate(...at);
  return paint(geometry, color);
}

/** A turned shape from a [radius, height] outline, bottom first. */
function lathe(color: Color, outline: P[], flat = 1, segments = 12, z = 0): BufferGeometry {
  const geometry = new LatheGeometry(
    outline.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
  geometry.scale(1, 1, flat);
  geometry.translate(0, 0, z);
  return paint(geometry, color);
}

/** A flat cut-out with a little thickness: blades, shields, feathers. */
function plate(color: Color, outline: P[], depth: number, at: V = [0, 0, 0], turn: V = [0, 0, 0]): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)));
  geometry.translate(...at);
  return paint(geometry, color);
}

/** Cloth and membrane: a grid of points, faced both ways so it never
    vanishes when the camera goes behind it. */
function sheet(color: Color, rows: V[][]): BufferGeometry {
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

function ring(color: Color, radius: number, thick: number, at: V, turn: V = [Math.PI / 2, 0, 0], arc = Math.PI * 2): BufferGeometry {
  const geometry = new TorusGeometry(radius, thick, 4, 16, arc);
  geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)));
  geometry.translate(...at);
  return paint(geometry, color);
}

/** Part of a sphere with the face side left open: hoods, hair, helmets.
    `gap` is how wide the opening is either side of straight ahead, `drop`
    how far down from the crown the shell reaches. */
function shell(color: Color, r: number, at: V, gap: number, drop: number): BufferGeometry {
  const geometry = new SphereGeometry(r, 12, 6, Math.PI / 2 + gap, Math.PI * 2 - gap * 2, 0, drop);
  geometry.translate(...at);
  return paint(geometry, color);
}

/** Moves parts built around a grip (pointing +y) into a hand, aimed. */
function held(parts: Parts, at: V, toward: V = [0, 1, 0], roll = 0): Parts {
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
function assemble(parts: Parts): BufferGeometry {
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

const hex = (value: number) => new Color(value);

/* One skin tone, as the sprites have (§67): these are game pieces, and a
   piece is not a claim about anybody's character. */
const SKIN = hex(0xe6ab7d);
const DARK = hex(0x1c1618);
const STEEL = hex(0xb9c4d6);
const IRON = hex(0x666e7e);
const GOLD = hex(0xf0bc36);
const BRASS = hex(0xc8913c);
const LEATHER = hex(0x8a542c);
const HIDE = hex(0x55331f);
const WOOD = hex(0x97642f);
const CREAM = hex(0xf2ead6);
const WHITE = hex(0xe9e7e2);
const BONE = hex(0xe4dcc0);
const FUR = hex(0x7d5a3a);

/* --------------------------------------------------------------- weapons */
/* Each is built upright around its grip at the origin; `held` aims it.
   Blades are flat in x-y, so roll 0 shows the flat to the front. */

function sword(length: number, width = 0.042, blade = STEEL, hilt = GOLD): Parts {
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
function greataxe(): Parts {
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

function mace(): Parts {
  const parts: Parts = [rod(WOOD, [0, -0.08, 0], [0, 0.22, 0], 0.022), gem(IRON, 0.085, [0, 0.27, 0])];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    parts.push(box(STEEL, [0.036, 0.11, 0.07], [Math.sin(a) * 0.065, 0.27, Math.cos(a) * 0.065], [0, a, 0]));
  }
  parts.push(rod(GOLD, [0, 0.33, 0], [0, 0.4, 0], 0.025, 0, 5));
  return parts;
}

/** A staff that stands `below` under the hand and `above` over it. */
function staff(below: number, above: number, wood = WOOD): Parts {
  return [rod(wood, [0, -below, 0], [0, above, 0], 0.022, 0.026), gem(BRASS, 0.032, [0, -below + 0.03, 0])];
}

function javelin(below: number, above: number): Parts {
  return [
    rod(WOOD, [0, -below, 0], [0, above, 0], 0.015),
    rod(STEEL, [0, above, 0], [0, above + 0.11, 0], 0.042, 0, 4),
    rod(HIDE, [0, above - 0.04, 0], [0, above, 0], 0.024),
  ];
}

/** A round shield facing +z, turned by whoever carries it. */
function roundShield(face: Color, rim: Color, r: number, at: V, turn: number): Parts {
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
function flame(color: Color, hot: Color, at: V, size: number): Parts {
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

interface Body {
  torso: Color;
  legs: Color;
  boots: Color;
  arms: Color;
  /** Below the elbow, when it differs: bare arms, bracers, gauntlets. */
  forearms?: Color;
  hands?: Color;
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
function humanoid(b: Body): { parts: Parts; head: V } {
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
  parts.push(rod(SKIN, [0, hip + 0.26, lean], head, 0.055));
  if (b.face !== false) {
    const [, y, z] = head;
    parts.push(ball(SKIN, 0.138, head, [1, 1, 0.96]), gem(SKIN, 0.024, [0, y - 0.032, z + 0.136]));
    for (const side of [1, -1]) parts.push(gem(DARK, 0.022, [side * 0.05, y + 0.004, z + 0.127], [0.9, 1.2, 0.6]));
  }
  return { parts, head };
}

/** A hem-to-collar robe, worn over the humanoid's legs and trunk. */
function robe(color: Color, trim: Color): Parts {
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
function cape(color: Color, hem: number, spread: number, top: number, back: number): BufferGeometry {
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
function beard(color: Color, head: V, length: number): Parts {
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
function crown(color: Color, r: number, head: V, drop = 0.85): BufferGeometry {
  const geometry = new SphereGeometry(r, 12, 3, 0, Math.PI * 2, 0, drop);
  geometry.rotateX(-0.22);
  geometry.translate(...head);
  return paint(geometry, color);
}

function hair(color: Color, head: V): Parts {
  return [shell(color, 0.153, head, 1.25, 2.05), crown(color, 0.152, head)];
}

function hood(color: Color, r: number, head: V, gap: number): Parts {
  return [shell(color, r, head, gap, 2.3), crown(color, r, head, 0.9)];
}

/* ------------------------------------------------------------ the classes */

const HEROES: Record<string, () => Parts> = {
  /* Backpack boiler, goggles, one oversized brass gauntlet and a spanner. */
  artificer() {
    const coat = hex(0xc4702c);
    const teal = hex(0x2f9495);
    const amber = hex(0xffc24a);
    const { parts, head } = humanoid({ torso: coat, legs: HIDE, boots: DARK, arms: coat, forearms: LEATHER, hands: HIDE, rHand: [-0.27, 0.46, 0.13], lHand: [0.27, 0.4, 0.14] });
    parts.push(
      box(teal, [0.16, 0.25, 0.035], [0, 0.4, 0.1], [-0.08, 0, 0]),
      ...hair(HIDE, head),
      rod(LEATHER, [0, head[1] + 0.06, 0], [0, head[1] + 0.095, 0], 0.142, 0.136, 12),
      /* the pack */
      box(LEATHER, [0.36, 0.29, 0.16], [0, 0.53, -0.178]),
      box(HIDE, [0.38, 0.05, 0.18], [0, 0.69, -0.19]),
      rod(BRASS, [-0.14, 0.47, -0.27], [-0.14, 0.8, -0.27], 0.066, 0.066, 8),
      glow(gem(amber, 0.062, [-0.14, 0.85, -0.27])),
      rod(IRON, [0.13, 0.6, -0.23], [0.19, 0.97, -0.25], 0.028),
      rod(BRASS, [0.188, 0.96, -0.25], [0.196, 1.01, -0.251], 0.048),
      ring(BRASS, 0.065, 0.022, [0.06, 0.49, -0.28], [0, 0, 0]),
      /* gauntlet */
      rod(BRASS, [0.232, 0.455, 0.075], [0.285, 0.39, 0.165], 0.065, 0.085, 8),
      gem(BRASS, 0.082, [0.29, 0.38, 0.17]),
      glow(gem(amber, 0.035, [0.29, 0.39, 0.245])),
    );
    for (const side of [1, -1]) {
      parts.push(
        ring(BRASS, 0.042, 0.017, [side * 0.052, head[1] + 0.085, 0.132], [-0.3, 0, 0]),
        gem(teal, 0.034, [side * 0.052, head[1] + 0.085, 0.13], [1, 1, 0.5]),
      );
    }
    const spanner: Parts = [
      rod(STEEL, [0, -0.1, 0], [0, 0.27, 0], 0.028),
      ring(STEEL, 0.07, 0.03, [0, 0.33, 0], [0, 0, Math.PI * 0.72], Math.PI * 1.56),
      gem(STEEL, 0.038, [0, -0.11, 0]),
    ];
    parts.push(...held(spanner, [-0.27, 0.46, 0.13], [-0.25, 1, 0.1]));
    return parts;
  },

  /* Bare, broad, red-haired, with an axe cocked over one shoulder. */
  barbarian() {
    const mane = hex(0xc2491d);
    const { parts, head } = humanoid({ torso: SKIN, legs: HIDE, boots: FUR, arms: SKIN, chest: 0.175, spread: 0.125, rHand: [-0.26, 0.55, 0.14], lHand: [0.29, 0.38, 0.12] });
    parts.push(
      /* chest and belly, so bare skin does not read as a shirt */
      ball(SKIN, 0.072, [0.07, 0.53, 0.085], [1.15, 0.8, 0.6]),
      ball(SKIN, 0.072, [-0.07, 0.53, 0.085], [1.15, 0.8, 0.6]),
      box(hex(0xa96d4c), [0.012, 0.11, 0.012], [0, 0.42, 0.102]),
      /* kilt, straps and pelt */
      lathe(FUR, [[0.19, 0.2], [0.135, 0.36]], 0.82, 9),
      box(HIDE, [0.05, 0.36, 0.028], [0, 0.48, 0.12], [-0.06, 0, 0.7]),
      gem(BRASS, 0.04, [0, 0.345, 0.12], [1, 1, 0.5]),
      rod(HIDE, [-0.245, 0.47, 0.1], [-0.268, 0.535, 0.135], 0.056, 0.058),
      rod(HIDE, [0.252, 0.425, 0.075], [0.285, 0.385, 0.115], 0.056, 0.058),
      ball(FUR, 0.085, [0.175, 0.6, -0.02], [1.15, 0.85, 1.1]),
      gem(FUR, 0.068, [0.245, 0.575, -0.04]),
      gem(FUR, 0.07, [0.11, 0.6, -0.1]),
      gem(FUR, 0.06, [0.03, 0.57, -0.13]),
      /* hair */
      ...hair(mane, head),
      ...beard(mane, head, 0.11),
    );
    for (let i = 0; i < 5; i++) {
      const z = 0.085 - i * 0.055;
      const y = head[1] + 0.14 - (i - 1) ** 2 * 0.014;
      parts.push(rod(mane, [0, y - 0.05, z], [0, y + 0.085, z - 0.045], 0.045, 0.004, 5));
    }
    parts.push(...held(greataxe(), [-0.26, 0.55, 0.14], [-0.22, 1, -0.38], -0.35));
    return parts;
  },

  /* Lute across the body, plumed beret, motley legs. */
  bard() {
    const plum = hex(0x9b3d86);
    const feather = hex(0xff7aa8);
    const { parts, head } = humanoid({ torso: plum, legs: plum, boots: HIDE, arms: GOLD, forearms: plum, belt: GOLD, rHand: [-0.07, 0.42, 0.21], lHand: [0.24, 0.55, 0.17], step: 0.09 });
    /* one leg gold */
    parts.push(rod(GOLD, [-0.065, 0.33, 0], [-0.081, 0.17, -0.01], 0.067, 0.057), rod(GOLD, [-0.081, 0.17, -0.01], [-0.093, 0.12, -0.055], 0.057, 0.052));
    for (const side of [1, -1]) parts.push(ball(GOLD, 0.08, [side * 0.165, 0.57, 0], [1, 0.8, 1]));
    const lute: Parts = [
      ball(hex(0xd99a4a), 0.12, [0, 0, 0], [1, 1.2, 0.45]),
      gem(DARK, 0.04, [0, 0.01, 0.05], [1, 1, 0.3]),
      box(HIDE, [0.05, 0.25, 0.032], [0, 0.23, 0.015]),
      box(HIDE, [0.075, 0.09, 0.032], [0, 0.37, -0.015], [-0.6, 0, 0]),
      box(CREAM, [0.012, 0.36, 0.008], [0, 0.14, 0.058]),
    ];
    parts.push(
      ...held(lute, [0.0, 0.42, 0.17], [1, 0.62, 0]),
      ...hair(LEATHER, head),
      ball(plum, 0.17, [-0.03, head[1] + 0.125, -0.02], [1.08, 0.42, 1.08]),
      rod(GOLD, [-0.01, head[1] + 0.09, -0.005], [-0.015, head[1] + 0.12, -0.01], 0.145, 0.15, 12),
      ...tube(feather, [[-0.1, head[1] + 0.13, 0.02], [-0.18, head[1] + 0.25, -0.05], [-0.19, head[1] + 0.3, -0.17], [-0.17, head[1] + 0.27, -0.28]], 0.048, 0.01, 5),
      cape(hex(0xd9a93a), 0.2, 0.2, 0.58, 0.21),
    );
    return parts;
  },

  /* White and gold, hooded, sun on the shield, mace aloft. */
  cleric() {
    const { parts, head } = humanoid({ torso: WHITE, legs: WHITE, boots: LEATHER, arms: WHITE, forearms: STEEL, hands: STEEL, belt: GOLD, rHand: [-0.29, 0.66, 0.1], lHand: [0.22, 0.4, 0.17] });
    parts.push(
      ...robe(WHITE, GOLD),
      ...hood(WHITE, 0.165, head, 0.95),
      ring(GOLD, 0.142, 0.022, [0, head[1] + 0.105, head[2]], [Math.PI / 2 - 0.22, 0, 0]),
      lathe(GOLD, [[0.205, 0.53], [0.09, 0.625]], 0.82, 14),
      ...roundShield(hex(0x2e58a8), GOLD, 0.15, [0.25, 0.42, 0.215], 0.3),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      parts.push(box(GOLD, [0.022, 0.075, 0.015], [0.257 + Math.sin(a) * 0.07, 0.42 + Math.cos(a) * 0.07, 0.242 - Math.sin(a) * 0.021], [0, 0.3, -a]));
    }
    parts.push(...held(mace(), [-0.29, 0.66, 0.1], [-0.12, 1, 0.1]));
    return parts;
  },

  /* Antlers, a mantle of leaves and a living staff. */
  druid() {
    const moss = hex(0x4f7d2e);
    const leaf = hex(0x8fbf3a);
    const horn = hex(0xd8c094);
    const { parts, head } = humanoid({ torso: moss, legs: HIDE, boots: HIDE, arms: moss, forearms: LEATHER, rHand: [-0.28, 0.48, 0.12], lHand: [0.24, 0.46, 0.2] });
    parts.push(...robe(moss, LEATHER), ...hood(LEATHER, 0.158, head, 1.0), ...beard(hex(0x8d6a3f), head, 0.1));
    for (const side of [1, -1]) {
      const root: V = [side * 0.08, head[1] + 0.1, -0.02];
      const fork: V = [side * 0.2, head[1] + 0.23, -0.05];
      parts.push(
        ...tube(horn, [root, fork, [side * 0.21, head[1] + 0.38, -0.02]], 0.032, 0.008, 5),
        rod(horn, fork, [side * 0.33, head[1] + 0.29, -0.07], 0.022, 0.006, 5),
        rod(horn, [side * 0.14, head[1] + 0.165, -0.035], [side * 0.16, head[1] + 0.27, 0.07], 0.018, 0.005, 5),
      );
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      parts.push(gem(i % 2 ? leaf : moss, 0.075, [Math.sin(a) * 0.16, 0.585 - (i % 2) * 0.02, Math.cos(a) * 0.11], [1, 0.55, 1]));
    }
    /* a crook that curls over, with a seed of light in it */
    const crook: Parts = [
      ...staff(0.46, 0.4),
      ...tube(WOOD, [[0, 0.38, 0], [0.09, 0.47, 0], [0.07, 0.57, 0], [-0.03, 0.57, 0]], 0.028, 0.012),
      glow(gem(hex(0xb6ff5a), 0.05, [0.01, 0.47, 0])),
      gem(leaf, 0.05, [-0.05, 0.39, 0.01]),
      gem(leaf, 0.045, [0.11, 0.52, 0]),
    ];
    parts.push(...held(crook, [-0.28, 0.48, 0.12]));
    return parts;
  },

  /* Plate, red crest, a heater shield, sword up. */
  fighter() {
    const red = hex(0xb8302c);
    const { parts, head } = humanoid({ torso: STEEL, legs: IRON, boots: IRON, arms: STEEL, forearms: IRON, hands: IRON, chest: 0.155, rHand: [-0.29, 0.6, 0.13], lHand: [0.22, 0.43, 0.17], face: false });
    parts.push(
      box(red, [0.14, 0.27, 0.03], [0, 0.33, 0.115], [-0.04, 0, 0]),
      ball(STEEL, 0.152, head, [1, 1, 1]),
      box(DARK, [0.17, 0.034, 0.03], [0, head[1] + 0.005, 0.142]),
      box(IRON, [0.028, 0.11, 0.03], [0, head[1] - 0.04, 0.147]),
      plate(red, [[-0.13, 0], [-0.17, 0.09], [-0.09, 0.17], [0.04, 0.16], [0.11, 0.07], [0.09, 0]], 0.055, [0, head[1] + 0.125, -0.02], [0, -Math.PI / 2, 0]),
    );
    for (const side of [1, -1]) parts.push(ball(STEEL, 0.088, [side * 0.195, 0.585, 0], [1, 0.75, 1]), ring(GOLD, 0.075, 0.012, [side * 0.2, 0.57, 0]));
    const heater: P[] = [[-0.14, 0.15], [0.14, 0.15], [0.135, -0.03], [0, -0.19], [-0.135, -0.03]];
    parts.push(
      plate(STEEL, heater, 0.035, [0.23, 0.42, 0.215], [0, 0.28, 0]),
      plate(red, heater.map(([x, y]): P => [x * 0.78, y * 0.78]), 0.02, [0.239, 0.42, 0.234], [0, 0.28, 0]),
      gem(GOLD, 0.045, [0.245, 0.43, 0.25], [1, 1, 0.5]),
      ...held(sword(0.46), [-0.29, 0.6, 0.13], [-0.2, 1, 0.12]),
    );
    return parts;
  },

  /* Orange wraps, red sash, long staff at the back, palm forward. */
  monk() {
    const saffron = hex(0xe8871f);
    const sash = hex(0xa82c22);
    const { parts, head } = humanoid({ torso: saffron, legs: hex(0x6b3a22), boots: SKIN, arms: SKIN, forearms: sash, chest: 0.13, belt: sash, rHand: [-0.27, 0.45, -0.02], lHand: [0.11, 0.54, 0.29], lElbow: [0.24, 0.47, 0.1], step: 0.13, spread: 0.13, hip: 0.3 });
    parts.push(
      box(SKIN, [0.07, 0.16, 0.02], [0.02, 0.45, 0.096], [-0.02, 0, -0.45]),
      lathe(saffron, [[0.175, 0.2], [0.122, 0.31]], 0.82, 10),
      box(sash, [0.075, 0.19, 0.025], [-0.07, 0.22, 0.13], [-0.25, 0, -0.12]),
      box(sash, [0.06, 0.16, 0.025], [0.0, 0.23, 0.135], [-0.25, 0, 0.14]),
      ball(DARK, 0.055, [0, head[1] + 0.145, -0.05]),
      ring(sash, 0.035, 0.016, [0, head[1] + 0.13, -0.045]),
      ring(sash, 0.127, 0.018, [0, head[1] + 0.06, 0]),
      /* banded ends, built with the staff so they stay on it */
      ...held([...staff(0.42, 0.55, hex(0xb9803c)), gem(sash, 0.038, [0, 0.55, 0]), gem(sash, 0.038, [0, -0.4, 0])], [-0.27, 0.45, -0.02], [-0.02, 1, -0.3]),
    );
    return parts;
  },

  /* Gold plate, winged helm, blue cape, greatsword planted point down. */
  paladin() {
    const gold = hex(0xe6b84a);
    const blue = hex(0x2a57c0);
    const { parts, head } = humanoid({ torso: gold, legs: gold, boots: GOLD, arms: gold, hands: WHITE, chest: 0.16, rHand: [-0.045, 0.545, 0.23], lHand: [0.045, 0.49, 0.23], rElbow: [-0.21, 0.4, 0.09], lElbow: [0.21, 0.39, 0.09], step: 0.05, spread: 0.11 });
    parts.push(
      cape(blue, 0.05, 0.28, 0.6, 0.27),
      box(blue, [0.19, 0.31, 0.03], [0, 0.3, 0.12], [-0.05, 0, 0]),
      gem(GOLD, 0.045, [0, 0.47, 0.13], [1, 1.4, 0.4]),
      shell(gold, 0.157, head, 0.75, 2.2),
      ...tube(blue, [[0, head[1] + 0.14, 0.04], [0, head[1] + 0.25, -0.04], [0, head[1] + 0.2, -0.16]], 0.05, 0.012, 5),
    );
    for (const side of [1, -1]) {
      parts.push(ball(GOLD, 0.1, [side * 0.205, 0.59, 0], [1, 0.7, 1]));
      parts.push(plate(WHITE, [[0, -0.03], [side * 0.08, 0.02], [side * 0.17, 0.16], [side * 0.09, 0.12], [side * 0.1, 0.08], [side * 0.02, 0.06]], 0.025, [side * 0.14, head[1] + 0.02, -0.02], [0, side * 0.45, 0]));
    }
    parts.push(...held(sword(0.53, 0.056, WHITE), [0, 0.565, 0.235], [0, -1, 0]));
    return parts;
  },

  /* Hood, cloak, longbow and a quiver bristling over one shoulder. */
  ranger() {
    const green = hex(0x35703a);
    const fletch = hex(0xe8d8a0);
    const { parts, head } = humanoid({ torso: LEATHER, legs: hex(0x4d5a2e), boots: HIDE, arms: green, forearms: HIDE, rHand: [-0.23, 0.42, 0.13], lHand: [0.26, 0.5, 0.2], step: 0.1 });
    parts.push(
      ...hood(green, 0.17, head, 0.95),
      rod(green, [0, head[1] + 0.09, -0.12], [0, head[1] + 0.02, -0.24], 0.07, 0.004, 6),
      lathe(green, [[0.2, 0.52], [0.075, 0.645]], 0.85, 12),
      cape(green, 0.17, 0.21, 0.58, 0.22),
      rod(HIDE, [-0.02, 0.33, -0.2], [-0.18, 0.67, -0.2], 0.055, 0.068, 8),
    );
    for (const [dx, dz] of [[0, 0], [-0.05, 0.03], [0.04, -0.02]]) {
      parts.push(rod(WOOD, [-0.16 + dx, 0.62, -0.2 + dz], [-0.25 + dx, 0.82, -0.2 + dz], 0.01), gem(fletch, 0.04, [-0.255 + dx, 0.83, -0.2 + dz], [0.6, 1.3, 0.6]));
    }
    /* the bow: an arc with its string, turned so it shows from the front */
    const half = 1.15;
    const r = 0.38;
    const end = r * Math.cos(half) - r;
    const bow: Parts = [
      ring(WOOD, r, 0.022, [-r, 0, 0], [0, 0, -half], half * 2),
      rod(CREAM, [end, -r * Math.sin(half), 0], [end, r * Math.sin(half), 0], 0.006, 0.006, 4),
      rod(HIDE, [0, -0.05, 0], [0, 0.05, 0], 0.034),
    ];
    for (const part of bow) part.rotateY(-0.75);
    parts.push(...held(bow, [0.26, 0.5, 0.2]));
    /* an arrow ready in the other hand */
    parts.push(...held(javelin(0.1, 0.22), [-0.23, 0.42, 0.13], [0.35, 0.15, 1]));
    return parts;
  },

  /* Low, hooded and masked, a blade in each hand. */
  rogue() {
    const black = hex(0x3b3a4a);
    const violet = hex(0x7a3d9c);
    const { parts, head } = humanoid({ torso: black, legs: hex(0x2c2b38), boots: DARK, arms: black, forearms: HIDE, hands: DARK, belt: violet, chest: 0.135, rHand: [-0.2, 0.4, 0.26], lHand: [0.3, 0.36, 0.02], hip: 0.27, lean: 0.07, step: 0.13, spread: 0.13 });
    const [, y, z] = head;
    parts.push(
      ...hood(black, 0.175, [0, y + 0.008, z - 0.005], 0.9),
      rod(black, [0, y + 0.11, z - 0.1], [0, y + 0.05, z - 0.25], 0.07, 0.004, 6),
      ball(violet, 0.125, [0, y - 0.055, z + 0.04], [1, 0.55, 0.95]),
      lathe(violet, [[0.175, 0.47], [0.07, 0.585]], 0.85, 10, 0.045),
      ...tube(violet, [[0.04, 0.55, -0.08], [0.12, 0.47, -0.19], [0.14, 0.34, -0.25]], 0.045, 0.012, 4),
      box(violet, [0.06, 0.15, 0.025], [0.05, 0.2, 0.12], [-0.3, 0, 0]),
      ...held(sword(0.3, 0.036), [-0.2, 0.4, 0.26], [-0.25, 0.8, 0.55], -0.3),
      ...held(sword(0.29, 0.036), [0.3, 0.36, 0.02], [0.5, -0.5, -0.55], 0.6),
    );
    return parts;
  },

  /* No hat, wild hair, a fire in each raised hand. */
  sorcerer() {
    const crimson = hex(0xbb2b25);
    const ember = hex(0xff7a1e);
    const white = hex(0xffe08a);
    const locks = hex(0x2a1a20);
    const { parts, head } = humanoid({ torso: crimson, legs: hex(0x5a1c22), boots: DARK, arms: crimson, forearms: SKIN, belt: GOLD, rHand: [-0.34, 0.66, 0.1], lHand: [0.33, 0.55, 0.19] });
    parts.push(
      lathe(crimson, [[0.2, 0.1], [0.135, 0.3], [0.12, 0.36]], 0.82, 12),
      lathe(ember, [[0.21, 0.09], [0.195, 0.135]], 0.82, 12),
      box(GOLD, [0.04, 0.24, 0.02], [0, 0.46, 0.11]),
      ...hair(locks, head),
    );
    for (const [x, z, h] of [[0, -0.02, 0.24], [0.09, -0.04, 0.19], [-0.09, -0.04, 0.19], [0.05, -0.11, 0.17], [-0.05, -0.11, 0.17]]) {
      parts.push(rod(locks, [x, head[1] + 0.08, z], [x * 2, head[1] + 0.05 + h, z * 2.4], 0.065, 0.004, 5));
    }
    for (const side of [1, -1]) parts.push(plate(ember, [[0, 0], [side * 0.13, 0.04], [side * 0.11, 0.14]], 0.03, [side * 0.08, 0.59, -0.09]));
    parts.push(...flame(ember, white, [-0.345, 0.755, 0.11], 0.095), ...flame(ember, white, [0.335, 0.645, 0.2], 0.08));
    return parts;
  },

  /* High spiked collar, horns, grimoire, and something green in one hand. */
  warlock() {
    const violet = hex(0x56237a);
    const black = hex(0x221a2c);
    const sick = hex(0x6dff5c);
    const { parts, head } = humanoid({ torso: violet, legs: black, boots: DARK, arms: violet, forearms: black, belt: black, rHand: [-0.32, 0.62, 0.13], lHand: [0.2, 0.43, 0.2] });
    parts.push(...robe(violet, black), ...hair(black, head));
    for (const side of [1, -1]) {
      parts.push(
        /* the collar stands behind the head */
        sheet(violet, [
          [[0, 0.6, -0.11], [side * 0.14, 0.6, -0.06]],
          [[side * 0.02, 0.8, -0.2], [side * 0.3, 0.93, -0.1]],
        ]),
        rod(black, [side * 0.14, 0.6, -0.065], [side * 0.3, 0.93, -0.1], 0.02, 0.006, 5),
        ...tube(BONE, [[side * 0.075, head[1] + 0.1, 0.05], [side * 0.15, head[1] + 0.19, 0.03], [side * 0.14, head[1] + 0.29, -0.05]], 0.036, 0.005, 5),
      );
    }
    parts.push(
      box(black, [0.16, 0.2, 0.07], [0.19, 0.42, 0.22], [-0.25, -0.2, 0.1]),
      box(CREAM, [0.14, 0.18, 0.05], [0.198, 0.425, 0.232], [-0.25, -0.2, 0.1]),
      box(violet, [0.155, 0.195, 0.015], [0.2, 0.425, 0.262], [-0.25, -0.2, 0.1]),
      glow(gem(sick, 0.03, [0.202, 0.43, 0.272], [1, 1, 0.4])),
      glow(gem(sick, 0.09, [-0.335, 0.75, 0.14])),
      glow(ring(sick, 0.13, 0.011, [-0.335, 0.75, 0.14], [1.2, 0.4, 0])),
    );
    for (const [dx, dy, dz] of [[-0.12, 0.13, 0], [0.02, 0.19, 0.03], [0.11, 0.11, -0.05]]) {
      parts.push(glow(rod(sick, [-0.335 + dx * 0.3, 0.77 + dy * 0.2, 0.14 + dz * 0.3], [-0.335 + dx, 0.77 + dy, 0.14 + dz], 0.035, 0.003, 5)));
    }
    return parts;
  },

  /* The hat, the beard, the staff. */
  wizard() {
    const blue = hex(0x2f4db5);
    const trim = hex(0xd9b648);
    const { parts, head } = humanoid({ torso: blue, legs: blue, boots: HIDE, arms: blue, forearms: blue, belt: trim, rHand: [-0.28, 0.5, 0.15], lHand: [0.2, 0.47, 0.22] });
    const brim = head[1] + 0.085;
    parts.push(
      ...robe(blue, trim),
      ...hair(WHITE, head),
      ...beard(WHITE, head, 0.25),
      rod(blue, [0, brim, -0.02], [0, brim + 0.03, -0.028], 0.255, 0.23, 16),
      rod(trim, [0, brim + 0.02, -0.025], [0, brim + 0.065, -0.035], 0.14, 0.132, 12),
      ...tube(blue, [[0, brim + 0.03, -0.025], [0, brim + 0.2, -0.05], [0.03, brim + 0.31, -0.13], [0.1, brim + 0.33, -0.21]], 0.138, 0.008, 9),
      /* bell cuffs */
      rod(blue, [-0.24, 0.47, 0.07], [-0.28, 0.5, 0.15], 0.045, 0.078, 8),
      rod(blue, [0.2, 0.46, 0.11], [0.2, 0.47, 0.22], 0.045, 0.078, 8),
      ...held(staff(0.47, 0.42), [-0.28, 0.5, 0.15]),
      glow(gem(hex(0x7ad8ff), 0.075, [-0.28, 1.0, 0.15], [0.85, 1.35, 0.85])),
    );
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      parts.push(rod(trim, [-0.28, 0.91, 0.15], [-0.28 + Math.sin(a) * 0.065, 1.01, 0.15 + Math.cos(a) * 0.065], 0.017, 0.005, 4));
    }
    return parts;
  },

  /* A duellist in a long coat: wide hat, pistol up, pact blade out. */
  reckoner() {
    const coat = hex(0x6a3f36);
    const amber = hex(0xffc043);
    const { parts, head } = humanoid({ torso: coat, legs: hex(0x2e2a30), boots: DARK, arms: coat, belt: BRASS, rHand: [-0.27, 0.62, 0.15], lHand: [0.25, 0.43, 0.14], step: 0.11 });
    const brim = head[1] + 0.095;
    for (const side of [1, -1]) {
      parts.push(
        /* coat tails and lapels */
        sheet(coat, [
          [[side * 0.01, 0.34, -0.1], [side * 0.13, 0.34, -0.05]],
          [[side * 0.05, 0.1, -0.2], [side * 0.24, 0.12, -0.1]],
        ]),
        plate(BRASS, [[0, 0], [side * 0.075, 0.015], [0, -0.14]], 0.02, [0, 0.58, 0.115], [-0.1, 0, 0]),
      );
    }
    parts.push(
      lathe(coat, [[0.16, 0.56], [0.1, 0.66]], 0.82, 10),
      rod(DARK, [0, brim, 0], [0, brim + 0.025, 0], 0.26, 0.26, 16),
      rod(DARK, [0, brim + 0.02, 0], [0, brim + 0.13, -0.01], 0.135, 0.11, 12),
      rod(BRASS, [0, brim + 0.025, 0], [0, brim + 0.065, -0.004], 0.14, 0.131, 12),
      ...hair(HIDE, head),
      /* the clock on the chest */
      rod(BRASS, [0, 0.48, 0.1], [0, 0.48, 0.13], 0.055, 0.055, 10),
      rod(CREAM, [0, 0.48, 0.13], [0, 0.48, 0.138], 0.04, 0.04, 10),
      box(DARK, [0.008, 0.035, 0.006], [0, 0.495, 0.14]),
      box(DARK, [0.028, 0.008, 0.006], [0.012, 0.48, 0.14]),
      /* the ledger at the hip */
      box(hex(0x8c2f2a), [0.055, 0.15, 0.12], [0.16, 0.29, -0.02], [0, 0.2, 0.1]),
      box(CREAM, [0.058, 0.13, 0.105], [0.162, 0.29, -0.012], [0, 0.2, 0.1]),
    );
    /* barrel up +y, the grip kicked out under it: the L is what says pistol */
    const pistol: Parts = [
      box(WOOD, [0.15, 0.065, 0.055], [-0.055, -0.015, 0], [0, 0, 0.45]),
      gem(BRASS, 0.04, [-0.125, -0.05, 0]),
      box(WOOD, [0.062, 0.2, 0.055], [-0.004, 0.08, 0]),
      rod(IRON, [0.012, 0.09, 0], [0.012, 0.31, 0], 0.034),
      rod(BRASS, [0.012, 0.29, 0], [0.012, 0.34, 0], 0.052, 0.058),
      box(BRASS, [0.06, 0.05, 0.07], [0.022, 0.05, 0]),
      box(IRON, [0.05, 0.022, 0.025], [0.058, 0.085, 0], [0, 0, -0.6]),
      ring(BRASS, 0.035, 0.01, [-0.045, 0.045, 0], [0, 0, 0]),
    ];
    parts.push(
      ...held(pistol, [-0.27, 0.62, 0.15], [-0.45, 0.85, 0.15]),
      ...held([...sword(0.38, 0.028, STEEL, BRASS), glow(box(amber, [0.012, 0.25, 0.032], [0, 0.2, 0]))], [0.25, 0.43, 0.14], [0.3, 0.7, 0.55], 0.6),
    );
    return parts;
  },

  /* Light leathers, short flying cloak, javelin cocked to throw. */
  harrier() {
    const slate = hex(0x55708a);
    const teal = hex(0x22b49a);
    const { parts, head } = humanoid({ torso: slate, legs: HIDE, boots: LEATHER, arms: SKIN, forearms: LEATHER, belt: LEATHER, chest: 0.13, rHand: [-0.27, 0.82, -0.04], lHand: [0.24, 0.55, 0.26], rElbow: [-0.3, 0.6, -0.06], step: 0.13, spread: 0.11, lean: 0.035 });
    parts.push(
      box(LEATHER, [0.055, 0.37, 0.03], [0, 0.46, 0.125], [0.05, 0, -0.62]),
      ball(teal, 0.09, [0.165, 0.595, 0.03], [1.1, 0.75, 1.1]),
      lathe(teal, [[0.17, 0.54], [0.08, 0.63]], 0.85, 10, 0.03),
      /* short cloak, lifted by the run */
      sheet(teal, [
        [[-0.13, 0.6, -0.08], [0, 0.6, -0.11], [0.13, 0.6, -0.08]],
        [[-0.2, 0.46, -0.25], [0.02, 0.5, -0.28], [0.21, 0.45, -0.23]],
        [[-0.21, 0.3, -0.38], [0.05, 0.4, -0.43], [0.27, 0.3, -0.34]],
      ]),
      ...hair(hex(0x3c2a1c), head),
      rod(teal, [0, head[1] + 0.045, head[2]], [0, head[1] + 0.09, head[2]], 0.158, 0.153, 12),
      ...tube(teal, [[0.04, head[1] + 0.07, -0.1], [0.1, head[1] + 0.03, -0.22], [0.12, head[1] - 0.06, -0.3]], 0.034, 0.008, 4),
      ...held(javelin(0.42, 0.23), [-0.28, 0.82, -0.02], [-0.62, 0.28, 0.73]),
      /* two spares slung on the back */
      rod(HIDE, [0.06, 0.34, -0.12], [0.15, 0.6, -0.17], 0.05, 0.065, 8),
      ...held(javelin(0.28, 0.34), [0.09, 0.46, -0.17], [0.42, 1, -0.12]),
      ...held(javelin(0.28, 0.34), [0.14, 0.45, -0.2], [0.14, 1, -0.2]),
    );
    return parts;
  },

  /* A commander: banner overhead, sword pointing the way. */
  marshal() {
    const red = hex(0xb3302e);
    const navy = hex(0x27305c);
    const { parts, head } = humanoid({ torso: red, legs: navy, boots: DARK, arms: red, forearms: navy, hands: WHITE, belt: GOLD, chest: 0.155, rHand: [-0.26, 0.54, 0.23], lHand: [0.27, 0.52, 0.06] });
    parts.push(
      cape(navy, 0.18, 0.23, 0.59, 0.24),
      lathe(red, [[0.17, 0.18], [0.12, 0.33]], 0.82, 10),
      box(GOLD, [0.035, 0.27, 0.02], [0, 0.46, 0.115]),
      ...hair(HIDE, head),
      ball(navy, 0.158, [0, head[1] + 0.07, -0.01], [1, 0.62, 1]),
      box(DARK, [0.2, 0.022, 0.09], [0, head[1] + 0.065, 0.14], [0.18, 0, 0]),
      rod(GOLD, [0, head[1] + 0.06, -0.01], [0, head[1] + 0.1, -0.012], 0.158, 0.15, 12),
      ...tube(GOLD, [[0, head[1] + 0.16, 0.06], [0, head[1] + 0.23, -0.03], [0, head[1] + 0.19, -0.13]], 0.035, 0.012, 5),
    );
    for (const side of [1, -1]) parts.push(ball(GOLD, 0.085, [side * 0.195, 0.595, 0], [1.1, 0.5, 1]), rod(GOLD, [side * 0.245, 0.585, 0], [side * 0.26, 0.53, 0], 0.035, 0.02, 6));
    const x = 0.27;
    const z = 0.06;
    const hang = (y: number, out: number, sag: number): V => [x - out, y, z - sag];
    parts.push(
      rod(WOOD, [x, 0.02, z], [x, 1.46, z], 0.024),
      gem(GOLD, 0.05, [x, 1.49, z], [0.8, 1.5, 0.8]),
      rod(GOLD, [x + 0.02, 1.4, z], [x - 0.44, 1.4, z], 0.018),
      sheet(red, [
        [hang(1.39, 0.01, 0), hang(1.39, 0.22, 0.04), hang(1.39, 0.43, 0)],
        [hang(0.99, 0.01, 0), hang(1.07, 0.22, 0.05), hang(0.96, 0.43, 0.01)],
      ]),
      /* the device, on both faces of the flag */
      box(GOLD, [0.11, 0.11, 0.06], [x - 0.22, 1.22, z - 0.042], [0, 0, Math.PI / 4]),
      ...held(sword(0.38), [-0.26, 0.54, 0.23], [-0.26, 0.9, 0.3], 0.3),
    );
    return parts;
  },

  /* Wrapped, third eye lit, a fan of crystals floating behind the head. */
  adept() {
    const violet = hex(0x7a4a9e);
    const wrap = hex(0xbfc0d2);
    const psi = hex(0xff6ff0);
    const { parts, head } = humanoid({ torso: violet, legs: violet, boots: wrap, arms: violet, belt: wrap, chest: 0.13, rHand: [-0.155, 0.76, 0.09], lHand: [0.27, 0.54, 0.23], rElbow: [-0.3, 0.6, 0.06] });
    parts.push(
      lathe(violet, [[0.19, 0.13], [0.125, 0.33]], 0.82, 10),
      rod(wrap, [-0.205, 0.718, 0.08], [-0.17, 0.748, 0.088], 0.053, 0.055),
      rod(wrap, [0.262, 0.52, 0.185], [0.267, 0.534, 0.215], 0.05, 0.052),
      box(wrap, [0.06, 0.34, 0.025], [0, 0.47, 0.106], [0, 0, 0.6]),
      box(wrap, [0.09, 0.24, 0.02], [0, 0.21, 0.155], [-0.2, 0, 0]),
      ...hood(wrap, 0.15, head, 1.25),
      glow(gem(psi, 0.035, [0, head[1] + 0.072, 0.132], [1, 1.4, 0.6])),
      glow(gem(psi, 0.06, [0.285, 0.625, 0.25])),
    );
    /* meant to float: a fan of shards behind the head, biggest at the top */
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.56;
      const r = 0.3;
      const size = 0.058 - Math.abs(i) * 0.006;
      const shard = gem(psi, size, [0, 0, 0], [0.6, 2.1, 0.6]);
      shard.rotateZ(-a);
      shard.translate(Math.sin(a) * r, head[1] + Math.cos(a) * r, -0.13);
      parts.push(glow(shard));
    }
    return parts;
  },
};

/** Anybody the list does not know: a traveller with a sword and a bedroll. */
function adventurer(): Parts {
  const tunic = hex(0x6e8a74);
  const { parts, head } = humanoid({ torso: tunic, legs: LEATHER, boots: HIDE, arms: tunic, forearms: LEATHER, rHand: [-0.28, 0.52, 0.16], lHand: [0.24, 0.37, 0.09] });
  parts.push(
    lathe(tunic, [[0.17, 0.21], [0.12, 0.34]], 0.82, 10),
    ...hair(HIDE, head),
    box(LEATHER, [0.22, 0.21, 0.11], [0, 0.48, -0.165]),
    rod(hex(0xa8553a), [-0.17, 0.63, -0.16], [0.17, 0.63, -0.16], 0.065, 0.065, 8),
    ...held(sword(0.4), [-0.28, 0.52, 0.16], [-0.3, 1, 0.35]),
  );
  return parts;
}

/* ----------------------------------------------------------- the families */

interface Coat {
  body: Color;
  second: Color;
  eye: Color;
  /** The body colour pushed darker or toward white, for claws and shading. */
  dim: Color;
  pale: Color;
}

/** Two glowing eyes either side of x = 0. */
function eyes(color: Color, x: number, y: number, z: number, r = 0.028): Parts {
  return [glow(gem(color, r, [x, y, z])), glow(gem(color, r, [-x, y, z]))];
}

/** A bat or dragon wing: the bones and a scalloped membrane. */
function membraneWing(bone: Color, skin: Color, side: number, root: V, elbow: V, tip: V, trail: V[]): Parts {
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
function paw(color: Color, claw: Color, at: V, r: number): Parts {
  const [x, , z] = at;
  const parts: Parts = [ball(color, r, [x, r * 0.62, z], [1, 0.62, 1.2])];
  for (const dx of [-0.55, 0, 0.55]) {
    parts.push(rod(claw, [x + dx * r, r * 0.34, z + r * 0.9], [x + dx * r * 1.2, r * 0.24, z + r * 1.75], r * 0.24, 0, 4));
  }
  return parts;
}

const BEASTS: Record<BeastFamily, (c: Coat) => Parts> = {
  /* A hunched raider: long ears, crude spear, wooden shield. */
  humanoid({ body, second, eye, dim }) {
    const { parts, head } = humanoid({ torso: second, legs: dim, boots: HIDE, arms: body, hands: body, rHand: [-0.29, 0.54, 0.15], lHand: [0.22, 0.4, 0.19], hip: 0.27, lean: 0.07, step: 0.1, spread: 0.12, face: false });
    const [, y, z] = head;
    parts.push(
      ball(body, 0.145, head, [1.05, 0.95, 1]),
      box(dim, [0.2, 0.035, 0.05], [0, y + 0.04, z + 0.12]),
      rod(body, [0, y - 0.02, z + 0.11], [0, y - 0.06, z + 0.2], 0.035, 0.012, 5),
      box(DARK, [0.11, 0.028, 0.02], [0, y - 0.075, z + 0.128]),
      ...eyes(eye, 0.056, y, z + 0.135),
      shell(HIDE, 0.155, head, 1.3, 1.25),
      rod(IRON, [0, y + 0.13, z], [0, y + 0.23, z - 0.02], 0.04, 0, 5),
      lathe(second, [[0.17, 0.17], [0.12, 0.3]], 0.82, 8),
    );
    for (const side of [1, -1]) {
      parts.push(rod(body, [side * 0.12, y, z - 0.01], [side * 0.31, y + 0.07, z - 0.08], 0.05, 0.004, 4), rod(BONE, [side * 0.04, y - 0.085, z + 0.133], [side * 0.052, y - 0.045, z + 0.143], 0.014, 0.002, 4));
    }
    parts.push(...held(javelin(0.42, 0.4), [-0.29, 0.54, 0.15], [-0.08, 1, 0.14]));
    parts.push(...roundShield(WOOD, IRON, 0.14, [0.24, 0.4, 0.235], 0.3));
    return parts;
  },

  /* Four legs, a deep chest, ears up and tail up. */
  beast({ body, second, eye, dim, pale }) {
    const parts: Parts = [
      ball(body, 0.155, [0, 0.38, 0.11], [1, 1.02, 1.1]),
      rod(body, [0, 0.36, -0.17], [0, 0.39, 0.1], 0.11, 0.14, 9),
      ball(body, 0.13, [0, 0.36, -0.18], [1.05, 1, 1]),
      ball(second, 0.11, [0, 0.31, 0.06], [0.95, 0.8, 1.7]),
      rod(body, [0, 0.42, 0.17], [0, 0.56, 0.28], 0.11, 0.085, 8),
      ball(body, 0.12, [0, 0.58, 0.31], [1.05, 0.95, 1]),
      rod(pale, [0, 0.565, 0.36], [0, 0.54, 0.51], 0.072, 0.042, 7),
      gem(DARK, 0.032, [0, 0.555, 0.515]),
      rod(second, [0, 0.515, 0.34], [0, 0.47, 0.46], 0.052, 0.022, 6),
      ...eyes(eye, 0.058, 0.615, 0.405, 0.025),
      ...tube(body, [[0, 0.4, -0.27], [0.03, 0.44, -0.38], [0.08, 0.47, -0.45]], 0.055, 0.07, 6),
      rod(pale, [0.08, 0.47, -0.45], [0.16, 0.55, -0.49], 0.07, 0.004, 6),
      ball(pale, 0.085, [0, 0.36, 0.22], [1, 1.2, 0.7]),
    ];
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      parts.push(rod(dim, [0, 0.62 - t * 0.18, 0.25 - t * 0.37], [0, 0.73 - t * 0.2, 0.17 - t * 0.4], 0.055, 0.003, 4));
    }
    for (const side of [1, -1]) {
      parts.push(
        rod(body, [side * 0.06, 0.66, 0.29], [side * 0.11, 0.78, 0.27], 0.052, 0.003, 4),
        rod(BONE, [side * 0.026, 0.53, 0.48], [side * 0.028, 0.485, 0.485], 0.012, 0.002, 4),
        ball(second, 0.065, [side * 0.075, 0.45, 0.24], [0.9, 1.2, 0.9]),
        /* fore leg straight, hind leg bent */
        rod(body, [side * 0.11, 0.38, 0.15], [side * 0.13, 0.05, 0.22], 0.068, 0.036, 6),
        ...paw(dim, BONE, [side * 0.13, 0, 0.23], 0.055),
        ...tube(body, [[side * 0.1, 0.37, -0.17], [side * 0.14, 0.23, -0.11], [side * 0.13, 0.14, -0.26], [side * 0.13, 0.04, -0.21]], 0.075, 0.035, 6),
        ...paw(dim, BONE, [side * 0.13, 0, -0.2], 0.052),
      );
    }
    return parts;
  },

  /* Wings spread, neck up, tail curled round the base. */
  dragon({ body, second, eye, dim }) {
    const neck: V[] = [[0, 0.42, 0.14], [0, 0.57, 0.27], [0, 0.73, 0.25], [0, 0.86, 0.22]];
    const parts: Parts = [
      ball(body, 0.165, [0, 0.36, 0.02], [1, 1, 1.2]),
      ball(body, 0.135, [0, 0.31, -0.16], [1, 1, 1.15]),
      ball(second, 0.12, [0, 0.33, 0.1], [0.9, 1.1, 1]),
      ...tube(body, neck, 0.11, 0.07, 7),
      /* throat scales */
      ...tube(second, neck.map(([x, y, z]): V => [x, y - 0.01, z + 0.055]), 0.062, 0.042, 4),
      ball(body, 0.105, [0, 0.9, 0.25], [1.1, 0.95, 1]),
      rod(body, [0, 0.905, 0.3], [0, 0.875, 0.5], 0.08, 0.045, 7),
      rod(second, [0, 0.84, 0.29], [0, 0.78, 0.45], 0.055, 0.025, 6),
      box(body, [0.16, 0.035, 0.07], [0, 0.95, 0.31], [0.25, 0, 0]),
      ...eyes(eye, 0.073, 0.928, 0.34, 0.028),
      /* breath between the jaws */
      glow(gem(eye, 0.035, [0, 0.838, 0.41], [1, 0.6, 1.6])),
      ...tube(body, [[0, 0.3, -0.27], [0.08, 0.17, -0.42], [0.26, 0.09, -0.41], [0.4, 0.07, -0.25], [0.42, 0.07, -0.07]], 0.085, 0.022, 7),
      plate(second, [[0, 0.11], [0.065, 0], [0, -0.04], [-0.065, 0]], 0.03, [0.42, 0.07, -0.03], [Math.PI / 2, 0, 0]),
    ];
    for (const [y, z] of [[0.95, 0.19], [0.83, 0.15], [0.7, 0.17], [0.55, 0.14], [0.5, 0.0], [0.44, -0.14]]) {
      parts.push(rod(second, [0, y - 0.03, z], [0, y + 0.07, z - 0.07], 0.036, 0.002, 4));
    }
    for (const side of [1, -1]) {
      parts.push(
        ...tube(BONE, [[side * 0.07, 0.96, 0.22], [side * 0.12, 1.04, 0.11], [side * 0.13, 1.07, -0.02]], 0.038, 0.004, 5),
        rod(BONE, [side * 0.09, 0.88, 0.21], [side * 0.19, 0.91, 0.09], 0.028, 0.003, 4),
        rod(body, [side * 0.11, 0.36, 0.14], [side * 0.18, 0.2, 0.17], 0.085, 0.06, 7),
        rod(body, [side * 0.18, 0.2, 0.17], [side * 0.18, 0.05, 0.21], 0.06, 0.045, 7),
        ...paw(dim, BONE, [side * 0.18, 0, 0.23], 0.068),
        ball(body, 0.095, [side * 0.14, 0.28, -0.16], [0.85, 1.1, 1.1]),
        rod(body, [side * 0.16, 0.24, -0.15], [side * 0.19, 0.05, -0.17], 0.06, 0.045, 7),
        ...paw(dim, BONE, [side * 0.19, 0, -0.15], 0.068),
        ...membraneWing(dim, second, side, [0.09, 0.47, 0.0], [0.4, 0.97, -0.09], [0.73, 0.86, -0.17], [
          [0.08, 0.36, -0.2],
          [0.24, 0.57, -0.19],
          [0.42, 0.48, -0.23],
          [0.53, 0.71, -0.2],
        ]),
      );
    }
    return parts;
  },

  /* Bare ribs, a big skull, a notched blade and rags. */
  undead({ body, second, eye, dim }) {
    const parts: Parts = [
      box(body, [0.17, 0.06, 0.09], [0, 0.34, -0.01]),
      rod(body, [0, 0.34, -0.035], [0, 0.6, 0.0], 0.03),
      box(body, [0.035, 0.2, 0.025], [0, 0.49, 0.095], [0.06, 0, 0]),
      rod(body, [-0.17, 0.6, 0], [0.17, 0.6, 0], 0.026),
      ball(body, 0.142, [0, 0.77, 0.05], [1, 0.95, 1]),
      box(body, [0.14, 0.055, 0.09], [0, 0.64, 0.11], [0.12, 0, 0]),
      box(DARK, [0.11, 0.016, 0.02], [0, 0.665, 0.165]),
      gem(DARK, 0.022, [0, 0.73, 0.19], [1, 1.3, 0.6]),
      rod(body, [0, 0.58, 0], [0, 0.68, 0.04], 0.03),
    ];
    for (const [y, r] of [[0.45, 0.095], [0.51, 0.115], [0.57, 0.125]]) {
      const ribs = ring(body, r, 0.018, [0, 0, 0]);
      ribs.scale(1, 1, 0.78);
      ribs.translate(0, y, 0.01);
      parts.push(ribs);
    }
    for (const side of [1, -1]) {
      const z = side * 0.08;
      const knee: V = [side * 0.11, 0.19, z * 0.6 + 0.04];
      parts.push(
        gem(DARK, 0.047, [side * 0.055, 0.78, 0.165], [1, 1, 0.55]),
        glow(gem(eye, 0.025, [side * 0.055, 0.778, 0.19])),
        rod(body, [side * 0.065, 0.34, 0], knee, 0.028),
        gem(body, 0.042, knee),
        rod(body, knee, [side * 0.11, 0.04, z], 0.024),
        box(body, [0.075, 0.04, 0.14], [side * 0.11, 0.022, z + 0.035]),
        gem(body, 0.048, [side * 0.175, 0.6, 0]),
        /* rags */
        sheet(second, [
          [[side * 0.015, 0.34, 0.055], [side * 0.1, 0.34, 0.04]],
          [[side * 0.03, 0.14, 0.1], [side * 0.09, 0.22, 0.09]],
        ]),
      );
    }
    const arms: [V, V, V][] = [
      [[-0.175, 0.6, 0], [-0.3, 0.47, 0.01], [-0.28, 0.53, 0.19]],
      [[0.175, 0.6, 0], [0.26, 0.45, 0.04], [0.21, 0.4, 0.21]],
    ];
    for (const [shoulder, elbow, hand] of arms) parts.push(rod(body, shoulder, elbow, 0.027), gem(body, 0.035, elbow), rod(body, elbow, hand, 0.024), gem(body, 0.048, hand));
    parts.push(
      sheet(second, [
        [[-0.19, 0.63, -0.05], [-0.06, 0.62, -0.08], [0.07, 0.62, -0.08], [0.19, 0.63, -0.05]],
        [[-0.23, 0.2, -0.17], [-0.07, 0.38, -0.19], [0.05, 0.14, -0.21], [0.22, 0.3, -0.15]],
      ]),
      ...held(sword(0.42, 0.034, hex(0x8f8780), dim), [-0.28, 0.53, 0.19], [-0.2, 1, 0.25], 0.3),
      ...roundShield(second, IRON, 0.11, [0.22, 0.4, 0.25], 0.3),
    );
    return parts;
  },

  /* Shoulders like a wall, a small head, a tree for a club. */
  giant({ body, second, eye, dim }) {
    const parts: Parts = [
      rod(body, [0, 0.43, -0.02], [0, 0.79, 0.04], 0.14, 0.23, 11, 0.72),
      ball(body, 0.23, [0, 0.77, 0.03], [1.05, 0.55, 0.75]),
      ball(body, 0.13, [0, 0.55, 0.05], [1.05, 1.1, 0.85]),
      rod(second, [0, 0.42, -0.02], [0, 0.5, -0.01], 0.172, 0.165, 11, 0.76),
      lathe(second, [[0.22, 0.24], [0.165, 0.45]], 0.8, 9),
      gem(IRON, 0.05, [0, 0.46, 0.13], [1.2, 1, 0.5]),
      box(second, [0.075, 0.45, 0.03], [0, 0.65, 0.17], [0.12, 0, -0.72]),
      ball(body, 0.115, [0, 0.93, 0.11]),
      box(dim, [0.18, 0.038, 0.06], [0, 0.96, 0.2]),
      box(body, [0.13, 0.065, 0.08], [0, 0.875, 0.19]),
      ...eyes(eye, 0.045, 0.932, 0.218, 0.022),
      shell(HIDE, 0.125, [0, 0.935, 0.11], 1.2, 1.9),
    ];
    for (const side of [1, -1]) {
      const knee: V = [side * 0.16, 0.24, side * 0.06 + 0.03];
      parts.push(
        rod(body, [side * 0.09, 0.45, 0], knee, 0.105, 0.08, 8),
        rod(body, knee, [side * 0.17, 0.07, side * 0.08], 0.08, 0.07, 8),
        box(HIDE, [0.15, 0.085, 0.22], [side * 0.175, 0.043, side * 0.08 + 0.035], [0, side * 0.2, 0]),
        ball(body, 0.115, [side * 0.245, 0.77, 0.02]),
        rod(BONE, [side * 0.04, 0.85, 0.22], [side * 0.052, 0.905, 0.245], 0.017, 0.002, 4),
      );
    }
    parts.push(
      /* left arm hangs to a great fist */
      rod(body, [0.27, 0.76, 0.02], [0.36, 0.54, 0.02], 0.082, 0.068, 8),
      rod(body, [0.36, 0.54, 0.02], [0.35, 0.33, 0.15], 0.07, 0.085, 8),
      gem(body, 0.105, [0.35, 0.3, 0.16]),
      rod(second, [0.357, 0.44, 0.08], [0.351, 0.36, 0.135], 0.088, 0.092, 8),
      /* right arm shoulders the club */
      rod(body, [-0.27, 0.76, 0.02], [-0.37, 0.57, 0.08], 0.082, 0.068, 8),
      rod(body, [-0.37, 0.57, 0.08], [-0.29, 0.64, 0.25], 0.07, 0.085, 8),
      gem(body, 0.098, [-0.285, 0.65, 0.26]),
    );
    const club: Parts = [
      rod(WOOD, [0, -0.15, 0], [0, 0.2, 0], 0.038, 0.05, 7),
      rod(WOOD, [0, 0.2, 0], [0, 0.56, 0], 0.05, 0.115, 8),
      ball(WOOD, 0.115, [0, 0.56, 0], [1, 0.6, 1]),
      rod(HIDE, [0, -0.07, 0], [0, 0.05, 0], 0.048),
    ];
    for (const [a, y] of [[0, 0.42], [2.2, 0.52], [4.1, 0.34], [1.1, 0.27], [5.2, 0.55]]) {
      club.push(rod(BONE, [Math.sin(a) * 0.06, y, Math.cos(a) * 0.06], [Math.sin(a) * 0.17, y + 0.03, Math.cos(a) * 0.17], 0.028, 0.002, 4));
    }
    parts.push(...held(club, [-0.285, 0.65, 0.26], [0.02, 0.75, -0.66]));
    return parts;
  },

  /* Horns, bat wings, hooves, barbed tail and a forked spear. */
  fiend({ body, second, eye, dim }) {
    const { parts, head } = humanoid({ torso: body, legs: dim, boots: DARK, arms: body, hands: dim, belt: second, chest: 0.165, rHand: [-0.3, 0.55, 0.17], lHand: [0.28, 0.45, 0.2], hip: 0.34, spread: 0.13, step: 0.09, face: false });
    const [, y, z] = head;
    parts.push(
      ball(body, 0.142, head, [1, 1, 0.98]),
      box(dim, [0.19, 0.035, 0.05], [0, y + 0.042, z + 0.115]),
      ...eyes(eye, 0.052, y + 0.005, z + 0.135),
      box(DARK, [0.11, 0.035, 0.02], [0, y - 0.065, z + 0.129]),
      rod(second, [0, y - 0.09, z + 0.1], [0, y - 0.19, z + 0.13], 0.045, 0.003, 5),
      lathe(second, [[0.16, 0.2], [0.122, 0.34]], 0.8, 7),
      ...tube(body, [[0, 0.33, -0.08], [0.06, 0.16, -0.28], [0.24, 0.14, -0.36], [0.37, 0.28, -0.25]], 0.05, 0.016, 6),
      plate(second, [[0, 0.13], [0.075, 0], [0.02, 0.025], [-0.02, 0.025], [-0.075, 0]], 0.03, [0.37, 0.27, -0.25], [0, 0.3, -0.6]),
    );
    for (const side of [1, -1]) {
      parts.push(
        ...tube(BONE, [[side * 0.09, y + 0.09, z + 0.02], [side * 0.22, y + 0.15, z], [side * 0.25, y + 0.29, z + 0.01], [side * 0.19, y + 0.36, z + 0.06]], 0.052, 0.006, 6),
        rod(dim, [side * 0.11, y + 0.01, z - 0.01], [side * 0.21, y + 0.05, z - 0.05], 0.035, 0.003, 4),
        rod(BONE, [side * 0.035, y - 0.078, z + 0.134], [side * 0.043, y - 0.035, z + 0.144], 0.012, 0.002, 4),
        rod(dim, [side * 0.175, 0.62, 0], [side * 0.25, 0.71, -0.03], 0.045, 0.004, 5),
        ...membraneWing(dim, second, side, [0.06, 0.55, -0.11], [0.25, 0.98, -0.2], [0.48, 0.9, -0.2], [
          [0.05, 0.36, -0.15],
          [0.19, 0.64, -0.2],
          [0.34, 0.47, -0.22],
          [0.38, 0.74, -0.21],
        ]),
      );
    }
    const fork: Parts = [
      rod(DARK, [0, -0.45, 0], [0, 0.34, 0], 0.022),
      rod(IRON, [-0.09, 0.34, 0], [0.09, 0.34, 0], 0.022),
      glow(rod(eye, [0, 0.34, 0], [0, 0.55, 0], 0.028, 0, 4)),
      rod(IRON, [-0.09, 0.34, 0], [-0.1, 0.49, 0], 0.022, 0, 4),
      rod(IRON, [0.09, 0.34, 0], [0.1, 0.49, 0], 0.022, 0, 4),
    ];
    parts.push(...held(fork, [-0.3, 0.55, 0.17], [-0.08, 1, 0.08]));
    /* claws on the free hand */
    for (const dx of [-0.035, 0, 0.035]) parts.push(rod(BONE, [0.28 + dx, 0.45, 0.22], [0.29 + dx * 1.5, 0.42, 0.31], 0.015, 0, 4));
    return parts;
  },

  /* Robed, haloed, feathered wings held high, a sword of light. */
  celestial({ body, second, eye, pale }) {
    const { parts, head } = humanoid({ torso: body, legs: body, boots: second, arms: body, forearms: second, belt: second, rHand: [-0.25, 0.6, 0.18], lHand: [0.21, 0.5, 0.2], step: 0.05 });
    parts.push(
      ...robe(body, second),
      ...hair(second, head),
      ...eyes(eye, 0.05, head[1] + 0.004, 0.14, 0.022),
      glow(ring(eye, 0.14, 0.022, [0, head[1] + 0.23, -0.03], [Math.PI / 2 - 0.18, 0, 0])),
      glow(gem(eye, 0.035, [0, 0.49, 0.14], [1, 1.4, 0.4])),
    );
    for (const side of [1, -1]) {
      const bone: V[] = [[side * 0.06, 0.56, -0.11], [side * 0.18, 0.87, -0.14], [side * 0.33, 0.98, -0.14]];
      parts.push(...tube(pale, bone, 0.045, 0.024, 6));
      for (let i = 0; i < 8; i++) {
        /* walk out along the two bones, hanging a feather at each step */
        const t = (i / 7) * 2;
        const [a, b] = t < 1 ? [bone[0], bone[1]] : [bone[1], bone[2]];
        const f = t < 1 ? t : t - 1;
        const length = 0.24 + Math.sin((i / 7) * Math.PI) * 0.14 + i * 0.012;
        parts.push(
          plate(
            i % 2 ? pale : body,
            [[-0.045, 0.02], [0.045, 0.02], [0.042, -length * 0.75], [0, -length], [-0.042, -length * 0.75]],
            0.016,
            [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f - 0.01 - (i % 2) * 0.012],
            [0, 0, side * (0.05 + (i / 7) ** 2 * 0.46)],
          ),
        );
      }
    }
    const blade = glow(plate(eye, [[-0.042, 0.08], [0.042, 0.08], [0.032, 0.42], [0, 0.52], [-0.032, 0.42]], 0.026));
    parts.push(...held([...sword(0.12, 0.035, second, second), blade], [-0.25, 0.6, 0.18], [-0.22, 1, 0.12]));
    return parts;
  },

  /* A slight dancer on one toe, with four wings and a star wand. */
  fey({ body, second, eye, pale }) {
    const parts: Parts = [
      rod(SKIN, [0.045, 0.3, 0], [0.04, 0.035, 0.02], 0.035, 0.022, 6),
      box(second, [0.055, 0.04, 0.11], [0.04, 0.02, 0.04]),
      ...tube(SKIN, [[-0.045, 0.3, 0], [-0.13, 0.19, 0.1], [-0.09, 0.11, -0.05]], 0.035, 0.022, 6),
      box(second, [0.05, 0.05, 0.09], [-0.085, 0.095, -0.07], [0.6, 0, 0]),
      rod(pale, [0, 0.3, 0], [0, 0.52, 0.02], 0.06, 0.09, 9, 0.75),
      ball(pale, 0.09, [0, 0.515, 0.02], [1, 0.4, 0.75]),
      ball(SKIN, 0.12, [0, 0.66, 0.03]),
      shell(pale, 0.134, [0, 0.665, 0.028], 1.05, 2.0),
      ...eyes(eye, 0.043, 0.66, 0.142, 0.024),
    ];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const x = Math.sin(a);
      const z = Math.cos(a);
      /* a skirt of leaves and a crown to match */
      parts.push(
        rod(i % 2 ? body : pale, [x * 0.05, 0.36, z * 0.04], [x * 0.19, 0.19 + (i % 2) * 0.04, z * 0.17], 0.055, 0.003, 4),
        rod(second, [x * 0.07, 0.73, z * 0.07 + 0.02], [x * 0.14, 0.84 + (i % 2) * 0.04, z * 0.13], 0.035, 0.003, 4),
      );
    }
    for (const side of [1, -1]) {
      const elbow: V = [side * 0.2, 0.45, 0.06];
      parts.push(
        rod(SKIN, [side * 0.1, 0.5, 0.02], elbow, 0.028, 0.022, 6),
        rod(SKIN, elbow, side < 0 ? [-0.26, 0.6, 0.13] : [0.3, 0.55, 0.08], 0.022, 0.028, 6),
        rod(SKIN, [side * 0.1, 0.66, 0.02], [side * 0.22, 0.73, -0.02], 0.028, 0.002, 4),
        rod(second, [side * 0.04, 0.77, 0.07], [side * 0.13, 0.93, 0.12], 0.008, 0.006, 4),
        glow(gem(eye, 0.022, [side * 0.135, 0.94, 0.125])),
        /* wings: a long upper pair and a short lower one */
        plate(pale, [[0, 0], [side * 0.1, 0.24], [side * 0.3, 0.38], [side * 0.44, 0.34], [side * 0.36, 0.16], [side * 0.16, 0.02]], 0.014, [side * 0.02, 0.5, -0.055], [0, side * 0.3, 0]),
        plate(second, [[0, 0], [side * 0.22, -0.01], [side * 0.34, -0.13], [side * 0.24, -0.23], [side * 0.08, -0.12]], 0.014, [side * 0.02, 0.47, -0.048], [0, side * 0.3, 0]),
        rod(second, [side * 0.025, 0.5, -0.052], [side * 0.36, 0.86, -0.15], 0.01, 0.006, 4),
      );
    }
    parts.push(rod(WOOD, [-0.245, 0.55, 0.12], [-0.33, 0.79, 0.19], 0.014), glow(gem(eye, 0.065, [-0.34, 0.83, 0.2])));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.3;
      parts.push(glow(rod(eye, [-0.34, 0.83, 0.2], [-0.34 + Math.sin(a) * 0.14, 0.83 + Math.cos(a) * 0.14, 0.2], 0.026, 0, 4)));
    }
    return parts;
  },

  /* A whirl rising off the base into a torso, arms and a crown of tongues. */
  elemental({ body, second, eye }) {
    const parts: Parts = [
      lathe(body, [[0.25, 0.02], [0.13, 0.08], [0.07, 0.2], [0.11, 0.34], [0.19, 0.52], [0.21, 0.62], [0.12, 0.72], [0, 0.74]], 0.85, 9),
      /* the whirl: each ring is off centre so that it brushes the column
         and does not hang round it in mid air */
      ring(second, 0.27, 0.035, [0, 0.07, 0], [Math.PI / 2 - 0.08, 0.1, 0], Math.PI * 1.7),
      ring(second, 0.17, 0.03, [0.08, 0.2, 0], [Math.PI / 2 + 0.2, -0.15, 2.2], Math.PI * 1.6),
      ring(second, 0.2, 0.032, [-0.08, 0.35, 0], [Math.PI / 2 - 0.22, 0.18, 4.1], Math.PI * 1.6),
      ball(body, 0.125, [0, 0.8, 0.04]),
      ...eyes(eye, 0.05, 0.815, 0.15, 0.033),
      glow(box(eye, [0.08, 0.022, 0.02], [0, 0.755, 0.155])),
      glow(gem(eye, 0.075, [0, 0.55, 0.17], [1, 1.3, 0.55])),
    ];
    /* tongues licking round the base */
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const x = Math.sin(a);
      const z = Math.cos(a);
      parts.push(rod(second, [x * 0.19, 0.05, z * 0.17], [x * 0.28 + z * 0.08, 0.24 + (i % 3) * 0.05, z * 0.26 - x * 0.08], 0.075, 0.004, 5));
    }
    for (const [x, h, z] of [[0, 0.3, -0.02], [0.08, 0.2, -0.05], [-0.08, 0.22, -0.04], [0.02, 0.19, -0.1]]) {
      parts.push(rod(second, [x * 0.7, 0.85, z * 0.5], [x * 2.2, 0.85 + h, z * 2 - 0.04], 0.07, 0.003, 5));
    }
    for (const side of [1, -1]) {
      const hand: V = side < 0 ? [-0.38, 0.76, 0.14] : [0.36, 0.42, 0.22];
      parts.push(
        ...tube(body, [[side * 0.13, 0.63, 0], [side * 0.31, 0.58, 0.02], hand], 0.085, 0.07, 7),
        gem(second, 0.11, hand),
        rod(second, [hand[0], hand[1] + 0.05, hand[2]], [hand[0] + side * 0.05, hand[1] + 0.25, hand[2] - 0.03], 0.07, 0.003, 5),
        rod(second, [side * 0.18, 0.65, -0.02], [side * 0.3, 0.88, -0.09], 0.08, 0.003, 5),
        glow(gem(eye, 0.04, [hand[0], hand[1], hand[2] + 0.095])),
      );
    }
    return parts;
  },

  /* Stacked blocks, fists like anvils, a lit core. */
  construct({ body, second, eye, dim, pale }) {
    const parts: Parts = [
      box(second, [0.24, 0.13, 0.18], [0, 0.34, 0]),
      box(body, [0.44, 0.32, 0.27], [0, 0.57, 0.01], [0.08, 0, 0]),
      box(pale, [0.34, 0.07, 0.29], [0, 0.73, 0.02], [0.08, 0, 0]),
      box(body, [0.2, 0.18, 0.19], [0, 0.84, 0.09]),
      box(pale, [0.22, 0.05, 0.21], [0, 0.945, 0.09]),
      box(DARK, [0.17, 0.05, 0.02], [0, 0.85, 0.185]),
      glow(box(eye, [0.14, 0.028, 0.02], [0, 0.85, 0.192])),
      ring(pale, 0.078, 0.027, [0, 0.57, 0.155], [0.08, 0, 0]),
      glow(gem(eye, 0.066, [0, 0.57, 0.15], [1, 1, 0.55])),
      box(dim, [0.3, 0.035, 0.02], [0, 0.45, 0.138], [0.08, 0, 0]),
    ];
    for (const [x, y] of [[-0.17, 0.66], [0.17, 0.66], [-0.17, 0.5], [0.17, 0.5]]) parts.push(gem(second, 0.028, [x, y, 0.15]));
    for (const side of [1, -1]) {
      const forward = side === 1 ? 0.07 : -0.03;
      parts.push(
        box(body, [0.14, 0.2, 0.15], [side * 0.125, 0.24, forward * 0.5]),
        box(second, [0.11, 0.08, 0.12], [side * 0.13, 0.135, forward * 0.8]),
        box(body, [0.18, 0.11, 0.24], [side * 0.14, 0.056, forward + 0.02]),
        box(body, [0.2, 0.18, 0.24], [side * 0.3, 0.72, 0], [0, 0, side * -0.18]),
        box(pale, [0.215, 0.05, 0.255], [side * 0.318, 0.815, 0], [0, 0, side * -0.18]),
        box(second, [0.1, 0.18, 0.11], [side * 0.33, 0.56, 0.02], [-0.15, 0, side * 0.1]),
        box(body, [0.18, 0.22, 0.18], [side * 0.34, 0.39, 0.09], [-0.45, 0, 0]),
        box(pale, [0.195, 0.045, 0.195], [side * 0.34, 0.45, 0.062], [-0.45, 0, 0]),
        box(dim, [0.17, 0.12, 0.17], [side * 0.34, 0.24, 0.17], [-0.3, 0, 0]),
        box(second, [0.045, 0.07, 0.06], [side * 0.29, 0.2, 0.25], [-0.3, 0, 0]),
        box(second, [0.045, 0.07, 0.06], [side * 0.34, 0.2, 0.25], [-0.3, 0, 0]),
        box(second, [0.045, 0.07, 0.06], [side * 0.39, 0.2, 0.25], [-0.3, 0, 0]),
      );
    }
    return parts;
  },

  /* A walking tree: splayed roots, branch arms, a crown of leaves. */
  plant({ body, second, eye, dim, pale }) {
    const leaves = second.clone().lerp(hex(0xd8ff6a), 0.14);
    const parts: Parts = [
      rod(body, [0, 0.18, -0.02], [0, 0.55, 0.02], 0.13, 0.1, 8),
      rod(body, [0, 0.55, 0.02], [0, 0.86, 0.02], 0.1, 0.14, 8),
      box(dim, [0.24, 0.05, 0.08], [0, 0.73, 0.11], [0.15, 0, 0]),
      ...eyes(eye, 0.056, 0.685, 0.128, 0.033),
      box(DARK, [0.11, 0.06, 0.04], [0, 0.58, 0.097], [0, 0, 0.12]),
      rod(body, [0, 0.66, 0.11], [0.015, 0.57, 0.17], 0.03, 0.008, 5),
    ];
    for (const a of [0.45, -0.55, 1.7, -1.8, 2.7, -2.75]) {
      const x = Math.sin(a);
      const z = Math.cos(a);
      parts.push(...tube(body, [[x * 0.04, 0.3, z * 0.04], [x * 0.21, 0.14, z * 0.19], [x * 0.37, 0.025, z * 0.33]], 0.085, 0.022, 6));
    }
    for (const side of [1, -1]) {
      const hand: V = side < 0 ? [-0.41, 0.72, 0.14] : [0.39, 0.4, 0.2];
      const elbow: V = side < 0 ? [-0.3, 0.55, 0.0] : [0.31, 0.58, 0.02];
      parts.push(...tube(body, [[side * 0.08, 0.68, 0], elbow, hand], 0.07, 0.042, 6));
      for (const [dx, dy, dz] of [[0.07, 0.07, 0.04], [0.02, -0.02, 0.13], [0.08, -0.07, 0.02]]) {
        parts.push(rod(body, hand, [hand[0] + side * dx, hand[1] + dy * (side < 0 ? 1.4 : 1), hand[2] + dz], 0.028, 0.003, 4));
      }
      parts.push(gem(leaves, 0.07, [elbow[0], elbow[1] + 0.06, elbow[2]], [1, 0.75, 1]));
    }
    const crown: [number, number, number, number][] = [
      [0, 0.92, -0.01, 0.15],
      [0, 1.04, -0.03, 0.19],
      [0.21, 0.97, -0.02, 0.14],
      [-0.21, 0.99, -0.05, 0.14],
      [0.08, 0.98, -0.19, 0.15],
      [-0.07, 0.93, 0.02, 0.12],
      [0.11, 1.16, 0.02, 0.11],
      [-0.12, 1.15, -0.09, 0.11],
      [0, 0.86, -0.16, 0.13],
    ];
    const sunlit = pale.clone().lerp(leaves, 0.75);
    crown.forEach(([x, y, z, r], i) => parts.push(gem(i % 3 === 1 ? sunlit : leaves, r, [x, y - 0.02, z - 0.05], [1, 0.82, 1])));
    return parts;
  },

  /* A wobbling dome with what it has not finished digesting poking out. */
  ooze({ body, second, eye, pale }) {
    const dome = new LatheGeometry(
      [[0.4, 0.01], [0.43, 0.05], [0.36, 0.1], [0.34, 0.24], [0.29, 0.4], [0.2, 0.52], [0.09, 0.59], [0, 0.6]].map(([r, y]) => new Vector2(r, y)),
      20,
    );
    const at = dome.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const y = at.getY(i);
      const z = at.getZ(i);
      const a = Math.atan2(x, z);
      const k = 1 + 0.09 * Math.sin(3 * a + y * 7) + 0.06 * Math.sin(5 * a + 1);
      at.setXYZ(i, x * k, y * (1 + 0.07 * Math.sin(2 * a)), z * k);
    }
    dome.computeVertexNormals();
    /* the first and last columns are the same points, and were given normals
       separately, which shows as a crease: share them */
    const normals = dome.getAttribute('normal');
    const column = at.count / 21;
    for (let i = 0; i < column; i++) {
      const j = at.count - column + i;
      const n = new Vector3().fromBufferAttribute(normals, i).add(new Vector3().fromBufferAttribute(normals, j)).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
      normals.setXYZ(j, n.x, n.y, n.z);
    }
    const parts: Parts = [
      paint(dome, body),
      /* a lurching second lobe, then a sheen on top */
      ball(body, 0.15, [-0.2, 0.3, 0.06], [1, 1.1, 1]),
      ball(pale, 0.07, [0.1, 0.55, 0.09], [1.2, 0.5, 0.8]),
    ];
    /* drips at the foot */
    for (const [x, z, r] of [[0.36, 0.22, 0.075], [-0.37, -0.2, 0.09], [-0.28, 0.33, 0.06], [0.2, -0.41, 0.055], [0.41, -0.05, 0.045]]) {
      parts.push(ball(body, r, [x, r * 0.45, z], [1.2, 0.45, 1.2]));
    }
    for (const [x, y, z, r] of [[-0.24, 0.43, 0.09, 0.05], [0.31, 0.26, -0.1, 0.06], [-0.05, 0.52, -0.19, 0.045], [-0.32, 0.2, -0.18, 0.038], [0.2, 0.16, 0.31, 0.035]]) {
      parts.push(ball(second, r, [x, y, z]));
    }
    for (const x of [-0.075, 0.075]) parts.push(ball(DARK, 0.062, [x, 0.34, 0.33], [1, 1, 0.5]), glow(gem(eye, 0.038, [x, 0.34, 0.36])));
    /* a skull, a rusted blade and a bone, half sunk */
    parts.push(
      ball(BONE, 0.105, [0.2, 0.48, 0.05], [1, 0.95, 1]),
      box(BONE, [0.09, 0.05, 0.06], [0.215, 0.405, 0.11], [0.2, 0.3, -0.3]),
      gem(DARK, 0.03, [0.185, 0.495, 0.145]),
      gem(DARK, 0.03, [0.255, 0.47, 0.12]),
      ...held(sword(0.3, 0.035, hex(0x9a8270), BRASS), [-0.16, 0.7, -0.08], [0.3, -1, 0.15], 0.4),
      rod(BONE, [-0.28, 0.22, 0.13], [-0.43, 0.36, 0.18], 0.028),
      gem(BONE, 0.048, [-0.44, 0.37, 0.18]),
    );
    return parts;
  },

  /* One great eye hovering, with stalks above and tentacles below. */
  aberration({ body, second, eye, dim }) {
    const parts: Parts = [
      ball(body, 0.25, [0, 0.58, 0], [1, 0.95, 0.95]),
      ball(CREAM, 0.135, [0, 0.62, 0.17], [1, 1, 0.65]),
      glow(ball(eye, 0.08, [0, 0.62, 0.245], [1, 1, 0.45])),
      ball(DARK, 0.043, [0, 0.62, 0.277], [0.65, 1.3, 0.5]),
      ring(dim, 0.14, 0.034, [0, 0.62, 0.2], [-0.12, 0, 0]),
      /* a grin under the eye */
      box(DARK, [0.2, 0.055, 0.04], [0, 0.43, 0.19], [0.55, 0, 0]),
    ];
    for (let i = 0; i < 5; i++) {
      const x = -0.076 + i * 0.038;
      parts.push(rod(BONE, [x, 0.46, 0.21], [x, 0.42, 0.225], 0.016, 0.001, 4));
    }
    const stalks: V[][] = [
      [[0, 0.78, -0.02], [0, 0.95, -0.08], [0, 1.05, 0.02]],
      [[0.13, 0.75, 0], [0.27, 0.9, -0.02], [0.34, 0.91, 0.1]],
      [[-0.13, 0.75, 0], [-0.29, 0.87, 0.03], [-0.33, 0.98, 0.12]],
      [[0.12, 0.72, -0.14], [0.24, 0.79, -0.28], [0.34, 0.74, -0.27]],
      [[-0.12, 0.72, -0.14], [-0.2, 0.89, -0.26], [-0.18, 0.99, -0.22]],
    ];
    for (const stalk of stalks) {
      const [x, y, z] = stalk[2];
      parts.push(...tube(body, stalk, 0.048, 0.028, 6), gem(second, 0.065, [x, y, z]), glow(gem(eye, 0.038, [x, y, z + 0.053])), gem(DARK, 0.017, [x, y, z + 0.09]));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      const x = Math.sin(a);
      const z = Math.cos(a);
      const curl: V[] = [
        [x * 0.12, 0.42, z * 0.12],
        [x * 0.23, 0.26, z * 0.21],
        [x * 0.21 + z * 0.08, 0.12, z * 0.2 - x * 0.08],
        [x * 0.33 + z * 0.09, i % 2 ? 0.14 : 0.045, z * 0.31 - x * 0.09],
      ];
      parts.push(...tube(i % 2 ? second : body, curl, 0.065, 0.012, 6));
    }
    return parts;
  },

  /* A heap of small scuttling things, piled on one another. */
  swarm({ body, second, eye, dim, pale }) {
    const parts: Parts = [lathe(dim.clone().multiplyScalar(0.55), [[0.36, 0.0], [0.27, 0.07], [0.15, 0.17], [0, 0.22]], 1, 11)];
    /* where each sits: distance out, turn round the heap, height, size */
    const perches: [number, number, number, number][] = [
      [0.34, 0.1, 0, 1.15],
      [0.35, 1.3, 0, 1],
      [0.34, 2.5, 0, 1.1],
      [0.36, 3.7, 0, 1],
      [0.34, 5.0, 0, 1.1],
      [0.22, 0.75, 0.09, 1.1],
      [0.22, 2.0, 0.1, 1],
      [0.23, 3.2, 0.09, 1.1],
      [0.22, 4.4, 0.1, 1],
      [0.23, 5.6, 0.09, 1],
      [0.1, 1.6, 0.18, 1.1],
      [0.11, 4.0, 0.18, 1.05],
      [0.01, 0.3, 0.21, 1.35],
    ];
    perches.forEach(([out, turn, up, size], i) => {
      const hide = [pale, body, body][i % 3];
      const curl = i % 2 ? 1 : -1;
      const bend: V = [curl * 0.04, 0.05, -0.18];
      const critter: Parts = [
        gem(hide, 0.068, [0, 0.07, -0.025], [0.95, 0.95, 1.45]),
        rod(hide, [0, 0.078, 0.045], [0, 0.062, 0.175], 0.048, 0.008, 6),
        rod(second, [0, 0.06, -0.1], bend, 0.018, 0.012, 3),
        rod(second, bend, [curl * 0.1, 0.11, -0.2], 0.012, 0.004, 3),
      ];
      for (const side of [1, -1]) {
        critter.push(
          glow(box(eye, [0.02, 0.02, 0.02], [side * 0.028, 0.093, 0.115])),
          gem(second, 0.032, [side * 0.042, 0.128, 0.05], [1, 1, 0.45]),
          box(dim, [0.028, 0.045, 0.085], [side * 0.052, 0.035, 0.01], [0, side * 0.3, side * 0.3]),
        );
      }
      for (const part of critter) {
        part.scale(size, size, size);
        /* the top few are rearing up */
        if (up > 0.15) part.rotateX(-0.35);
        part.rotateY(turn + (i % 3) * 0.3 - 0.3);
        part.translate(Math.sin(turn) * out, up, Math.cos(turn) * out);
      }
      parts.push(...critter);
    });
    return parts;
  },

  /* Reared and front-heavy: beak, mane of spines, claws up, stinger over. */
  monstrosity({ body, second, eye, dim }) {
    const parts: Parts = [
      ball(body, 0.17, [0, 0.36, -0.09], [1.05, 1, 1.05]),
      rod(body, [0, 0.36, -0.09], [0, 0.63, 0.07], 0.15, 0.18, 10),
      ball(body, 0.19, [0, 0.63, 0.07], [1.15, 0.95, 0.95]),
      ball(second, 0.13, [0, 0.54, 0.15], [1, 1.35, 0.7]),
      ball(body, 0.135, [0, 0.82, 0.19]),
      rod(second, [0, 0.83, 0.28], [0, 0.78, 0.43], 0.082, 0.006, 4),
      rod(dim, [0, 0.77, 0.27], [0, 0.72, 0.37], 0.052, 0.004, 4),
      box(dim, [0.22, 0.04, 0.07], [0, 0.89, 0.27], [0.3, 0, 0]),
      ...eyes(eye, 0.075, 0.855, 0.295, 0.032),
      ...tube(body, [[0, 0.33, -0.2], [0, 0.31, -0.4], [0, 0.57, -0.47], [0, 0.88, -0.38], [0, 1.02, -0.2]], 0.085, 0.038, 7),
      ball(dim, 0.062, [0, 1.03, -0.18]),
      glow(rod(eye, [0, 1.05, -0.15], [0, 0.97, 0.0], 0.036, 0, 5)),
    ];
    for (const [y, z] of [[0.92, 0.12], [0.86, 0.02], [0.77, -0.07], [0.65, -0.12], [0.52, -0.19]]) {
      for (const x of [-0.07, 0, 0.07]) {
        parts.push(rod(x ? dim : second, [x, y - 0.05, z + 0.02], [x * 1.9, y + 0.09 - Math.abs(x) * 0.5, z - 0.1], 0.04, 0.002, 4));
      }
    }
    for (const side of [1, -1]) {
      parts.push(
        rod(body, [side * 0.11, 0.36, -0.08], [side * 0.21, 0.22, 0.07], 0.105, 0.07, 8),
        rod(body, [side * 0.21, 0.22, 0.07], [side * 0.19, 0.05, -0.03], 0.07, 0.048, 7),
        ...paw(dim, BONE, [side * 0.19, 0, 0.0], 0.078),
        ball(body, 0.1, [side * 0.21, 0.66, 0.08]),
        rod(body, [side * 0.23, 0.66, 0.08], [side * 0.36, 0.48, 0.13], 0.085, 0.065, 7),
        rod(body, [side * 0.36, 0.48, 0.13], [side * 0.28, 0.56, 0.27], 0.065, 0.07, 7),
        gem(dim, 0.085, [side * 0.28, 0.56, 0.28]),
        rod(body, [side * 0.08, 0.91, 0.17], [side * 0.18, 1.03, 0.1], 0.045, 0.003, 4),
      );
      for (const dx of [-0.05, 0, 0.05]) {
        parts.push(rod(BONE, [side * 0.28 + dx, 0.56, 0.33], [side * 0.28 + dx * 1.4, 0.48, 0.42], 0.022, 0, 4));
      }
    }
    return parts;
  },
};

/* ------------------------------------------------------------- the figures */

/* Tokens share geometry: a table with eight goblins has one goblin object.
   Nothing here is ever disposed, and callers must not dispose it either. */
const heroCache = new Map<string, BufferGeometry>();
const beastCache = new Map<string, BufferGeometry>();

export function heroFigure(classId: string | undefined): BufferGeometry {
  const key = classId && Object.hasOwn(HEROES, classId) ? classId : '';
  let figure = heroCache.get(key);
  if (!figure) {
    figure = assemble(key ? HEROES[key]() : adventurer());
    heroCache.set(key, figure);
  }
  return figure;
}

/** The art's colours are sRGB, as every colour in `engine/beasts` is. */
function tint([r, g, b]: Rgb): Color {
  return new Color().setRGB(r, g, b, SRGBColorSpace);
}

/**
 * A body colour, no darker than can be seen. The bestiary's blacks (a
 * shadow, a black pudding) are right on a flat map, but on a lit model they
 * lose every edge and merge with the base. Scaling keeps the hue.
 */
function visible(rgb: Rgb): Color {
  const color = tint(rgb);
  /* linear luminance */
  const light = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return light < 0.05 ? color.multiplyScalar(0.05 / Math.max(light, 0.005)) : color;
}

export function beastFigure(art: BeastArt): BufferGeometry {
  const { family, primary, secondary, glow: fire, scale } = art;
  const key = `${family}|${primary}|${secondary}|${fire}|${scale}`;
  let figure = beastCache.get(key);
  if (!figure) {
    const body = visible(primary);
    figure = assemble(
      BEASTS[family]({
        body,
        second: visible(secondary),
        eye: tint(fire),
        dim: body.clone().multiplyScalar(0.55),
        pale: body.clone().lerp(new Color(1, 1, 1), 0.28),
      }),
    );
    /* Scaled about the origin, so the feet stay on the base. */
    figure.scale(scale, scale, scale);
    beastCache.set(key, figure);
  }
  return figure;
}

/** Height of the figure's top in world units, for floating labels. */
export function figureHeight(geometry: BufferGeometry): number {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!.max.y;
}
