/**
 * The miniatures on the 3D board, built in code.
 *
 * No models and no textures, except what a DM brings (`miniGeometry`): every
 * figure is a short recipe of chunky parts with a colour per part, merged into
 * one geometry so a token is one draw call. Heroes come one per class, as the
 * 2D sprites do. Monsters are a shape picked from the id, falling back to the
 * family's (`beasts3d`), in the colours and at the size `engine/beasts` gives
 * them.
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
  BufferAttribute,
  BufferGeometry,
  Color,
  SRGBColorSpace,
} from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { readMini } from '../miniModel';
import type { BeastArt, Rgb } from '../engine/beasts';
import { SHAPES, shapeFor } from './beasts3d';
import { glow, rod, ball, gem, box, lathe, plate, sheet, ring, shell, assemble, hex, SKIN, DARK, STEEL, IRON, GOLD, BRASS, LEATHER, HIDE, WOOD, CREAM, WHITE, BONE, FUR, sword, greataxe, mace, staff, javelin, humanoid, cape, beard, hair, held, tube, robe, hood, roundShield, flame } from './figureparts';
import type { V, P, Parts } from './figureparts';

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

/** `monsterId` picks a closer shape than the family's where there is one. */
export function beastFigure(art: BeastArt, monsterId?: string): BufferGeometry {
  const { family, primary, secondary, glow: fire, scale } = art;
  const shape = shapeFor(monsterId) ?? family;
  /* by shape and not by id, so a bandit and a thug in one colour are one object */
  const key = `${shape}|${primary}|${secondary}|${fire}|${scale}`;
  let figure = beastCache.get(key);
  if (!figure) {
    const body = visible(primary);
    figure = assemble(
      SHAPES[shape]({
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

/** §274: one from a file. Nothing when the string is no miniature. */
export function miniGeometry(src: string, scale = 1): BufferGeometry | null {
  const shape = readMini(src);
  if (!shape) return null;
  const { at, index, rgb } = shape;
  const paint = new Float32Array(rgb.length);
  const colour = new Color();
  for (let i = 0; i < rgb.length; i += 3) {
    colour.setRGB(rgb[i] / 255, rgb[i + 1] / 255, rgb[i + 2] / 255, SRGBColorSpace).toArray(paint, i);
  }
  const joined = new BufferGeometry();
  joined.setAttribute('position', new BufferAttribute(at, 3));
  joined.setAttribute('color', new BufferAttribute(paint, 3));
  joined.setIndex(new BufferAttribute(index, 1));
  // Round where it is round and sharp at a sword's edge, whatever the colours do.
  return toCreasedNormals(joined.scale(scale, scale, scale), Math.PI / 4);
}

/** Height of the figure's top in world units, for floating labels. */
export function figureHeight(geometry: BufferGeometry): number {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!.max.y;
}
