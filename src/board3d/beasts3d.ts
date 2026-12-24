/**
 * The monsters. Fifteen family figures, as the sprites have, and then a shape
 * of their own for the creatures that would look wrong as their family's: a
 * horse is a `beast` and so is a shark. Which shape an id takes is the table
 * at the bottom (`SHAPE_WORDS`); colour and size still come from
 * `engine/beasts`.
 */
import { BufferGeometry, Color, LatheGeometry, Vector2, Vector3 } from 'three';
import type { BeastFamily } from '../engine/beasts';
import { paint, glow, rod, tube, ball, gem, box, lathe, plate, sheet, ring, shell, held, hex, SKIN, DARK, STEEL, IRON, GOLD, BRASS, LEATHER, HIDE, WOOD, CREAM, WHITE, BONE, FUR, sword, greataxe, staff, javelin, humanoid, robe, cape, crown, hair, hood, eyes, membraneWing, featherWing, roundShield, paw, beard, flame } from './figureparts';
import type { V, Parts, Coat } from './figureparts';

/* ------------------------------------------------------------ the families */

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
      parts.push(...featherWing(pale, body, side, [0.06, 0.56, -0.11], [0.18, 0.87, -0.14], [0.33, 0.98, -0.14], 8, 0.38));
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
    return heap(dim.clone().multiplyScalar(0.55), (i) => {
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
      return critter;
    });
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

/* --------------------------------------------------------------- the heaps */

/** Where each thing in a swarm sits: distance out, turn round the heap,
    height, size. */
const PERCHES: [number, number, number, number][] = [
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

/** Small creatures piled on one another, each facing out from the middle. */
function heap(mound: Color, critter: (i: number) => Parts): Parts {
  const parts: Parts = [lathe(mound, [[0.36, 0.0], [0.27, 0.07], [0.15, 0.17], [0, 0.22]], 1, 11)];
  PERCHES.forEach(([out, turn, up, size], i) => {
    for (const part of critter(i)) {
      part.scale(size, size, size);
      /* the top few are rearing up */
      if (up > 0.15) part.rotateX(-0.35);
      part.rotateY(turn + (i % 3) * 0.3 - 0.3);
      part.translate(Math.sin(turn) * out, up, Math.cos(turn) * out);
      parts.push(part);
    }
  });
  return parts;
}

/** A spire with fliers clinging all round it, so that none of them hangs in
    mid air. */
function flock(c: Coat, flier: () => Parts): Parts {
  const rock = hex(0x57545c);
  const parts: Parts = [gem(rock, 0.17, [0, 0.11, 0], [1.3, 0.8, 1.3]), rod(rock, [0, 0.1, 0], [0.03, 0.78, -0.02], 0.09, 0.02, 6)];
  /* turn round the spire, height, distance out, size */
  const spots = [[0, 0.78, 0.02, 1.2], [0.5, 0.56, 0.17, 1], [2.3, 0.64, 0.17, 1], [4.1, 0.5, 0.18, 1.1], [1.5, 0.27, 0.28, 0.9], [3.3, 0.25, 0.28, 0.9], [5.4, 0.3, 0.27, 1]];
  for (const [turn, up, out, size] of spots) {
    parts.push(rod(c.dim, [0, up, 0], [Math.sin(turn) * out, up, Math.cos(turn) * out], 0.016, 0.01, 4));
    for (const part of flier()) {
      part.scale(size, size, size);
      part.rotateY(turn);
      part.translate(Math.sin(turn) * out, up, Math.cos(turn) * out);
      parts.push(part);
    }
  }
  return parts;
}

/* --------------------------------------------------------------- four legs */

interface Four {
  /** Height of the spine, half the trunk's length, and its thickness. */
  y: number;
  half: number;
  r: number;
  leg: number;
  /** Omit for a body that something else grows out of. */
  head?: V;
  headR?: number;
  /** Muzzle length and thickness. */
  snout?: [number, number];
  /** Length of pointed ears. */
  ear?: number;
  hoof?: boolean;
  tail?: V[];
  tailR?: [number, number];
}

/** A trunk on four legs, with a neck and head if asked. */
function four(c: Coat, o: Four): Parts {
  const { y, half, r, leg, head, headR = 0.09 } = o;
  const parts: Parts = [
    rod(c.body, [0, y, -half], [0, y, half * 0.7], r * 0.93, r, 10),
    ball(c.body, r, [0, y, -half]),
    ball(c.body, r * 1.07, [0, y, half * 0.75]),
  ];
  if (head) {
    const [, hy, hz] = head;
    parts.push(
      rod(c.body, [0, y + r * 0.3, half * 0.75], head, r * 0.62, headR * 0.85, 8),
      ball(c.body, headR, head),
      ...eyes(c.eye, headR * 0.56, hy + headR * 0.22, hz + headR * 0.8, Math.max(0.017, headR * 0.23)),
    );
    if (o.snout) {
      const [long, thick] = o.snout;
      const end: V = [0, hy - headR * 0.25 - long * 0.3, hz + headR * 0.6 + long];
      parts.push(
        rod(c.pale, [0, hy - headR * 0.22, hz + headR * 0.45], end, thick * 1.3, thick, 7),
        ball(c.pale, thick, end),
        gem(DARK, thick * 0.55, [0, end[1] + thick * 0.35, end[2] + thick * 0.75]),
      );
    }
    if (o.ear) {
      for (const side of [1, -1]) {
        parts.push(rod(c.body, [side * headR * 0.55, hy + headR * 0.6, hz - headR * 0.1], [side * headR, hy + headR * 0.7 + o.ear, hz - headR * 0.3], o.ear * 0.4, 0.003, 4));
      }
    }
  }
  for (const side of [1, -1]) {
    for (const end of [1, -1]) {
      const x = side * r * 0.82;
      const z = end * half * 0.82;
      const foot = z + 0.015;
      /* hocks bend back, knees barely at all */
      parts.push(...tube(c.body, [[x, y - r * 0.3, z], [x * 1.08, y * 0.45, z + (end > 0 ? 0.01 : -0.065)], [x * 1.12, 0.05, foot]], leg * 1.5, leg * 0.85));
      if (o.hoof) parts.push(rod(DARK, [x * 1.12, 0, foot + 0.012], [x * 1.12, 0.065, foot], leg * 1.15, leg * 0.9));
      else parts.push(...paw(c.dim, BONE, [x * 1.12, 0, foot + 0.012], leg * 1.25));
    }
  }
  if (o.tail) {
    const [thick, thin] = o.tailR ?? [leg, leg * 0.45];
    parts.push(...tube(c.body, o.tail, thick, thin));
  }
  return parts;
}

/** Feathered wings held up from the shoulders of something on four legs. */
function pinions(c: Coat, y: number): Parts {
  return [1, -1].flatMap((side) => featherWing(c.pale, c.second, side, [0.07, y, 0.04], [0.21, y + 0.3, -0.04], [0.35, y + 0.39, -0.1], 6, 0.29));
}

/** Leathery wings, the same way. */
function vanes(c: Coat, y: number): Parts {
  return [1, -1].flatMap((side) =>
    membraneWing(c.dim, c.second, side, [0.07, y, 0], [0.24, y + 0.33, -0.08], [0.45, y + 0.28, -0.13], [
      [0.06, y - 0.1, -0.16],
      [0.17, y + 0.08, -0.14],
      [0.27, y - 0.02, -0.17],
      [0.34, y + 0.17, -0.15],
    ]),
  );
}

/** A horse, with its mane and tail in whatever it is wearing them in. */
function horse(c: Coat, mane: Color, shine = false): Parts {
  const parts = four(c, { y: 0.45, half: 0.17, r: 0.125, leg: 0.036, head: [0, 0.8, 0.28], headR: 0.075, snout: [0.12, 0.042], ear: 0.085, hoof: true });
  const lit = (part: BufferGeometry) => (shine ? glow(part) : part);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    parts.push(lit(gem(mane, 0.047, [0, 0.865 - t * 0.33, 0.23 - t * 0.14], [0.6, 1.3, 1])));
  }
  for (const part of tube(mane, [[0, 0.5, -0.26], [0, 0.46, -0.38], [0, 0.21, -0.42]], 0.04, 0.062)) parts.push(lit(part));
  return parts;
}

/** A deer, with antlers that branch as far as `reach`. */
function stag(c: Coat, reach: number): Parts {
  const parts = four(c, { y: 0.43, half: 0.14, r: 0.095, leg: 0.026, head: [0, 0.72, 0.23], headR: 0.064, snout: [0.085, 0.03], ear: 0.07, hoof: true, tail: [[0, 0.47, -0.21], [0, 0.53, -0.27]] });
  parts.push(ball(c.pale, 0.06, [0, 0.45, -0.22]));
  for (const side of [1, -1]) {
    const fork: V = [side * 0.12 * reach, 0.72 + 0.14 * reach, 0.18];
    const tip: V = [side * 0.19 * reach, 0.72 + 0.27 * reach, 0.19];
    parts.push(
      ...tube(BONE, [[side * 0.03, 0.77, 0.22], fork, tip], 0.022 * reach, 0.006, 5),
      rod(BONE, fork, [side * 0.08 * reach, 0.72 + 0.26 * reach, 0.27], 0.016 * reach, 0.003, 4),
      rod(BONE, [side * 0.07 * reach, 0.77 + 0.07 * reach, 0.2], [side * 0.09 * reach, 0.77 + 0.11 * reach, 0.31], 0.015 * reach, 0.003, 4),
      rod(BONE, fork, [side * 0.24 * reach, 0.72 + 0.17 * reach, 0.13], 0.016 * reach, 0.003, 4),
    );
  }
  return parts;
}

interface Cat {
  mane?: boolean;
  tail?: boolean;
  /** False when another head goes on the front. */
  head?: boolean;
}

/** A long low body, a round head and a tail that curls up. */
function feline(c: Coat, { mane, tail = true, head = true }: Cat = {}): Parts {
  const parts = four(c, {
    y: 0.33,
    half: 0.17,
    r: 0.105,
    leg: 0.042,
    ...(head ? { head: [0, 0.47, 0.29], headR: 0.105, snout: [0.025, 0.045], ear: 0.06 } : null),
    ...(tail ? { tail: [[0, 0.35, -0.25], [0, 0.34, -0.4], [0, 0.5, -0.47], [0, 0.63, -0.4]], tailR: [0.04, 0.028] } : null),
  } as Four);
  if (tail) parts.push(gem(c.second, 0.05, [0, 0.64, -0.39]));
  if (mane) {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      parts.push(gem(c.second, 0.072, [Math.sin(a) * 0.115, 0.47 + Math.cos(a) * 0.115, 0.245], [1, 1, 0.8]));
    }
    parts.push(ball(c.second, 0.12, [0, 0.43, 0.2]));
  }
  return parts;
}

/** A lizard's low sprawl; `snout` long makes it a crocodile. */
function sprawl(c: Coat, snout: number): Parts {
  const nose = 0.22 + snout;
  const parts: Parts = [
    rod(c.body, [0, 0.14, -0.15], [0, 0.15, 0.11], 0.095, 0.11, 9),
    ball(c.body, 0.11, [0, 0.15, 0.11]),
    ball(c.body, 0.095, [0, 0.14, -0.15]),
    ball(c.body, 0.09, [0, 0.19, 0.23], [1.15, 0.8, 1]),
    rod(c.body, [0, 0.19, 0.27], [0, 0.17, nose], 0.062, 0.036),
    rod(c.pale, [0, 0.145, 0.25], [0, 0.135, nose - 0.02], 0.045, 0.026),
    ...tube(c.body, [[0, 0.13, -0.19], [0.06, 0.07, -0.33], [0.2, 0.035, -0.42], [0.34, 0.03, -0.35]], 0.08, 0.008, 7),
  ];
  for (const side of [1, -1]) {
    parts.push(gem(c.body, 0.04, [side * 0.06, 0.245, 0.245]), glow(gem(c.eye, 0.03, [side * 0.062, 0.258, 0.272])));
    for (let z = 0.34; z < nose - 0.01; z += 0.05) parts.push(rod(BONE, [side * 0.038, 0.17, z], [side * 0.04, 0.125, z], 0.011, 0.001, 4));
    for (const end of [1, -1]) {
      const z = end * 0.12;
      parts.push(...tube(c.body, [[side * 0.07, 0.14, z], [side * 0.24, 0.17, z + end * 0.015], [side * 0.27, 0.035, z + 0.06]], 0.048, 0.032), ...paw(c.dim, BONE, [side * 0.27, 0, z + 0.075], 0.05));
    }
  }
  for (let i = 0; i < 6; i++) {
    for (const x of [-0.035, 0.035]) parts.push(rod(c.second, [x, 0.22, 0.14 - i * 0.065], [x, 0.3 - i * 0.008, 0.11 - i * 0.07], 0.028, 0.002, 4));
  }
  return parts;
}

/** Four flippers and a neck: with a shell a turtle, without one a
    plesiosaur. */
function chelonian(c: Coat, head: V, shelled: boolean): Parts {
  const [, y, z] = head;
  const parts: Parts = [
    ...tube(c.body, [[0, 0.17, 0.16], [0, shelled ? 0.23 : 0.45, shelled ? 0.28 : 0.3], head], shelled ? 0.072 : 0.095, shelled ? 0.06 : 0.046, 8),
    ball(c.body, 0.078, head, [1, 0.9, 1.15]),
    ...eyes(c.eye, 0.055, y + 0.022, z + 0.06, 0.022),
    rod(c.pale, [0, y - 0.01, z + 0.06], [0, y - 0.04, z + 0.14], 0.045, 0.018),
    ...tube(c.body, [[0, 0.14, -0.22], [0, 0.07, -0.36], [0, 0.04, -0.45]], 0.06, 0.008),
  ];
  if (shelled) {
    parts.push(
      lathe(c.second, [[0.29, 0.14], [0.27, 0.24], [0.2, 0.34], [0.1, 0.4], [0, 0.42]], 1, 11, -0.03),
      lathe(c.pale, [[0.2, 0.08], [0.31, 0.12], [0.3, 0.17]], 1, 11, -0.03),
    );
    for (const [x, h, back] of [[0, 0.41, -0.03], [0.14, 0.34, 0.06], [-0.14, 0.34, 0.06], [0.14, 0.34, -0.13], [-0.14, 0.34, -0.13], [0, 0.36, -0.2]]) parts.push(rod(c.dim, [x, h - 0.03, back], [x * 1.3, h + 0.08, back - 0.05], 0.045, 0.003, 5));
  } else {
    parts.push(ball(c.body, 0.18, [0, 0.19, -0.04], [1.2, 0.85, 1.5]), ball(c.pale, 0.14, [0, 0.15, 0.02], [1.2, 0.75, 1.5]));
  }
  for (const side of [1, -1]) {
    for (const [from, to] of [[0.11, 0.21], [-0.16, -0.27]]) {
      parts.push(rod(c.body, [side * 0.18, 0.15, from], [side * 0.31, 0.05, (from + to) / 2], 0.065, 0.05), ball(c.body, 0.07, [side * 0.36, 0.028, to], [1.35, 0.4, 0.85]));
    }
  }
  return parts;
}

/* ------------------------------------------------- wings, legs, coils, fins */

/** A hooked beak from the front of a head. */
function beak(head: V, r: number, long: number): Parts {
  const [, y, z] = head;
  const tip: V = [0, y - r * 0.2, z + r + long];
  return [rod(GOLD, [0, y - r * 0.1, z + r * 0.7], tip, r * 0.5, r * 0.12, 6), rod(GOLD, tip, [0, tip[1] - long * 0.55, tip[2] - 0.012], r * 0.12, 0, 4)];
}

/** Two thin bird's legs, with toes that hold the ground. */
function talons(x: number, hip: number): Parts {
  const parts: Parts = [];
  for (const side of [1, -1]) {
    parts.push(rod(BRASS, [side * x, hip, -0.02], [side * x * 1.2, 0.03, 0.03], 0.026, 0.019, 6));
    for (const [dx, dz] of [[-0.05, 0.09], [0.05, 0.09], [0, 0.11], [0, -0.06]]) {
      parts.push(rod(BRASS, [side * x * 1.2, 0.032, 0.03], [side * x * 1.2 + dx, 0.008, 0.03 + dz], 0.018, 0.004, 4));
    }
  }
  return parts;
}

interface Bird {
  /** Height of the body's middle. */
  y: number;
  head: V;
  r: number;
  beak: number;
  neck?: Color;
  /** How far the wings are spread: 1 is all the way. */
  span?: number;
}

function bird(c: Coat, { y, head, r, beak: bill, neck, span = 1 }: Bird): Parts {
  const [, hy, hz] = head;
  return [
    rod(c.body, [0, y - 0.07, -0.08], [0, y + 0.06, 0.04], 0.09, 0.12, 9),
    ball(c.body, 0.09, [0, y - 0.07, -0.08]),
    ball(c.body, 0.12, [0, y + 0.06, 0.04]),
    ball(c.pale, 0.095, [0, y + 0.02, 0.085], [0.85, 1.1, 0.8]),
    ...talons(0.06, y - 0.08),
    rod(neck ?? c.body, [0, y + 0.1, 0.07], head, 0.06, r * 0.75, 7),
    ball(neck ?? c.body, r, head),
    ...beak(head, r, bill),
    ...eyes(c.eye, r * 0.6, hy + r * 0.25, hz + r * 0.78, 0.02),
    plate(c.second, [[-0.045, 0], [0.045, 0], [0.11, -0.2], [0, -0.23], [-0.11, -0.2]], 0.025, [0, y - 0.07, -0.13], [1.25, 0, 0]),
    ...[1, -1].flatMap((side) =>
      featherWing(c.second, c.body, side, [0.08, y + 0.08, 0], [0.08 + 0.17 * span, y + 0.2, -0.04], [0.08 + 0.31 * span, y + 0.14 + 0.1 * (1 - span), -0.1], 6, 0.23),
    ),
  ];
}

/** A furred body and great membrane wings, clinging to a stone so that it
    has something to stand on. */
function chiroptera(c: Coat, head: Parts): Parts {
  const parts: Parts = [
    gem(hex(0x57545c), 0.13, [0, 0.09, -0.02], [1.25, 0.8, 1.1]),
    ball(c.body, 0.11, [0, 0.42, 0], [1, 1.25, 0.9]),
    ball(c.pale, 0.075, [0, 0.4, 0.055], [1, 1.2, 0.7]),
    ball(c.body, 0.095, [0, 0.6, 0.05]),
    ...eyes(c.eye, 0.045, 0.62, 0.13, 0.022),
    ...head,
  ];
  for (const side of [1, -1]) {
    parts.push(
      rod(c.dim, [side * 0.05, 0.33, 0], [side * 0.07, 0.17, 0.04], 0.028, 0.016, 5),
      ...membraneWing(c.dim, c.second, side, [0.07, 0.5, -0.02], [0.27, 0.73, -0.05], [0.49, 0.67, -0.06], [
        [0.06, 0.32, -0.03],
        [0.19, 0.49, -0.07],
        [0.29, 0.35, -0.08],
        [0.37, 0.52, -0.08],
      ]),
    );
  }
  return parts;
}

/** Arched, jointed legs round a low body: spiders, crabs, beetles. */
function legs(color: Color, pairs: number, body: number, knee: number, out: number, width = 0.032): Parts {
  const parts: Parts = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < pairs; i++) {
      const fan = 0.5 - i / (pairs - 1);
      const z = fan * 0.2;
      parts.push(...tube(color, [[side * 0.07, body, z], [side * out * 0.66, knee, z + fan * 0.3], [side * out, 0, z + fan * 0.52]], width, width * 0.4, 5));
    }
  }
  return parts;
}

/** Coils on the floor and a neck reared up out of them to `top`. */
function coils(c: Coat, top: V, thick = 0.07): Parts {
  const turns: V[] = [];
  for (let i = 0; i <= 17; i++) {
    const a = i * 0.7 + 1.2;
    const out = 0.34 - i * 0.012;
    turns.push([Math.sin(a) * out, thick * 0.75 + Math.max(0, i - 9) * 0.014, Math.cos(a) * out]);
  }
  const end = turns[turns.length - 1];
  const neck: V[] = [end, [end[0] * 0.3, top[1] * 0.45, 0.07], [0, top[1] * 0.75, top[2] - 0.07], top];
  return [
    ...tube(c.body, turns, thick * 0.25, thick, 6),
    ...tube(c.body, neck, thick, thick * 0.75, 7),
    ...tube(c.pale, neck.slice(1).map(([x, y, z]): V => [x, y - 0.012, z + thick * 0.45]), thick * 0.55, thick * 0.4, 5),
  ];
}

/** A flat wedge of a head with a forked tongue. */
function viper(c: Coat, [x, y, z]: V, s: number): Parts {
  const fork = hex(0xd8405a);
  const lick: V = [x, y - 0.035 * s, z + 0.2 * s];
  return [
    ball(c.body, 0.075 * s, [x, y + 0.01 * s, z + 0.03 * s], [1.15, 0.7, 1.4]),
    ball(c.pale, 0.055 * s, [x, y - 0.035 * s, z + 0.04 * s], [1.1, 0.5, 1.4]),
    glow(gem(c.eye, 0.024 * s, [x + 0.055 * s, y + 0.038 * s, z + 0.085 * s])),
    glow(gem(c.eye, 0.024 * s, [x - 0.055 * s, y + 0.038 * s, z + 0.085 * s])),
    rod(fork, [x, y - 0.012 * s, z + 0.12 * s], lick, 0.009 * s, 0.007 * s, 4),
    ...[1, -1].map((side) => rod(fork, lick, [x + side * 0.028 * s, y - 0.04 * s, z + 0.235 * s], 0.006 * s, 0.001, 4)),
  ];
}

/** A fish arched off its tail. */
function swimmer(c: Coat, face = true): Parts {
  const flat: V = [0, -Math.PI / 2, 0];
  const parts: Parts = [
    ball(c.body, 0.17, [0, 0.38, 0.03], [0.8, 1, 1.65]),
    ball(c.pale, 0.14, [0, 0.32, 0.06], [0.82, 0.82, 1.65]),
    ...tube(c.body, [[0, 0.38, -0.18], [0, 0.27, -0.33], [0, 0.12, -0.37]], 0.1, 0.035, 8),
    plate(c.second, [[0, 0.03], [-0.17, 0.06], [-0.1, -0.05], [-0.07, -0.11], [0, -0.04]], 0.025, [0, 0.11, -0.37], flat),
    plate(c.second, [[0, 0.03], [0.14, 0.05], [0.09, -0.04], [0.04, -0.11], [0, -0.04]], 0.025, [0, 0.11, -0.37], flat),
    plate(c.second, [[0.09, 0], [-0.11, 0], [-0.13, 0.19]], 0.028, [0, 0.52, -0.01], flat),
  ];
  for (const side of [1, -1]) {
    parts.push(plate(c.second, [[0, 0.04], [side * 0.22, -0.11], [side * 0.14, -0.13], [0, -0.05]], 0.022, [side * 0.11, 0.32, 0.06], [0.5, side * 0.3, 0]));
    if (!face) continue;
    parts.push(glow(gem(c.eye, 0.033, [side * 0.112, 0.43, 0.19])), gem(DARK, 0.015, [side * 0.135, 0.432, 0.205]));
    for (const z of [0.17, 0.215, 0.26]) {
      const x = side * (0.11 - (z - 0.17) * 0.55);
      parts.push(rod(BONE, [x, 0.31, z], [x, 0.26, z + 0.005], 0.015, 0.001, 4));
    }
  }
  if (face) parts.push(box(DARK, [0.15, 0.03, 0.12], [0, 0.315, 0.22], [0.15, 0, 0]));
  return parts;
}

/* -------------------------------------------------------------- the people */

/** Somebody's face on a head of any colour. */
function visage(skin: Color, [x, y, z]: V, eye: Color, shine = false): Parts {
  const parts: Parts = [ball(skin, 0.138, [x, y, z], [1, 1, 0.96]), gem(skin, 0.026, [x, y - 0.032, z + 0.136])];
  for (const side of [1, -1]) {
    const dot = gem(eye, 0.023, [x + side * 0.05, y + 0.004, z + 0.127], [0.9, 1.2, 0.6]);
    parts.push(shine ? glow(dot) : dot);
  }
  return parts;
}

/** Chest, arms and head from the hips up, for things that are only a person
    above the waist. */
function torso(cloth: Color, skin: Color, eye: Color, hip: V, rHand: V, lHand: V): { parts: Parts; head: V } {
  const [x, y, z] = hip;
  const head: V = [x, y + 0.38, z + 0.035];
  const parts: Parts = [
    rod(cloth, [x, y - 0.03, z], [x, y + 0.21, z + 0.012], 0.09, 0.122, 10, 0.75),
    ball(cloth, 0.122, [x, y + 0.2, z + 0.012], [1, 0.45, 0.75]),
    rod(skin, [x, y + 0.22, z + 0.012], head, 0.045),
    ...visage(skin, head, eye),
  ];
  for (const side of [1, -1]) {
    const hand = side === 1 ? lHand : rHand;
    const shoulder: V = [x + side * 0.14, y + 0.19, z + 0.012];
    const elbow: V = [(shoulder[0] + hand[0]) / 2 + side * 0.06, (shoulder[1] + hand[1]) / 2 - 0.05, (shoulder[2] + hand[2]) / 2 - 0.03];
    parts.push(ball(cloth, 0.052, shoulder), ...tube(skin, [shoulder, elbow, hand], 0.044, 0.038, 6), ball(skin, 0.048, hand));
  }
  return { parts, head };
}

function helm(color: Color, head: V): Parts {
  const [, y, z] = head;
  return [crown(color, 0.156, head, 1.15), ring(color, 0.145, 0.018, [0, y + 0.07, z - 0.005], [Math.PI / 2 - 0.22, 0, 0]), box(color, [0.03, 0.1, 0.03], [0, y + 0.02, z + 0.145])];
}

/** Guards, knights and soldiers: a helmet, a spear and a shield. */
function soldier(c: Coat): Parts {
  const { parts, head } = humanoid({ torso: c.body, legs: IRON, boots: DARK, arms: IRON, forearms: STEEL, hands: HIDE, chest: 0.155, rHand: [-0.28, 0.52, 0.15], lHand: [0.22, 0.43, 0.18] });
  parts.push(
    lathe(c.body, [[0.17, 0.2], [0.12, 0.34]], 0.82, 10),
    box(c.second, [0.09, 0.27, 0.02], [0, 0.45, 0.115]),
    ...helm(STEEL, head),
    ...held(javelin(0.5, 0.52), [-0.28, 0.52, 0.15], [-0.06, 1, 0.04]),
    ...roundShield(c.second, STEEL, 0.15, [0.24, 0.43, 0.23], 0.3),
  );
  return parts;
}

/** Bandits, spies and thugs: hooded, masked, a blade in each hand. */
function brigand(c: Coat): Parts {
  const { parts, head } = humanoid({ torso: c.body, legs: c.dim, boots: HIDE, arms: c.body, forearms: LEATHER, rHand: [-0.25, 0.44, 0.24], lHand: [0.28, 0.38, 0.05], hip: 0.3, lean: 0.06, step: 0.11, spread: 0.11 });
  const [, y, z] = head;
  parts.push(
    ...hood(c.second, 0.166, head, 0.95),
    ball(c.second, 0.095, [0, y - 0.062, z + 0.072], [1.2, 0.62, 0.8]),
    box(LEATHER, [0.045, 0.34, 0.03], [0, 0.44, 0.13], [-0.05, 0, 0.65]),
    cape(c.second, 0.25, 0.19, 0.55, 0.2).translate(0, 0, 0.045),
    ...held(sword(0.34, 0.036), [-0.25, 0.44, 0.24], [-0.18, 0.85, 0.45], -0.3),
    ...held(sword(0.2, 0.03), [0.28, 0.38, 0.05], [0.5, -0.5, -0.4]),
  );
  return parts;
}

/** Priests, mages and cultists: robe, hood, book and a lit staff. */
function caster(c: Coat): Parts {
  const { parts, head } = humanoid({ torso: c.body, legs: c.body, boots: HIDE, arms: c.body, forearms: c.body, rHand: [-0.27, 0.5, 0.17], lHand: [0.19, 0.46, 0.23] });
  parts.push(
    ...robe(c.body, c.second),
    ...hood(c.second, 0.15, head, 1.05),
    ...held(staff(0.47, 0.45), [-0.27, 0.5, 0.17], [-0.05, 1, 0]),
    glow(gem(c.eye, 0.07, [-0.293, 0.98, 0.17])),
    box(c.second, [0.14, 0.17, 0.05], [0.19, 0.45, 0.245], [-0.35, -0.2, 0]),
    box(CREAM, [0.12, 0.15, 0.03], [0.192, 0.458, 0.262], [-0.35, -0.2, 0]),
  );
  return parts;
}

/** Berserkers, gladiators and tribesfolk: bare chest and a big axe. */
function brute(c: Coat): Parts {
  const { parts, head } = humanoid({ torso: SKIN, legs: c.dim, boots: FUR, arms: SKIN, forearms: c.body, chest: 0.17, spread: 0.12, rHand: [-0.27, 0.54, 0.14], lHand: [0.28, 0.4, 0.14] });
  parts.push(
    lathe(c.body, [[0.195, 0.19], [0.135, 0.36]], 0.82, 9),
    box(c.body, [0.06, 0.36, 0.03], [0, 0.48, 0.118], [-0.06, 0, 0.7]),
    ball(c.body, 0.09, [0.18, 0.59, -0.01], [1.15, 0.85, 1.1]),
    ...hair(HIDE, head),
    rod(c.second, [0, head[1] + 0.05, head[2]], [0, head[1] + 0.09, head[2]], 0.157, 0.152, 12),
    ...held(greataxe(), [-0.27, 0.54, 0.14], [-0.2, 1, -0.2], -0.35),
  );
  return parts;
}

/** Ordinary people with a stick and an apron; `fine` ones wear a cloak. */
function commoner(c: Coat, fine = false): Parts {
  const { parts, head } = humanoid({ torso: c.body, legs: c.second, boots: HIDE, arms: c.body, forearms: fine ? c.body : SKIN, belt: fine ? GOLD : LEATHER, rHand: [-0.26, 0.45, 0.14], lHand: [0.22, 0.37, 0.1] });
  parts.push(lathe(c.body, [[0.18, 0.18], [0.12, 0.34]], 0.82, 10), ...hair(HIDE, head));
  if (fine) {
    parts.push(cape(c.second, 0.08, 0.25, 0.6, 0.25), ball(c.second, 0.165, [0, head[1] + 0.125, -0.02], [1.05, 0.45, 1.05]), gem(GOLD, 0.045, [0, 0.5, 0.125], [1, 1, 0.5]));
  } else {
    parts.push(rod(WOOD, [-0.265, 0.02, 0.14], [-0.255, 0.78, 0.14], 0.022), box(CREAM, [0.15, 0.2, 0.02], [0, 0.26, 0.15], [-0.2, 0, 0]));
  }
  return parts;
}

/** Short, broad and bearded, with a hammer. */
function dwarf(c: Coat): Parts {
  const { parts, head } = humanoid({ torso: c.body, legs: c.dim, boots: DARK, arms: c.body, forearms: LEATHER, hip: 0.22, chest: 0.185, spread: 0.125, rHand: [-0.3, 0.38, 0.18], lHand: [0.26, 0.34, 0.16] });
  parts.push(
    ...helm(IRON, head),
    ...beard(c.second, head, 0.19),
    ball(c.second, 0.1, [0, head[1] - 0.11, head[2] + 0.075], [1.3, 1.1, 0.7]),
    ...held([rod(WOOD, [0, -0.14, 0], [0, 0.3, 0], 0.026), box(IRON, [0.2, 0.11, 0.11], [0, 0.34, 0]), box(c.eye, [0.04, 0.115, 0.115], [0, 0.34, 0])], [-0.29, 0.38, 0.17], [-0.16, 1, 0.1]),
  );
  return parts;
}

/** Dark skin, long ears, white hair and two thin blades. */
function drow(c: Coat): Parts {
  const { parts, head } = humanoid({ torso: c.dim, legs: DARK, boots: DARK, arms: c.body, forearms: c.dim, hands: c.body, neck: c.body, belt: c.second, chest: 0.125, rHand: [-0.27, 0.46, 0.2], lHand: [0.27, 0.4, 0.16], face: false });
  const [, y, z] = head;
  parts.push(
    ...visage(c.body, head, c.eye, true),
    ...hair(c.second, head),
    rod(c.second, [0, y + 0.02, z - 0.12], [0, y - 0.24, z - 0.2], 0.11, 0.03, 7),
    cape(c.dim, 0.14, 0.22, 0.58, 0.24),
    ...held(sword(0.4, 0.028), [-0.27, 0.46, 0.2], [-0.2, 0.88, 0.42]),
    ...held(sword(0.3, 0.028), [0.27, 0.4, 0.14], [0.2, 0.55, 0.55]),
  );
  for (const side of [1, -1]) parts.push(rod(c.body, [side * 0.12, y, z], [side * 0.27, y + 0.1, z - 0.07], 0.04, 0.003, 4));
  return parts;
}

type Head = 'bull' | 'bear' | 'wolf' | 'boar' | 'tiger' | 'rat';

/** A heavy body with an animal's head: minotaurs and the were-things caught
    half way. */
function beastman(c: Coat, kind: Head): Parts {
  const bull = kind === 'bull';
  const { parts, head } = humanoid({ torso: c.body, legs: c.dim, boots: DARK, arms: c.body, hands: c.dim, neck: c.body, belt: GOLD, chest: 0.18, spread: 0.13, step: 0.1, rHand: [-0.3, 0.54, 0.16], lHand: [0.31, 0.4, 0.18], face: false });
  const [, y, z] = head;
  const long = { bull: 0.18, bear: 0.17, wolf: 0.23, boar: 0.18, tiger: 0.15, rat: 0.22 }[kind];
  const wide = kind === 'wolf' || kind === 'rat' ? 0.045 : 0.07;
  parts.push(
    ball(c.body, 0.135, head),
    rod(c.pale, [0, y - 0.02, z + 0.06], [0, y - 0.065, z + long], wide * 1.2, wide * 0.8),
    gem(DARK, 0.03, [0, y - 0.04, z + long + 0.01]),
    ...eyes(c.eye, 0.062, y + 0.03, z + 0.118, 0.026),
    ball(c.body, 0.15, [0, 0.59, -0.03], [1.35, 0.75, 0.95]),
    lathe(c.second, [[0.18, 0.2], [0.13, 0.36]], 0.82, 9),
  );
  for (const side of [1, -1]) {
    if (bull) parts.push(...tube(BONE, [[side * 0.1, y + 0.07, z], [side * 0.25, y + 0.1, z], [side * 0.28, y + 0.25, z + 0.04]], 0.045, 0.006, 6));
    else if (kind === 'bear' || kind === 'rat') parts.push(ball(c.body, kind === 'rat' ? 0.07 : 0.05, [side * 0.11, y + 0.11, z - 0.02], [1, 1, 0.45]));
    else parts.push(rod(c.body, [side * 0.075, y + 0.09, z], [side * 0.13, y + 0.23, z - 0.02], 0.05, 0.003, 4));
    if (kind === 'boar') parts.push(rod(BONE, [side * 0.055, y - 0.09, z + 0.13], [side * 0.11, y, z + 0.19], 0.02, 0.002, 4));
    if (bull) continue;
    /* claws, on a raised hand and a low one */
    const at = side < 0 ? 0.54 : 0.4;
    for (const dx of [-0.03, 0, 0.03]) parts.push(rod(BONE, [side * 0.31 + dx, at, 0.21], [side * 0.31 + dx * 1.4, at - 0.04, 0.3], 0.015, 0, 4));
  }
  if (bull) parts.push(ring(GOLD, 0.035, 0.009, [0, y - 0.09, z + long], [0, 0, 0]), ...held(greataxe(), [-0.3, 0.54, 0.16], [-0.1, 1, -0.1], -0.35));
  if (kind === 'tiger') for (const h of [0.42, 0.5]) parts.push(ring(DARK, 0.135, 0.014, [0, h, 0], [Math.PI / 2, 0.2, 0]));
  if (kind === 'rat') parts.push(...tube(c.second, [[0, 0.33, -0.1], [0.12, 0.12, -0.3], [0.3, 0.04, -0.22], [0.36, 0.04, -0.04]], 0.038, 0.008));
  return parts;
}

/* -------------------------------------------------------------- the shapes */

const MONSTERS: Record<string, (c: Coat) => Parts> = {
  /* ------------------------------------------------ people */
  soldier,
  brigand,
  caster,
  brute,
  commoner: (c) => commoner(c),
  noble: (c) => commoner(c, true),
  dwarf,
  drow,
  minotaur: (c) => beastman(c, 'bull'),
  werebear: (c) => beastman(c, 'bear'),
  werewolf: (c) => beastman(c, 'wolf'),
  wereboar: (c) => beastman(c, 'boar'),
  weretiger: (c) => beastman(c, 'tiger'),
  wererat: (c) => beastman(c, 'rat'),

  satyr({ body, second, eye }) {
    const { parts, head } = humanoid({ torso: SKIN, legs: body, boots: DARK, arms: SKIN, belt: second, rHand: [-0.1, 0.52, 0.27], lHand: [0.1, 0.52, 0.27], rElbow: [-0.27, 0.44, 0.08], lElbow: [0.27, 0.44, 0.08], step: 0.12, spread: 0.12, hip: 0.31 });
    const [, y] = head;
    parts.push(lathe(body, [[0.19, 0.2], [0.13, 0.36]], 0.85, 9), ...hair(HIDE, head), ...beard(HIDE, head, 0.1), ...eyes(eye, 0.05, y + 0.005, 0.13, 0.018));
    /* pan pipes */
    for (let i = 0; i < 6; i++) parts.push(rod(WOOD, [-0.11 + i * 0.043, 0.53, 0.3], [-0.11 + i * 0.043, 0.43 + i * 0.012, 0.3], 0.02, 0.02, 5));
    for (const side of [1, -1]) {
      parts.push(
        ...tube(BONE, [[side * 0.07, y + 0.11, 0.04], [side * 0.17, y + 0.22, -0.04], [side * 0.22, y + 0.11, -0.11], [side * 0.19, y + 0.02, -0.04]], 0.045, 0.01),
        rod(SKIN, [side * 0.12, y, 0], [side * 0.24, y + 0.07, -0.04], 0.035, 0.003, 4),
      );
    }
    return parts;
  },

  hag({ body, second, eye, dim }) {
    const { parts, head } = humanoid({ torso: second, legs: second, boots: HIDE, arms: body, hands: body, neck: body, rHand: [-0.3, 0.52, 0.22], lHand: [0.24, 0.46, 0.3], hip: 0.27, lean: 0.12, face: false });
    const [, y, z] = head;
    parts.push(
      ...robe(second, dim),
      ...visage(body, head, eye, true),
      rod(body, [0, y - 0.02, z + 0.12], [0, y - 0.11, z + 0.23], 0.035, 0.008, 5),
      ...hood(dim, 0.163, head, 1.7),
      ball(dim, 0.14, [0, 0.55, -0.06], [1.2, 0.85, 1]),
      ...held(staff(0.5, 0.33), [-0.3, 0.52, 0.22], [-0.05, 1, 0]),
      gem(BONE, 0.065, [-0.318, 0.9, 0.22]),
    );
    for (const side of [1, -1]) parts.push(rod(WHITE, [side * 0.12, y + 0.02, z + 0.02], [side * 0.16, y - 0.24, z + 0.03], 0.045, 0.004, 5));
    for (const dx of [-0.035, 0, 0.035]) parts.push(rod(DARK, [0.24 + dx, 0.46, 0.32], [0.24 + dx * 1.6, 0.4, 0.42], 0.015, 0, 4));
    return parts;
  },

  medusa({ body, second, eye, pale }) {
    const { parts, head } = humanoid({ torso: second, legs: second, boots: body, arms: body, hands: body, neck: body, belt: GOLD, chest: 0.13, rHand: [-0.27, 0.55, 0.18], lHand: [0.25, 0.5, 0.22], face: false });
    const [, y, z] = head;
    parts.push(...visage(body, head, eye, true), lathe(second, [[0.21, 0.05], [0.13, 0.36]], 0.82, 12), crown(body, 0.14, head, 1), ...held(sword(0.34, 0.034), [-0.27, 0.55, 0.18], [-0.2, 1, 0.25]));
    for (let i = 0; i < 9; i++) {
      const a = 0.75 + (i / 8) * (Math.PI * 2 - 1.5);
      const x = Math.sin(a);
      const back = Math.cos(a);
      const up = i % 2 ? 0.27 : 0.2;
      const tip: V = [x * 0.29, y + up * (0.5 + back * 0.3) + 0.02, z + back * 0.24];
      parts.push(
        ...tube(pale, [[x * 0.08, y + 0.09, z + back * 0.07], [x * 0.19, y + up, z + back * 0.13], tip], 0.038, 0.028, 5),
        gem(pale, 0.04, [tip[0], tip[1], tip[2] + 0.02], [1, 0.75, 1.3]),
        glow(gem(eye, 0.013, [tip[0], tip[1] + 0.02, tip[2] + 0.06])),
      );
    }
    return parts;
  },

  /* the giant with a second head beside the first */
  ettin(c) {
    const at: V = [0.19, 0.94, 0.09];
    return [
      ...BEASTS.giant(c),
      rod(c.body, [0.08, 0.8, 0.04], at, 0.08, 0.07, 8),
      ball(c.body, 0.105, at),
      box(c.dim, [0.16, 0.035, 0.055], [at[0], at[1] + 0.03, at[2] + 0.085], [0, 0.2, 0]),
      glow(gem(c.eye, 0.022, [at[0] - 0.038, at[1] + 0.002, at[2] + 0.1])),
      glow(gem(c.eye, 0.022, [at[0] + 0.042, at[1] + 0.002, at[2] + 0.096])),
      shell(HIDE, 0.113, at, 1.2, 1.9),
    ];
  },

  harpy({ body, second, eye, pale }) {
    const { parts, head } = torso(body, SKIN, eye, [0, 0.4, 0], [-0.17, 0.46, 0.22], [0.17, 0.46, 0.22]);
    parts.push(
      ball(body, 0.125, [0, 0.38, -0.02], [1, 0.95, 1.1]),
      ...talons(0.07, 0.34),
      ...hair(second, head),
      rod(second, [0, head[1], -0.1], [0, head[1] - 0.2, -0.17], 0.1, 0.02, 6),
      plate(second, [[-0.05, 0], [0.05, 0], [0.12, -0.2], [0, -0.24], [-0.12, -0.2]], 0.025, [0, 0.36, -0.12], [1.1, 0, 0]),
    );
    for (const side of [1, -1]) parts.push(...featherWing(pale, body, side, [0.11, 0.6, -0.06], [0.27, 0.84, -0.1], [0.4, 0.82, -0.14], 7, 0.27));
    return parts;
  },

  merfolk({ body, second, eye, pale }) {
    const { parts } = torso(pale, pale, eye, [0, 0.4, 0], [-0.25, 0.52, 0.17], [0.2, 0.42, 0.18]);
    const trident: Parts = [
      ...javelin(0.45, 0.4),
      rod(STEEL, [-0.09, 0.4, 0], [0.09, 0.4, 0], 0.016),
      rod(STEEL, [-0.09, 0.4, 0], [-0.09, 0.5, 0], 0.02, 0, 4),
      rod(STEEL, [0.09, 0.4, 0], [0.09, 0.5, 0], 0.02, 0, 4),
    ];
    parts.push(
      ...tube(body, [[0, 0.42, 0], [0, 0.22, -0.07], [0, 0.09, 0.07], [0.14, 0.05, 0.2], [0.3, 0.05, 0.14]], 0.11, 0.032, 8),
      plate(second, [[0, 0.02], [0.15, 0.13], [0.1, 0], [0.15, -0.13], [0, -0.02]], 0.02, [0.31, 0.05, 0.13], [Math.PI / 2, 0, 0.3]),
      plate(second, [[-0.08, 0], [0.04, 0.2], [0.07, 0]], 0.02, [0, 0.42, -0.11], [0, Math.PI / 2, 0]),
      rod(second, [0, 0.78, -0.02], [0, 0.93, -0.12], 0.07, 0.004, 5),
      ...held(trident, [-0.25, 0.52, 0.17], [-0.08, 1, 0]),
    );
    return parts;
  },

  centaur(c) {
    const up = torso(c.second, SKIN, DARK, [0, 0.49, 0.17], [-0.27, 0.66, 0.24], [0.22, 0.6, 0.27]);
    return [
      ...four(c, { y: 0.4, half: 0.17, r: 0.125, leg: 0.035, hoof: true, tail: [[0, 0.45, -0.27], [0, 0.4, -0.39], [0, 0.17, -0.42]], tailR: [0.04, 0.06] }),
      ...up.parts,
      ...hair(HIDE, up.head),
      ...held(javelin(0.45, 0.45), [-0.27, 0.66, 0.24], [-0.1, 1, 0.1]),
      ...roundShield(c.second, BRASS, 0.12, [0.23, 0.6, 0.3], 0.35),
    ];
  },

  lamia(c) {
    const up = torso(c.second, SKIN, c.eye, [0, 0.42, 0.18], [-0.25, 0.6, 0.27], [0.22, 0.5, 0.3]);
    return [...feline(c, { head: false }), ...up.parts, ...hair(HIDE, up.head), rod(HIDE, [0, up.head[1], 0.1], [0, up.head[1] - 0.23, 0.04], 0.11, 0.03, 7), ...held(sword(0.3, 0.032), [-0.25, 0.6, 0.27], [-0.2, 1, 0.2])];
  },

  drider({ body, second, eye, dim, pale }) {
    const up = torso(second, pale, eye, [0, 0.35, 0.09], [-0.27, 0.56, 0.24], [0.26, 0.5, 0.26]);
    return [...legs(dim, 4, 0.24, 0.42, 0.39), ball(body, 0.16, [0, 0.27, -0.17], [1, 0.9, 1.15]), ball(body, 0.115, [0, 0.25, 0.06]), ...up.parts, ...hair(WHITE, up.head), ...held(javelin(0.4, 0.42), [-0.27, 0.56, 0.24], [-0.1, 1, 0.1])];
  },

  naga(c) {
    const head: V = [0, 0.74, 0.17];
    const parts = [...coils(c, [0, 0.66, 0.14], 0.085), ...visage(c.pale, head, c.eye, true), ...hair(c.second, head)];
    for (const side of [1, -1]) parts.push(plate(c.second, [[0, 0.13], [side * 0.2, 0.08], [side * 0.14, -0.14], [0, -0.16]], 0.025, [0, 0.7, 0.07]));
    return parts;
  },

  /* a person to the waist and a serpent below: salamanders, mariliths */
  serpentfolk(c) {
    const up = torso(c.body, c.body, c.eye, [0, 0.42, 0.06], [-0.3, 0.62, 0.2], [0.3, 0.62, 0.2]);
    const [, y, z] = up.head;
    const parts = [...coils(c, [0, 0.4, 0.06], 0.09), ...up.parts, ...eyes(c.eye, 0.05, y + 0.005, z + 0.13, 0.026)];
    for (const side of [1, -1]) {
      parts.push(
        ...held(sword(0.34, 0.036, c.second, BRASS), [side * 0.3, 0.62, 0.2], [side * 0.4, 1, 0.1]),
        ...tube(c.body, [[side * 0.13, 0.55, 0.05], [side * 0.3, 0.43, 0.1], [side * 0.34, 0.4, 0.28]], 0.042, 0.035),
        gem(c.body, 0.05, [side * 0.34, 0.4, 0.29]),
        rod(c.second, [side * 0.07, y + 0.09, 0.05], [side * 0.17, y + 0.22, -0.02], 0.045, 0.003, 4),
      );
    }
    return parts;
  },

  /* ------------------------------------------------ the dead */
  zombie({ body, second, eye, dim }) {
    const { parts, head } = humanoid({ torso: second, legs: dim, boots: body, arms: body, hands: body, neck: body, chest: 0.155, rHand: [-0.2, 0.55, 0.36], lHand: [0.17, 0.47, 0.38], rElbow: [-0.24, 0.52, 0.14], lElbow: [0.25, 0.46, 0.14], hip: 0.3, lean: 0.11, step: 0.13, spread: 0.11, face: false });
    const [, y, z] = head;
    const raw = hex(0x8c2f2a);
    parts.push(
      ball(body, 0.138, [0.03, y - 0.015, z], [1, 0.95, 0.96]),
      box(DARK, [0.1, 0.055, 0.03], [0.035, y - 0.075, z + 0.115], [0, 0, 0.15]),
      box(body, [0.11, 0.035, 0.05], [0.035, y - 0.125, z + 0.1], [0.25, 0, 0.15]),
      glow(gem(eye, 0.034, [-0.02, y + 0.005, z + 0.128])),
      gem(DARK, 0.026, [0.085, y, z + 0.12]),
      /* wounds, a rib showing, and rags */
      gem(raw, 0.05, [0.08, y + 0.08, z + 0.07], [1, 0.6, 1]),
      gem(raw, 0.055, [0.075, 0.45, 0.115], [1, 1.2, 0.5]),
      rod(BONE, [0.04, 0.47, 0.135], [0.12, 0.44, 0.12], 0.011),
      rod(BONE, [0.045, 0.43, 0.13], [0.115, 0.4, 0.115], 0.011),
      sheet(second, [
        [[-0.13, 0.36, 0.08], [-0.02, 0.36, 0.1], [0.1, 0.36, 0.08]],
        [[-0.17, 0.2, 0.11], [-0.04, 0.29, 0.13], [0.13, 0.16, 0.12]],
      ]),
      rod(raw, [-0.2, 0.55, 0.35], [-0.2, 0.55, 0.375], 0.05),
    );
    for (const side of [1, -1]) {
      const at = side < 0 ? 0.55 : 0.47;
      for (const dx of [-0.028, 0, 0.028]) parts.push(rod(dim, [side * 0.185 + dx, at, 0.39], [side * 0.185 + dx * 1.3, at - 0.06, 0.45], 0.015, 0.003, 4));
    }
    return parts;
  },

  mummy({ body, second, eye, pale }) {
    const { parts, head } = humanoid({ torso: body, legs: body, boots: body, arms: body, hands: body, neck: body, belt: second, chest: 0.155, rHand: [-0.19, 0.6, 0.34], lHand: [0.23, 0.38, 0.12], rElbow: [-0.27, 0.54, 0.13], step: 0.1, face: false });
    const [, y, z] = head;
    parts.push(
      ball(body, 0.14, head),
      box(DARK, [0.16, 0.05, 0.03], [0, y + 0.005, z + 0.127]),
      ...eyes(eye, 0.045, y + 0.005, z + 0.14, 0.024),
      ring(pale, 0.135, 0.016, [0, y + 0.075, z], [Math.PI / 2 + 0.25, 0.1, 0]),
      ring(second, 0.14, 0.015, [0, y - 0.055, z], [Math.PI / 2 - 0.2, -0.15, 0]),
      ring(pale, 0.135, 0.015, [0, 0.54, 0], [Math.PI / 2, 0.35, 0]),
      ring(pale, 0.12, 0.015, [0, 0.45, 0], [Math.PI / 2, -0.3, 0]),
      /* wrappings come loose */
      sheet(pale, [
        [[-0.23, 0.57, 0.21], [-0.19, 0.57, 0.24]],
        [[-0.34, 0.27, 0.19], [-0.3, 0.26, 0.22]],
      ]),
      sheet(pale, [
        [[0.05, 0.36, 0.095], [0.11, 0.36, 0.08]],
        [[0.12, 0.09, 0.19], [0.19, 0.1, 0.16]],
      ]),
      gem(GOLD, 0.05, [0, 0.55, 0.12], [1.3, 0.8, 0.5]),
    );
    return parts;
  },

  lich({ body, second, eye, dim }) {
    const { parts, head } = humanoid({ torso: second, legs: second, boots: DARK, arms: second, hands: body, neck: body, rHand: [-0.29, 0.56, 0.17], lHand: [0.23, 0.58, 0.26], face: false });
    const [, y, z] = head;
    parts.push(
      ...robe(second, GOLD),
      ball(body, 0.132, head),
      box(body, [0.11, 0.06, 0.08], [0, y - 0.11, z + 0.06]),
      box(DARK, [0.08, 0.014, 0.02], [0, y - 0.105, z + 0.105]),
      gem(DARK, 0.022, [0, y - 0.045, z + 0.13], [1, 1.3, 0.6]),
      ring(GOLD, 0.11, 0.02, [0, y + 0.085, z - 0.01]),
      cape(dim, 0.05, 0.27, 0.66, 0.27),
      ...held(staff(0.53, 0.42, IRON), [-0.29, 0.56, 0.17], [-0.05, 1, 0]),
      glow(gem(eye, 0.08, [-0.31, 1.03, 0.17])),
      glow(gem(eye, 0.06, [0.23, 0.66, 0.27])),
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push(rod(GOLD, [Math.sin(a) * 0.11, y + 0.085, z - 0.01 + Math.cos(a) * 0.11], [Math.sin(a) * 0.13, y + 0.21, z - 0.01 + Math.cos(a) * 0.13], 0.025, 0.002, 4));
    }
    for (const side of [1, -1]) {
      parts.push(gem(DARK, 0.045, [side * 0.05, y + 0.005, z + 0.11], [1, 1, 0.6]), glow(gem(eye, 0.024, [side * 0.05, y + 0.003, z + 0.135])), ball(GOLD, 0.075, [side * 0.18, 0.59, 0], [1.2, 0.6, 1]));
    }
    return parts;
  },

  vampire({ body, second, eye }) {
    const skin = hex(0xd9d2dc);
    const { parts, head } = humanoid({ torso: body, legs: DARK, boots: DARK, arms: body, hands: skin, neck: skin, belt: second, chest: 0.135, rHand: [-0.29, 0.56, 0.2], lHand: [0.3, 0.46, 0.16], face: false });
    const [, y, z] = head;
    parts.push(
      ...visage(skin, head, eye, true),
      ...hair(DARK, head),
      box(skin, [0.1, 0.2, 0.02], [0, 0.48, 0.107]),
      gem(second, 0.038, [0, 0.55, 0.125], [1, 1.3, 0.6]),
      cape(second, 0.04, 0.34, 0.63, 0.3),
      lathe(body, [[0.17, 0.2], [0.12, 0.35]], 0.82, 10),
    );
    for (const side of [1, -1]) {
      parts.push(
        /* the collar */
        sheet(second, [
          [[0, 0.6, -0.12], [side * 0.14, 0.61, -0.04]],
          [[side * 0.03, 0.83, -0.19], [side * 0.27, 0.88, -0.07]],
        ]),
        rod(WHITE, [side * 0.028, y - 0.066, z + 0.13], [side * 0.026, y - 0.105, z + 0.13], 0.012, 0.001, 4),
      );
      /* long nails, one hand raised and one low */
      const [hy, hz, up] = side < 0 ? [0.56, 0.21, 0.06] : [0.46, 0.17, -0.06];
      for (const dx of [-0.03, 0.03]) parts.push(rod(skin, [side * 0.3 + dx * 0.4, hy, hz], [side * 0.3 + dx, hy + up, hz + 0.09], 0.017, 0.002, 4));
    }
    return parts;
  },

  /* no legs: a shroud trailing to a wisp that just touches the floor */
  spectre({ body, second, eye, dim }) {
    const parts: Parts = [
      ...tube(body, [[0.04, 0.03, -0.27], [0, 0.11, -0.13], [0, 0.22, -0.02], [0, 0.42, 0]], 0.008, 0.11, 8),
      lathe(body, [[0.11, 0.33], [0.155, 0.45], [0.135, 0.6], [0.165, 0.66], [0.06, 0.73]], 0.85, 11),
      ball(DARK, 0.1, [0, 0.8, 0.035]),
      ...hood(body, 0.145, [0, 0.82, 0.02], 0.85),
      rod(DARK, [0, 0.72, 0], [0, 0.8, 0.03], 0.07, 0.055),
      rod(body, [0, 0.9, -0.06], [0, 0.93, -0.22], 0.07, 0.003, 6),
      ...eyes(eye, 0.042, 0.81, 0.13, 0.03),
    ];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.2;
      const x = Math.sin(a);
      const z = Math.cos(a);
      parts.push(rod(i % 2 ? second : body, [x * 0.1, 0.46, z * 0.08], [x * 0.2, 0.19 + (i % 3) * 0.06, z * 0.17 - 0.08], 0.06, 0.002, 4));
    }
    for (const side of [1, -1]) {
      const hand: V = [side * 0.24, 0.57, 0.31];
      parts.push(
        ...tube(body, [[side * 0.13, 0.64, 0], [side * 0.3, 0.55, 0.11], hand], 0.062, 0.028, 7),
        sheet(second, [
          [[side * 0.16, 0.62, 0.01], [side * 0.3, 0.55, 0.11]],
          [[side * 0.2, 0.34, -0.09], [side * 0.34, 0.33, 0.04]],
        ]),
      );
      for (const dx of [-0.05, 0, 0.05]) parts.push(rod(dim, hand, [hand[0] + side * 0.02 + dx, 0.53 - Math.abs(dx), 0.43], 0.016, 0.001, 4));
    }
    return parts;
  },

  /* a light with nothing holding it up but its own trailing sparks */
  wisp({ body, eye, pale }) {
    const parts: Parts = [glow(ball(eye, 0.17, [0, 0.6, 0])), glow(gem(pale, 0.115, [0, 0.62, 0.09]))];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      parts.push(glow(rod(i % 2 ? body : eye, [Math.sin(a) * 0.12, 0.6 + Math.cos(a) * 0.12, 0], [Math.sin(a + 0.35) * (i % 2 ? 0.27 : 0.34), 0.6 + Math.cos(a + 0.35) * (i % 2 ? 0.27 : 0.34), -0.02], 0.055, 0.001, 4)));
    }
    /* sparks falling to the floor, each touching the next */
    const trail: [number, number, number, number][] = [[0, 0.41, -0.01, 0.07], [0.04, 0.3, 0.01, 0.055], [0.01, 0.21, 0.04, 0.045], [-0.04, 0.13, 0.02, 0.036], [-0.02, 0.07, -0.02, 0.03], [0.02, 0.025, -0.03, 0.025]];
    for (const [x, y, z, r] of trail) parts.push(glow(gem(body, r, [x, y, z], [1, 1.45, 1])));
    return parts;
  },

  /* ------------------------------------------------ four legs */
  bear(c) {
    const parts = four(c, { y: 0.38, half: 0.13, r: 0.18, leg: 0.068, head: [0, 0.57, 0.27], headR: 0.125, snout: [0.055, 0.05] });
    parts.push(ball(c.body, 0.13, [0, 0.5, 0.06], [1.05, 0.9, 1]), gem(c.body, 0.06, [0, 0.42, -0.31]));
    for (const side of [1, -1]) parts.push(ball(c.body, 0.052, [side * 0.092, 0.68, 0.24], [1, 1, 0.6]), ball(c.pale, 0.028, [side * 0.092, 0.68, 0.265], [1, 1, 0.4]));
    return parts;
  },

  /* stripes are in the second colour, which on a panther is nearly the first */
  cat(c) {
    const parts = feline(c);
    for (const z of [-0.14, -0.065, 0.01, 0.085]) parts.push(ring(c.second, 0.11, 0.015, [0, 0.33, z], [0, 0, 0]));
    return parts;
  },

  lion: (c) => feline(c, { mane: true }),

  sabre(c) {
    const parts = feline(c);
    parts.push(ball(c.body, 0.11, [0, 0.42, 0.13]));
    for (const side of [1, -1]) parts.push(rod(BONE, [side * 0.042, 0.44, 0.39], [side * 0.05, 0.27, 0.4], 0.024, 0.001, 5));
    return parts;
  },

  horse: (c) => horse(c, c.second),

  unicorn: (c) => [...horse(c, c.second), glow(rod(c.eye, [0, 0.86, 0.32], [0, 1.12, 0.45], 0.026, 0.001, 6))],

  pegasus: (c) => [...horse(c, c.second), ...pinions(c, 0.55)],

  nightmare(c) {
    const parts = horse(c, c.eye, true);
    for (const [y, z] of [[0.9, 0.2], [0.72, 0.1], [0.55, -0.32]]) parts.push(...flame(c.eye, c.second, [0, y, z], 0.07));
    return parts;
  },

  hippogriff(c) {
    const head: V = [0, 0.77, 0.3];
    return [
      ...four(c, { y: 0.43, half: 0.16, r: 0.12, leg: 0.036, head, headR: 0.085, ear: 0.075, hoof: true, tail: [[0, 0.47, -0.25], [0, 0.42, -0.38], [0, 0.22, -0.42]], tailR: [0.035, 0.06] }),
      ...beak(head, 0.085, 0.08),
      ball(c.pale, 0.1, [0, 0.55, 0.22], [0.9, 1.3, 0.8]),
      ...pinions(c, 0.52),
    ];
  },

  griffon(c) {
    const head: V = [0, 0.66, 0.3];
    const parts = [
      ...feline(c, { head: false }),
      rod(c.pale, [0, 0.36, 0.19], head, 0.11, 0.08, 9),
      ball(c.pale, 0.105, head),
      ...beak(head, 0.105, 0.085),
      ...eyes(c.eye, 0.065, 0.69, 0.375, 0.025),
      ...pinions(c, 0.42),
    ];
    for (const side of [1, -1]) {
      parts.push(rod(c.pale, [side * 0.05, 0.73, 0.28], [side * 0.11, 0.85, 0.2], 0.035, 0.003, 4));
      for (const dx of [-0.045, 0, 0.045]) parts.push(rod(GOLD, [side * 0.097 + dx * 0.5, 0.045, 0.2], [side * 0.097 + dx, 0.008, 0.29], 0.022, 0.003, 4));
    }
    return parts;
  },

  sphinx(c) {
    const head: V = [0, 0.66, 0.26];
    const parts = [
      ...feline(c, { head: false }),
      rod(c.body, [0, 0.38, 0.17], head, 0.1, 0.07, 9),
      ...visage(c.body, head, c.eye, true),
      /* the striped headcloth */
      shell(c.second, 0.158, head, 0.85, 2.1),
      crown(c.second, 0.158, head),
      ...pinions(c, 0.42),
    ];
    for (const side of [1, -1]) parts.push(box(c.second, [0.07, 0.24, 0.05], [side * 0.13, 0.55, 0.28], [0, 0, side * 0.12]), box(GOLD, [0.075, 0.03, 0.055], [side * 0.14, 0.47, 0.28], [0, 0, side * 0.12]));
    return parts;
  },

  manticore(c) {
    const parts = [
      ...feline(c, { mane: true, tail: false }),
      ...tube(c.body, [[0, 0.35, -0.24], [0, 0.34, -0.42], [0, 0.58, -0.49], [0, 0.8, -0.38]], 0.05, 0.034),
      ball(c.dim, 0.065, [0, 0.82, -0.36]),
      ...vanes(c, 0.42),
    ];
    for (const [x, y, z] of [[0, 0.88, -0.22], [0.09, 0.9, -0.34], [-0.09, 0.9, -0.34], [0, 0.95, -0.36]]) parts.push(rod(BONE, [0, 0.82, -0.36], [x, y, z], 0.022, 0.001, 4));
    return parts;
  },

  /* a lion's front with a goat and a dragon growing out beside it */
  chimera(c) {
    const goat: V = [-0.25, 0.6, 0.2];
    const drake: V = [0.24, 0.7, 0.18];
    const parts = [
      ...feline(c, { mane: true }),
      ...tube(c.pale, [[-0.07, 0.38, 0.14], [-0.2, 0.46, 0.14], goat], 0.075, 0.05),
      gem(c.pale, 0.082, goat),
      rod(c.pale, [-0.25, 0.58, 0.24], [-0.27, 0.53, 0.35], 0.05, 0.03),
      ...tube(BONE, [[-0.27, 0.65, 0.2], [-0.34, 0.75, 0.13], [-0.4, 0.69, 0.07]], 0.028, 0.004, 5),
      ...tube(c.second, [[0.07, 0.38, 0.14], [0.2, 0.5, 0.1], drake], 0.075, 0.05),
      gem(c.second, 0.085, drake),
      rod(c.second, [0.24, 0.7, 0.22], [0.27, 0.66, 0.39], 0.056, 0.032),
      rod(BONE, [0.2, 0.76, 0.17], [0.19, 0.89, 0.09], 0.025, 0.002, 4),
      rod(BONE, [0.29, 0.76, 0.17], [0.34, 0.88, 0.09], 0.025, 0.002, 4),
      ...vanes(c, 0.42),
    ];
    for (const dx of [-0.035, 0.035]) {
      parts.push(glow(gem(c.eye, 0.018, [-0.25 + dx, 0.625, 0.265])), glow(gem(c.eye, 0.02, [0.24 + dx, 0.73, 0.245])));
    }
    return parts;
  },

  deer: (c) => stag(c, 1),
  elk: (c) => stag(c, 1.4),

  goat(c) {
    const parts = four(c, { y: 0.34, half: 0.13, r: 0.11, leg: 0.032, head: [0, 0.56, 0.23], headR: 0.078, snout: [0.07, 0.036], ear: 0.055, hoof: true, tail: [[0, 0.38, -0.2], [0, 0.46, -0.25]] });
    parts.push(rod(c.pale, [0, 0.5, 0.32], [0, 0.37, 0.33], 0.035, 0.003, 5));
    for (const side of [1, -1]) parts.push(...tube(BONE, [[side * 0.04, 0.62, 0.22], [side * 0.09, 0.76, 0.16], [side * 0.14, 0.73, 0.03], [side * 0.17, 0.6, 0.06]], 0.036, 0.008));
    return parts;
  },

  camel(c) {
    const head: V = [0, 0.82, 0.34];
    const parts = [
      ...four(c, { y: 0.48, half: 0.15, r: 0.12, leg: 0.03, hoof: true, tail: [[0, 0.5, -0.24], [0, 0.42, -0.31], [0, 0.28, -0.3]], tailR: [0.02, 0.03] }),
      ...tube(c.body, [[0, 0.47, 0.17], [0, 0.45, 0.3], [0, 0.66, 0.34], head], 0.07, 0.05, 8),
      ball(c.body, 0.07, head),
      rod(c.pale, [0, 0.8, 0.37], [0, 0.76, 0.47], 0.052, 0.04),
      ball(c.pale, 0.04, [0, 0.76, 0.47]),
      ...eyes(c.eye, 0.04, 0.84, 0.395, 0.018),
      /* two humps and a blanket between them */
      ball(c.body, 0.09, [0, 0.6, 0.06], [0.9, 1.15, 0.95]),
      ball(c.body, 0.085, [0, 0.59, -0.13], [0.9, 1.1, 0.95]),
      box(c.second, [0.26, 0.035, 0.09], [0, 0.6, -0.035]),
    ];
    for (const side of [1, -1]) parts.push(rod(c.body, [side * 0.035, 0.87, 0.33], [side * 0.07, 0.93, 0.31], 0.022, 0.003, 4), box(c.second, [0.02, 0.17, 0.1], [side * 0.125, 0.52, -0.035], [0, 0, side * 0.1]));
    return parts;
  },

  boar(c) {
    const parts = four(c, { y: 0.3, half: 0.13, r: 0.155, leg: 0.042, head: [0, 0.31, 0.26], headR: 0.115, hoof: true, ear: 0.075, tail: [[0, 0.34, -0.26], [0, 0.42, -0.34], [0.04, 0.37, -0.37]], tailR: [0.018, 0.008] });
    parts.push(rod(c.body, [0, 0.29, 0.32], [0, 0.245, 0.45], 0.085, 0.055), rod(c.pale, [0, 0.245, 0.445], [0, 0.238, 0.475], 0.058, 0.058, 10));
    for (const side of [1, -1]) parts.push(gem(DARK, 0.016, [side * 0.022, 0.245, 0.48]), ...tube(BONE, [[side * 0.05, 0.215, 0.4], [side * 0.1, 0.22, 0.45], [side * 0.11, 0.31, 0.45]], 0.022, 0.004, 5));
    for (let i = 0; i < 6; i++) parts.push(rod(c.second, [0, 0.42, 0.22 - i * 0.075], [0, 0.55 - i * 0.012, 0.17 - i * 0.085], 0.04, 0.002, 4));
    return parts;
  },

  /* rhinoceros, hippopotamus and anything else built like a wall */
  hulk(c) {
    const parts = four(c, { y: 0.32, half: 0.16, r: 0.175, leg: 0.062, head: [0, 0.34, 0.31], headR: 0.115, snout: [0.045, 0.065], ear: 0.07, tail: [[0, 0.38, -0.31], [0, 0.22, -0.37]], tailR: [0.022, 0.01] });
    parts.push(rod(BONE, [0, 0.36, 0.47], [0, 0.6, 0.49], 0.042, 0.001, 6), rod(BONE, [0, 0.44, 0.41], [0, 0.55, 0.42], 0.028, 0.001, 5), ball(c.body, 0.13, [0, 0.45, 0.04], [1.1, 0.8, 1.1]));
    return parts;
  },

  elephant(c) {
    const parts = four(c, { y: 0.45, half: 0.13, r: 0.19, leg: 0.068, head: [0, 0.66, 0.24], headR: 0.135, tail: [[0, 0.52, -0.3], [0, 0.36, -0.4], [0, 0.24, -0.4]], tailR: [0.022, 0.012] });
    parts.push(...tube(c.body, [[0, 0.61, 0.34], [0, 0.45, 0.43], [0, 0.26, 0.42], [0, 0.2, 0.49]], 0.058, 0.028, 8));
    for (const side of [1, -1]) {
      parts.push(
        plate(c.pale, [[0, 0.11], [side * 0.14, 0.14], [side * 0.19, 0], [side * 0.11, -0.16], [0, -0.1]], 0.03, [side * 0.1, 0.68, 0.21], [0, side * -0.35, 0]),
        ...tube(BONE, [[side * 0.065, 0.57, 0.33], [side * 0.11, 0.45, 0.44], [side * 0.12, 0.49, 0.52]], 0.024, 0.006, 5),
      );
    }
    return parts;
  },

  rodent(c) {
    const parts = four(c, { y: 0.17, half: 0.1, r: 0.125, leg: 0.028, head: [0, 0.22, 0.21], headR: 0.09, snout: [0.085, 0.028] });
    parts.push(...tube(c.second, [[0, 0.15, -0.2], [0.1, 0.05, -0.36], [0.28, 0.04, -0.3], [0.34, 0.04, -0.12]], 0.03, 0.008));
    for (const side of [1, -1]) {
      parts.push(
        ball(c.second, 0.048, [side * 0.078, 0.31, 0.18], [1, 1, 0.35]),
        rod(BONE, [side * 0.012, 0.165, 0.37], [side * 0.012, 0.12, 0.375], 0.012, 0.004, 4),
        rod(c.pale, [side * 0.02, 0.185, 0.37], [side * 0.14, 0.2, 0.36], 0.004, 0.001, 3),
        rod(c.pale, [side * 0.02, 0.175, 0.37], [side * 0.14, 0.15, 0.35], 0.004, 0.001, 3),
      );
    }
    return parts;
  },

  /* knuckles on the floor, all shoulders */
  ape({ body, eye, dim, pale }) {
    const { parts, head } = humanoid({ torso: body, legs: body, boots: dim, arms: body, hands: dim, neck: body, belt: body, chest: 0.2, hip: 0.27, lean: 0.11, spread: 0.14, step: 0.02, rHand: [-0.31, 0.09, 0.24], lHand: [0.31, 0.09, 0.22], rElbow: [-0.36, 0.34, 0.08], lElbow: [0.36, 0.34, 0.08], face: false });
    const [, y, z] = head;
    parts.push(
      ball(body, 0.135, head),
      ball(body, 0.18, [0, 0.53, 0.03], [1.35, 0.85, 0.95]),
      ball(pale, 0.115, [0, 0.47, 0.13], [1.2, 1, 0.55]),
      box(dim, [0.19, 0.045, 0.07], [0, y + 0.045, z + 0.11]),
      ball(pale, 0.085, [0, y - 0.05, z + 0.085], [1.15, 0.85, 0.9]),
      box(DARK, [0.09, 0.016, 0.02], [0, y - 0.072, z + 0.158]),
      ...eyes(eye, 0.048, y + 0.008, z + 0.124, 0.022),
    );
    for (const side of [1, -1]) parts.push(ball(dim, 0.075, [side * 0.31, 0.075, 0.24], [1, 0.9, 1.1]), gem(pale, 0.04, [side * 0.135, y, z - 0.01], [0.5, 1, 1]));
    return parts;
  },

  /* ------------------------------------------------ scales and skin */
  lizard: (c) => sprawl(c, 0.15),
  crocodile: (c) => sprawl(c, 0.27),

  theropod({ body, second, eye, dim, pale }) {
    const parts: Parts = [
      ball(body, 0.165, [0, 0.45, -0.02], [1, 1, 1.35]),
      ball(pale, 0.13, [0, 0.4, 0.05], [0.9, 0.9, 1.3]),
      ...tube(body, [[0, 0.46, -0.18], [0, 0.45, -0.34], [0, 0.34, -0.5]], 0.11, 0.012, 8),
      ...tube(body, [[0, 0.49, 0.11], [0, 0.64, 0.19], [0, 0.72, 0.24]], 0.1, 0.09, 8),
      ball(body, 0.11, [0, 0.73, 0.25], [1, 0.9, 1.1]),
      rod(body, [0, 0.74, 0.28], [0, 0.71, 0.49], 0.085, 0.05),
      rod(second, [0, 0.64, 0.27], [0, 0.56, 0.45], 0.055, 0.03),
      box(dim, [0.19, 0.035, 0.07], [0, 0.815, 0.3], [0.2, 0, 0]),
      ...eyes(eye, 0.075, 0.775, 0.33, 0.028),
    ];
    for (const side of [1, -1]) {
      for (const z of [0.36, 0.41, 0.46]) parts.push(rod(BONE, [side * 0.045, 0.69, z], [side * 0.048, 0.635, z + 0.005], 0.014, 0.001, 4));
      parts.push(
        ...tube(body, [[side * 0.11, 0.43, -0.05], [side * 0.18, 0.25, 0.09], [side * 0.16, 0.09, -0.04], [side * 0.17, 0.04, 0.03]], 0.09, 0.038, 7),
        ...paw(dim, BONE, [side * 0.17, 0, 0.06], 0.07),
        ...tube(body, [[side * 0.12, 0.45, 0.14], [side * 0.19, 0.37, 0.22], [side * 0.16, 0.39, 0.31]], 0.032, 0.018, 5),
        rod(BONE, [side * 0.16, 0.39, 0.31], [side * 0.15, 0.34, 0.36], 0.014, 0, 4),
      );
    }
    for (let i = 0; i < 6; i++) parts.push(rod(second, [0, 0.62 - Math.abs(i - 1) * 0.022, 0.08 - i * 0.078], [0, 0.71 - i * 0.026, 0.04 - i * 0.085], 0.032, 0.002, 4));
    return parts;
  },

  frog({ body, second, eye, pale }) {
    const parts: Parts = [
      ball(body, 0.18, [0, 0.17, -0.04], [1.1, 0.8, 1.15]),
      ball(body, 0.14, [0, 0.24, 0.11], [1.3, 0.75, 1.05]),
      box(DARK, [0.27, 0.016, 0.03], [0, 0.215, 0.253]),
      ball(pale, 0.11, [0, 0.16, 0.13], [1.25, 0.75, 1]),
    ];
    for (const side of [1, -1]) {
      parts.push(
        ball(body, 0.068, [side * 0.105, 0.35, 0.13]),
        glow(gem(eye, 0.045, [side * 0.112, 0.362, 0.18])),
        box(DARK, [0.012, 0.045, 0.012], [side * 0.116, 0.365, 0.222]),
        ...tube(body, [[side * 0.13, 0.14, -0.11], [side * 0.34, 0.24, -0.13], [side * 0.3, 0.045, 0.01], [side * 0.4, 0.028, 0.1]], 0.072, 0.028, 7),
        ...tube(body, [[side * 0.14, 0.15, 0.09], [side * 0.21, 0.09, 0.19], [side * 0.19, 0.03, 0.24]], 0.04, 0.026),
        gem(second, 0.045, [side * 0.09, 0.3, -0.08], [1, 0.5, 1]),
        gem(second, 0.03, [side * 0.05, 0.28, -0.18], [1, 0.5, 1]),
      );
      for (const dx of [-0.033, 0, 0.033]) parts.push(gem(body, 0.027, [side * 0.19 + dx, 0.022, 0.263]), gem(body, 0.029, [side * 0.41 + dx, 0.024, 0.125 + Math.abs(dx) * 0.4]));
    }
    return parts;
  },

  turtle: (c) => chelonian(c, [0, 0.29, 0.35], true),
  plesiosaur: (c) => chelonian(c, [0, 0.72, 0.33], false),

  snake: (c) => [...coils(c, [0, 0.56, 0.16]), ...viper(c, [0, 0.56, 0.16], 1.25)],

  /* hooded, so the venomous ones look it */
  cobra: (c) => [
    ...coils(c, [0, 0.64, 0.14], 0.065),
    ...viper(c, [0, 0.64, 0.14], 1.15),
    ball(c.body, 0.13, [0, 0.55, 0.075], [1.35, 1.25, 0.3]),
    ball(c.second, 0.045, [0.08, 0.57, 0.11], [1, 1.2, 0.3]),
    ball(c.second, 0.045, [-0.08, 0.57, 0.11], [1, 1.2, 0.3]),
  ],

  couatl(c) {
    const parts = [...coils(c, [0, 0.68, 0.15], 0.065), ...viper(c, [0, 0.68, 0.15], 1.2)];
    for (const side of [1, -1]) parts.push(...featherWing(c.pale, c.second, side, [0.05, 0.44, 0.06], [0.24, 0.71, 0], [0.4, 0.76, -0.07], 7, 0.27));
    return parts;
  },

  /* a great eyeless mouth on the end of a thick body */
  worm({ body, second, eye, pale }) {
    const top: V = [0, 0.64, 0.17];
    const parts: Parts = [
      ...tube(body, [[0.33, 0.04, -0.16], [0.1, 0.07, -0.33], [-0.2, 0.09, -0.19], [-0.19, 0.12, 0.08], [0, 0.2, 0.04], [0, 0.45, -0.02], top], 0.03, 0.145, 9),
      ball(body, 0.15, top),
      ball(DARK, 0.11, [0, 0.69, 0.25], [1, 1, 0.55]),
      ring(pale, 0.115, 0.035, [0, 0.69, 0.27], [-0.4, 0, 0]),
      ring(second, 0.135, 0.024, [0, 0.3, 0.02]),
      ring(second, 0.14, 0.024, [0, 0.46, -0.02]),
    ];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const x = Math.sin(a);
      const y = Math.cos(a);
      parts.push(rod(BONE, [x * 0.11, 0.69 + y * 0.1, 0.275 - y * 0.045], [x * 0.035, 0.69 + y * 0.03, 0.37 - y * 0.015], 0.024, 0.001, 4));
    }
    for (const x of [-0.1, 0.1]) parts.push(glow(gem(eye, 0.025, [x, 0.77, 0.21])));
    return parts;
  },

  hydra({ body, second, eye, dim, pale }) {
    const parts: Parts = [
      ball(body, 0.19, [0, 0.23, -0.08], [1.25, 0.85, 1]),
      ...tube(body, [[0, 0.22, -0.22], [0.12, 0.09, -0.38], [0.32, 0.05, -0.3]], 0.1, 0.012, 7),
    ];
    for (const side of [1, -1]) parts.push(rod(body, [side * 0.13, 0.22, 0.02], [side * 0.23, 0.05, 0.09], 0.075, 0.055), ...paw(dim, BONE, [side * 0.23, 0, 0.1], 0.065));
    /* five necks: where each head is */
    for (const [x, y] of [[-0.34, 0.56], [-0.19, 0.83], [0.01, 1], [0.2, 0.77], [0.34, 0.52]]) {
      const z = 0.19;
      parts.push(
        ...tube(body, [[x * 0.25, 0.27, -0.02], [x * 0.85, 0.2 + y * 0.45, -0.03], [x * 0.7, y - 0.07, 0.05], [x, y, z]], 0.075, 0.045, 7),
        ball(body, 0.068, [x, y, z + 0.02], [1, 0.9, 1.2]),
        rod(body, [x, y + 0.008, z + 0.06], [x, y - 0.01, z + 0.16], 0.046, 0.03, 6),
        rod(second, [x, y - 0.045, z + 0.05], [x, y - 0.075, z + 0.14], 0.03, 0.016, 5),
        glow(gem(eye, 0.021, [x + 0.043, y + 0.03, z + 0.075])),
        glow(gem(eye, 0.021, [x - 0.043, y + 0.03, z + 0.075])),
        rod(pale, [x, y + 0.05, z - 0.01], [x, y + 0.13, z - 0.08], 0.028, 0.002, 4),
      );
    }
    return parts;
  },

  seahorse({ body, second, eye, pale }) {
    const head: V = [0, 0.77, 0.08];
    const parts: Parts = [
      ...tube(body, [[0.09, 0.1, 0.02], [0.13, 0.03, -0.09], [-0.01, 0.03, -0.16], [-0.09, 0.09, -0.03], [0, 0.22, 0.05], [0, 0.42, 0.09], [0, 0.58, 0.02], head], 0.022, 0.085, 8),
      ball(body, 0.11, [0, 0.45, 0.07], [0.9, 1.35, 1]),
      ball(pale, 0.085, [0, 0.43, 0.13], [0.8, 1.35, 0.7]),
      ball(body, 0.105, head),
      rod(body, [0, 0.75, 0.15], [0, 0.68, 0.32], 0.042, 0.032),
      gem(DARK, 0.03, [0, 0.678, 0.325]),
      ...eyes(eye, 0.072, 0.8, 0.145, 0.032),
      plate(second, [[0, -0.14], [-0.16, -0.08], [-0.18, 0.06], [-0.1, 0.12], [0, 0.1]], 0.02, [0, 0.46, -0.04], [0, -Math.PI / 2, 0]),
    ];
    for (const [y, z] of [[0.87, 0.06], [0.83, -0.02], [0.68, -0.05]]) parts.push(rod(second, [0, y - 0.03, z + 0.02], [0, y + 0.07, z - 0.05], 0.03, 0.002, 4));
    return parts;
  },

  fish: (c) => swimmer(c),

  /* three eyes one above another, and feelers hanging from its jaw */
  aboleth(c) {
    const parts = swimmer(c, false);
    for (const y of [0.32, 0.4, 0.48]) parts.push(ball(DARK, 0.038, [0, y, 0.31], [1.2, 1, 0.6]), glow(gem(c.eye, 0.026, [0, y, 0.335], [1.3, 0.8, 0.6])));
    for (const side of [1, -1]) {
      parts.push(
        ...tube(c.second, [[side * 0.07, 0.26, 0.25], [side * 0.25, 0.16, 0.35], [side * 0.31, 0.03, 0.24], [side * 0.43, 0.025, 0.14]], 0.045, 0.012),
        ...tube(c.second, [[side * 0.1, 0.3, 0.19], [side * 0.3, 0.32, 0.25], [side * 0.41, 0.19, 0.29]], 0.036, 0.008),
      );
    }
    return parts;
  },

  octopus({ body, second, eye, dim }) {
    const parts: Parts = [ball(body, 0.175, [0, 0.47, -0.07], [1, 1.2, 1.1]), ball(body, 0.13, [0, 0.3, 0])];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const x = Math.sin(a);
      const z = Math.cos(a);
      parts.push(...tube(i % 2 ? second : body, [[x * 0.07, 0.27, z * 0.07], [x * 0.21, 0.12, z * 0.2], [x * 0.36, 0.035, z * 0.33], [x * 0.42 + z * 0.11, 0.03 + (i % 2) * 0.12, z * 0.39 - x * 0.11]], 0.072, 0.012, 6));
    }
    for (const side of [1, -1]) {
      parts.push(ball(dim, 0.062, [side * 0.1, 0.4, 0.085]), glow(gem(eye, 0.044, [side * 0.11, 0.4, 0.13], [1, 1, 0.6])), box(DARK, [0.014, 0.05, 0.012], [side * 0.112, 0.4, 0.156]));
    }
    return parts;
  },

  /* ------------------------------------------------ wings */
  bat(c) {
    const head: Parts = [gem(c.dim, 0.035, [0, 0.58, 0.145])];
    for (const side of [1, -1]) {
      head.push(rod(c.body, [side * 0.055, 0.66, 0.04], [side * 0.15, 0.85, 0], 0.055, 0.003, 4), rod(BONE, [side * 0.025, 0.56, 0.135], [side * 0.027, 0.51, 0.14], 0.012, 0.001, 4));
    }
    return chiroptera(c, head);
  },

  /* a long beak one way and a long crest the other */
  pterosaur: (c) => chiroptera(c, [rod(c.pale, [0, 0.6, 0.1], [0, 0.53, 0.37], 0.055, 0.004, 5), rod(c.second, [0, 0.64, 0.02], [0, 0.82, -0.2], 0.05, 0.004, 4)]),

  stirge: (c) =>
    chiroptera(c, [
      rod(c.second, [0, 0.58, 0.12], [0, 0.4, 0.37], 0.026, 0.004, 5),
      rod(c.body, [0.05, 0.67, 0.05], [0.13, 0.8, 0.08], 0.012, 0.004, 4),
      rod(c.body, [-0.05, 0.67, 0.05], [-0.13, 0.8, 0.08], 0.012, 0.004, 4),
    ]),

  eagle: (c) => bird(c, { y: 0.4, head: [0, 0.64, 0.15], r: 0.09, beak: 0.08, neck: c.pale }),

  owl(c) {
    const parts = bird(c, { y: 0.34, head: [0, 0.6, 0.07], r: 0.14, beak: 0.015, span: 0.7 });
    for (const side of [1, -1]) {
      parts.push(
        ball(c.pale, 0.075, [side * 0.063, 0.62, 0.175], [1, 1, 0.35]),
        glow(gem(c.eye, 0.038, [side * 0.063, 0.625, 0.2], [1, 1, 0.5])),
        gem(DARK, 0.018, [side * 0.063, 0.625, 0.225]),
        rod(c.body, [side * 0.08, 0.7, 0.07], [side * 0.14, 0.84, 0.05], 0.042, 0.003, 4),
      );
    }
    return parts;
  },

  vulture(c) {
    const parts = bird(c, { y: 0.34, head: [0, 0.55, 0.27], r: 0.068, beak: 0.08, neck: hex(0xc98a86), span: 0.8 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      parts.push(gem(c.pale, 0.042, [Math.sin(a) * 0.075, 0.455 + Math.cos(a) * 0.02, 0.09 + Math.cos(a) * 0.065]));
    }
    parts.push(ball(c.body, 0.11, [0, 0.47, -0.03], [1.1, 0.9, 1]));
    return parts;
  },

  /* a tall runner with a beak like a hatchet and no use for its wings */
  axebeak(c) {
    const head: V = [0, 0.8, 0.2];
    return [
      ball(c.body, 0.16, [0, 0.45, -0.05], [1, 0.95, 1.25]),
      ...talons(0.085, 0.4),
      ...tube(c.pale, [[0, 0.5, 0.08], [0, 0.66, 0.2], head], 0.065, 0.05, 8),
      ball(c.body, 0.085, head),
      plate(GOLD, [[0, 0.07], [0.15, 0.04], [0.19, -0.11], [0.12, -0.05], [0, -0.05]], 0.06, [0, 0.8, 0.26], [0, -Math.PI / 2, 0]),
      ...eyes(c.eye, 0.055, 0.83, 0.26, 0.02),
      ...[1, -1].map((side) => plate(c.second, [[0.08, 0.06], [-0.16, 0.03], [-0.2, -0.08], [-0.02, -0.08]], 0.035, [side * 0.165, 0.47, -0.02], [0, -Math.PI / 2, 0])),
      rod(c.second, [0, 0.5, -0.22], [0, 0.66, -0.4], 0.07, 0.003, 5),
      rod(c.second, [0, 0.47, -0.22], [0, 0.5, -0.45], 0.06, 0.003, 5),
      rod(c.second, [0, 0.88, 0.17], [0, 0.98, 0.07], 0.035, 0.002, 4),
    ];
  },

  cockatrice(c) {
    const red = hex(0xc83c30);
    const parts = bird(c, { y: 0.39, head: [0, 0.64, 0.17], r: 0.085, beak: 0.07, span: 0.85 });
    for (let i = 0; i < 3; i++) parts.push(gem(red, 0.042, [0, 0.74 - i * 0.012, 0.2 - i * 0.055], [0.45, 1.3, 1]));
    parts.push(gem(red, 0.035, [0, 0.55, 0.225], [0.6, 1.4, 0.8]), ...tube(c.pale, [[0, 0.34, -0.13], [0.04, 0.16, -0.34], [0.24, 0.05, -0.35], [0.38, 0.05, -0.16]], 0.055, 0.008));
    return parts;
  },

  /* ------------------------------------------------ many legs */
  spider({ body, second, eye, dim }) {
    const parts: Parts = [
      ...legs(dim, 4, 0.24, 0.44, 0.39, 0.036),
      ball(body, 0.175, [0, 0.29, -0.16], [1, 0.9, 1.15]),
      ball(body, 0.11, [0, 0.23, 0.08]),
      gem(second, 0.075, [0, 0.44, -0.17], [0.8, 0.35, 1.5]),
      ...eyes(eye, 0.035, 0.27, 0.18, 0.028),
      ...eyes(eye, 0.072, 0.29, 0.155, 0.018),
    ];
    for (const side of [1, -1]) parts.push(rod(dim, [side * 0.042, 0.21, 0.16], [side * 0.05, 0.14, 0.23], 0.032, 0.022, 5), rod(BONE, [side * 0.05, 0.14, 0.23], [side * 0.025, 0.045, 0.24], 0.022, 0.001, 5));
    return parts;
  },

  scorpion({ body, second, eye, dim }) {
    const parts: Parts = [
      ...legs(dim, 4, 0.14, 0.24, 0.34, 0.028),
      ball(body, 0.11, [0, 0.16, 0.04], [1.15, 0.65, 1.25]),
      ball(body, 0.095, [0, 0.16, -0.11], [1.1, 0.7, 1]),
      ...tube(body, [[0, 0.16, -0.17], [0, 0.2, -0.36], [0, 0.42, -0.45], [0, 0.63, -0.33], [0, 0.66, -0.13]], 0.068, 0.038, 7),
      ball(second, 0.062, [0, 0.66, -0.11]),
      glow(rod(eye, [0, 0.66, -0.07], [0, 0.52, 0.02], 0.034, 0.001, 5)),
      ...eyes(eye, 0.04, 0.2, 0.15, 0.022),
    ];
    for (const side of [1, -1]) {
      parts.push(
        ...tube(body, [[side * 0.08, 0.16, 0.11], [side * 0.27, 0.21, 0.17], [side * 0.21, 0.19, 0.31]], 0.04, 0.042),
        ball(second, 0.07, [side * 0.2, 0.19, 0.35], [1, 0.65, 1.15]),
        rod(second, [side * 0.165, 0.19, 0.38], [side * 0.15, 0.19, 0.5], 0.035, 0.001, 5),
        rod(second, [side * 0.245, 0.19, 0.38], [side * 0.235, 0.19, 0.48], 0.028, 0.001, 5),
      );
    }
    return parts;
  },

  crab({ body, second, eye, pale }) {
    const parts: Parts = [...legs(body, 3, 0.19, 0.31, 0.39, 0.04), ball(body, 0.19, [0, 0.23, -0.02], [1.35, 0.6, 1]), ball(pale, 0.16, [0, 0.19, 0], [1.35, 0.45, 1])];
    for (const [x, z] of [[-0.14, -0.07], [0, -0.1], [0.14, -0.07]]) parts.push(gem(second, 0.035, [x, 0.34, z]));
    for (const side of [1, -1]) {
      parts.push(
        rod(body, [side * 0.055, 0.29, 0.14], [side * 0.075, 0.42, 0.2], 0.022),
        ball(body, 0.03, [side * 0.076, 0.43, 0.205]),
        glow(gem(eye, 0.022, [side * 0.076, 0.435, 0.23])),
        ...tube(body, [[side * 0.19, 0.22, 0.08], [side * 0.34, 0.3, 0.14], [side * 0.27, 0.33, 0.27]], 0.048, 0.05, 7),
        ball(body, 0.09, [side * 0.26, 0.34, 0.32], [1, 0.8, 1.15]),
        rod(second, [side * 0.29, 0.37, 0.37], [side * 0.21, 0.39, 0.48], 0.045, 0.001, 5),
        rod(second, [side * 0.23, 0.29, 0.37], [side * 0.18, 0.31, 0.47], 0.03, 0.001, 5),
      );
    }
    return parts;
  },

  /* beetles, ankhegs and the rust monster: a split shell and feelers */
  insect({ body, second, eye, dim, pale }) {
    const parts: Parts = [
      ...legs(dim, 3, 0.19, 0.32, 0.39, 0.038),
      ball(body, 0.18, [0, 0.27, -0.11], [1.05, 0.85, 1.3]),
      box(dim, [0.012, 0.03, 0.34], [0, 0.424, -0.11]),
      ball(dim, 0.11, [0, 0.27, 0.14], [1.1, 0.9, 0.9]),
      ball(body, 0.085, [0, 0.29, 0.26]),
      ...eyes(eye, 0.06, 0.32, 0.31, 0.028),
    ];
    for (const side of [1, -1]) {
      parts.push(
        gem(second, 0.06, [side * 0.1, 0.38, -0.18], [1, 0.5, 1.4]),
        glow(gem(second, 0.028, [side * 0.075, 0.41, -0.03])),
        ...tube(pale, [[side * 0.04, 0.35, 0.29], [side * 0.15, 0.52, 0.35], [side * 0.27, 0.52, 0.42]], 0.014, 0.01, 4),
        ...tube(BONE, [[side * 0.05, 0.25, 0.32], [side * 0.13, 0.22, 0.42], [side * 0.04, 0.19, 0.49]], 0.028, 0.004, 5),
      );
    }
    return parts;
  },

  centipede({ body, second, eye, dim, pale }) {
    const spine: V[] = [[0.25, 0.07, -0.29], [-0.06, 0.08, -0.35], [-0.29, 0.09, -0.2], [-0.26, 0.09, 0.03], [-0.05, 0.1, 0.1], [0.14, 0.12, 0.08], [0.18, 0.22, 0.19], [0.06, 0.4, 0.2], [0, 0.5, 0.29]];
    const parts: Parts = [];
    spine.forEach(([x, y, z], i) => {
      const next = spine[Math.min(i + 1, spine.length - 1)];
      const last = spine[Math.max(i - 1, 0)];
      /* legs go out square to the way the body runs here */
      const along = new Vector3(next[0] - last[0], 0, next[2] - last[2]).normalize();
      const r = 0.055 + i * 0.0045;
      parts.push(ball(i % 2 ? body : second, r, [x, y, z]), rod(body, [x, y, z], i + 1 < spine.length ? next : [x, y + 0.02, z], r * 0.75, r * 0.75, 6));
      for (const side of [1, -1]) {
        const dx = along.z * side;
        const dz = -along.x * side;
        parts.push(...tube(dim, [[x, y, z], [x + dx * 0.11, y + 0.045, z + dz * 0.11], [x + dx * 0.16, Math.max(0.005, y - 0.2), z + dz * 0.16]], 0.022, 0.008, 4));
      }
    });
    parts.push(ball(body, 0.1, [0, 0.52, 0.32], [1.1, 0.85, 1]), ...eyes(eye, 0.065, 0.56, 0.39, 0.028));
    for (const side of [1, -1]) {
      parts.push(
        ...tube(pale, [[side * 0.05, 0.58, 0.34], [side * 0.17, 0.72, 0.35], [side * 0.3, 0.71, 0.4]], 0.016, 0.008, 4),
        ...tube(BONE, [[side * 0.06, 0.49, 0.38], [side * 0.12, 0.44, 0.47], [side * 0.03, 0.39, 0.51]], 0.028, 0.003, 5),
      );
    }
    return parts;
  },

  wasp({ body, second, eye, pale }) {
    const parts: Parts = [
      ...legs(second, 3, 0.4, 0.33, 0.34, 0.022),
      ball(second, 0.1, [0, 0.46, 0.06]),
      ball(body, 0.095, [0, 0.54, 0.21], [1.05, 1, 0.9]),
      rod(second, [0, 0.45, -0.02], [0, 0.42, -0.1], 0.03),
      ball(body, 0.115, [0, 0.39, -0.19], [1, 1, 1.25]),
      ring(second, 0.103, 0.026, [0, 0.39, -0.17], [-0.2, 0, 0]),
      ring(second, 0.082, 0.024, [0, 0.37, -0.27], [-0.3, 0, 0]),
      rod(BONE, [0, 0.35, -0.3], [0, 0.22, -0.42], 0.028, 0.001, 5),
    ];
    for (const side of [1, -1]) {
      parts.push(
        ball(eye, 0.05, [side * 0.07, 0.565, 0.25], [0.9, 1.3, 0.9]),
        ...tube(second, [[side * 0.035, 0.62, 0.25], [side * 0.11, 0.75, 0.3], [side * 0.2, 0.74, 0.39]], 0.012, 0.008, 4),
        plate(pale, [[0, 0], [side * 0.14, 0.2], [side * 0.38, 0.28], [side * 0.43, 0.19], [side * 0.24, 0.05]], 0.012, [side * 0.04, 0.54, 0.02], [-0.5, side * 0.3, 0]),
        plate(pale, [[0, 0], [side * 0.26, 0.04], [side * 0.32, -0.05], [side * 0.16, -0.08]], 0.012, [side * 0.05, 0.51, -0.01], [-0.5, side * 0.3, 0]),
      );
    }
    return parts;
  },

  /* ------------------------------------------------ swarms */
  batswarm: (c) =>
    flock(c, () => [
      ball(c.body, 0.048, [0, 0.01, 0.04], [1, 1, 1.2]),
      ...eyes(c.eye, 0.022, 0.025, 0.09, 0.013),
      ...[1, -1].flatMap((side) => [
        sheet(c.second, [
          [[side * 0.02, 0.04, 0.02], [side * 0.11, 0.11, 0], [side * 0.22, 0.07, -0.02]],
          [[side * 0.02, -0.02, 0.01], [side * 0.09, 0.02, 0], [side * 0.14, -0.02, -0.02]],
        ]),
        rod(c.body, [side * 0.02, 0.05, 0.05], [side * 0.05, 0.12, 0.04], 0.018, 0.002, 4),
      ]),
    ]),

  birdswarm: (c) =>
    flock(c, () => [
      ball(c.body, 0.052, [0, 0.02, 0.03], [1, 0.9, 1.45]),
      ball(c.body, 0.036, [0, 0.06, 0.11]),
      rod(GOLD, [0, 0.055, 0.13], [0, 0.04, 0.2], 0.018, 0.002, 4),
      ...eyes(c.eye, 0.019, 0.07, 0.135, 0.01),
      plate(c.second, [[-0.02, 0], [0.02, 0], [0.05, -0.11], [-0.05, -0.11]], 0.012, [0, 0.02, -0.03], [1.3, 0, 0]),
      ...[1, -1].map((side) =>
        sheet(c.second, [
          [[side * 0.02, 0.05, 0.06], [side * 0.11, 0.13, 0.01], [side * 0.21, 0.14, -0.05]],
          [[side * 0.02, 0.03, -0.03], [side * 0.1, 0.06, -0.07], [side * 0.17, 0.08, -0.1]],
        ]),
      ),
    ]),

  bugswarm: (c) =>
    heap(c.dim.clone().multiplyScalar(0.55), (i) => {
      const bug: Parts = [gem([c.pale, c.body, c.body][i % 3], 0.065, [0, 0.065, -0.035], [1, 0.75, 1.3]), gem(c.dim, 0.042, [0, 0.07, 0.065]), ...eyes(c.eye, 0.022, 0.09, 0.09, 0.015)];
      for (const side of [1, -1]) {
        for (const z of [0.05, -0.01, -0.07]) bug.push(rod(c.dim, [side * 0.03, 0.07, z], [side * 0.14, 0.005, z * 2.2], 0.014, 0.006, 3));
        bug.push(rod(BONE, [side * 0.02, 0.06, 0.09], [side * 0.008, 0.05, 0.145], 0.012, 0.002, 3));
      }
      return bug;
    }),

  snakeswarm: (c) =>
    heap(c.dim.clone().multiplyScalar(0.55), (i) => {
      const hide = [c.body, c.pale, c.second][i % 3];
      return [
        ...tube(hide, [[0.08, 0.03, -0.12], [-0.06, 0.045, -0.05], [0.02, 0.06, 0.02], [0, 0.17, 0.05]], 0.016, 0.036, 5),
        gem(hide, 0.052, [0, 0.19, 0.08], [1.1, 0.7, 1.4]),
        ...eyes(c.eye, 0.032, 0.21, 0.115, 0.014),
        rod(hex(0xd8405a), [0, 0.18, 0.14], [0, 0.165, 0.18], 0.007, 0.002, 3),
      ];
    }),

  fishswarm: (c) =>
    heap(hex(0x2c5a78), (i) => {
      const flat: V = [0, -Math.PI / 2, 0];
      const fish: Parts = [
        gem(i % 2 ? c.body : c.pale, 0.07, [0, 0.1, 0.01], [0.6, 1, 1.6]),
        plate(c.second, [[0, 0], [-0.085, 0.065], [-0.065, 0], [-0.085, -0.065]], 0.012, [0, 0.1, -0.08], flat),
        plate(c.second, [[0.04, 0], [-0.04, 0], [-0.035, 0.065]], 0.012, [0, 0.16, 0], flat),
        box(DARK, [0.05, 0.014, 0.02], [0, 0.075, 0.105]),
        ...eyes(c.eye, 0.038, 0.12, 0.06, 0.016),
      ];
      for (const part of fish) part.rotateX(-0.3);
      return fish;
    }),

  /* ------------------------------------------------ things */
  mimic({ body, second, eye, dim }) {
    const parts: Parts = [
      box(body, [0.56, 0.24, 0.36], [0, 0.16, 0]),
      box(DARK, [0.5, 0.012, 0.3], [0, 0.285, 0]),
      /* the lid, thrown back on its hinge */
      box(body, [0.56, 0.11, 0.36], [0, 0.47, -0.125], [-1, 0, 0]),
      box(second, [0.5, 0.012, 0.3], [0, 0.44, -0.075], [-1, 0, 0]),
      ...tube(hex(0xc8486a), [[0, 0.28, -0.03], [0.03, 0.33, 0.17], [0.09, 0.2, 0.29], [0.13, 0.04, 0.37], [0.03, 0.03, 0.45]], 0.075, 0.035, 7),
    ];
    for (const x of [-0.21, 0.21]) parts.push(box(IRON, [0.05, 0.25, 0.372], [x, 0.16, 0]), box(IRON, [0.05, 0.122, 0.372], [x, 0.47, -0.125], [-1, 0, 0]));
    for (let i = 0; i < 7; i++) {
      const x = -0.23 + i * 0.077;
      parts.push(rod(BONE, [x, 0.27, 0.16], [x, 0.37 + (i % 2) * 0.03, 0.17], 0.027, 0.001, 4), rod(BONE, [x, 0.57, 0.015], [x, 0.47 - (i % 2) * 0.03, 0.08], 0.027, 0.001, 4));
    }
    for (const side of [1, -1]) {
      parts.push(glow(gem(eye, 0.042, [side * 0.13, 0.61, -0.1])), box(DARK, [0.012, 0.05, 0.012], [side * 0.13, 0.615, -0.058]));
      for (const z of [-0.13, 0.13]) parts.push(ball(dim, 0.062, [side * 0.26, 0.04, z], [1.2, 0.65, 1.2]));
    }
    return parts;
  },

  /* there is one material and it is not clear, so the jelly is drawn as
     what is stuck in it and a pale edge to show it is a block */
  cube({ body, second, eye, dim, pale }) {
    const parts: Parts = [box(body, [0.6, 0.6, 0.6], [0, 0.31, 0]), box(dim, [0.48, 0.48, 0.012], [0, 0.31, 0.3]), box(second, [0.46, 0.012, 0.46], [0, 0.611, 0])];
    for (const a of [-0.3, 0.3]) {
      for (const b of [-0.3, 0.3]) {
        parts.push(rod(pale, [a, 0.01, b], [a, 0.61, b], 0.022), rod(pale, [-0.3, 0.31 + a, b], [0.3, 0.31 + a, b], 0.022), rod(pale, [a, 0.31 + b, -0.3], [a, 0.31 + b, 0.3], 0.022));
      }
    }
    parts.push(
      ball(BONE, 0.09, [-0.08, 0.37, 0.3], [1, 0.95, 0.6]),
      box(BONE, [0.08, 0.045, 0.03], [-0.075, 0.29, 0.33], [0, 0, -0.2]),
      gem(DARK, 0.026, [-0.11, 0.375, 0.36]),
      gem(DARK, 0.026, [-0.045, 0.365, 0.36]),
      rod(BONE, [0.05, 0.14, 0.32], [0.2, 0.24, 0.32], 0.022),
      gem(GOLD, 0.035, [0.14, 0.46, 0.31], [1, 1, 0.4]),
      gem(GOLD, 0.03, [-0.15, 0.13, 0.31], [1, 1, 0.4]),
      gem(GOLD, 0.035, [0.1, 0.62, 0.11], [1, 0.4, 1]),
      ...held(sword(0.32, 0.038, STEEL, BRASS), [0.12, 0.69, -0.12], [-0.6, -0.25, 0.4]),
      rod(BONE, [-0.17, 0.62, -0.02], [-0.04, 0.63, 0.14], 0.022),
      glow(gem(eye, 0.03, [0.13, 0.36, 0.31])),
    );
    return parts;
  },

  /* an empty suit: the light shows where nobody is */
  armor({ body, second, eye, dim, pale }) {
    const { parts, head } = humanoid({ torso: body, legs: body, boots: dim, arms: dim, forearms: body, hands: dim, neck: DARK, belt: second, chest: 0.17, rHand: [-0.3, 0.56, 0.15], lHand: [0.24, 0.43, 0.18], spread: 0.12, face: false });
    const [, y, z] = head;
    parts.push(
      ball(body, 0.14, [0, y + 0.03, z], [1, 1.05, 1]),
      box(DARK, [0.18, 0.04, 0.03], [0, y + 0.035, z + 0.128]),
      ...eyes(eye, 0.045, y + 0.035, z + 0.14, 0.022),
      box(body, [0.03, 0.09, 0.03], [0, y - 0.03, z + 0.135]),
      glow(ring(eye, 0.065, 0.016, [0, 0.66, 0])),
      glow(gem(eye, 0.045, [0, 0.49, 0.12], [1, 1.3, 0.4])),
      lathe(body, [[0.2, 0.22], [0.125, 0.36]], 0.82, 8),
      ...held(sword(0.5, 0.05), [-0.3, 0.56, 0.15], [-0.18, 1, 0.1]),
      ...roundShield(second, pale, 0.15, [0.26, 0.43, 0.23], 0.3),
    );
    for (const side of [1, -1]) parts.push(ball(pale, 0.105, [side * 0.21, 0.6, 0], [1, 0.75, 1]), rod(pale, [side * 0.23, 0.63, 0], [side * 0.32, 0.72, 0], 0.035, 0.002, 4));
    return parts;
  },

  /* point down, a hand's breadth into the air, and watching */
  blade({ body, second, eye }) {
    return [
      ...held(sword(0.82, 0.085, body, second), [0, 0.87, 0], [0.09, -1, 0]),
      glow(gem(eye, 0.05, [-0.006, 0.805, 0.03], [1, 1, 0.5])),
      glow(ring(eye, 0.19, 0.012, [0.022, 0.62, 0], [1.25, 0.25, 0])),
      glow(gem(eye, 0.025, [-0.19, 0.6, 0.06])),
      glow(gem(eye, 0.025, [0.23, 0.66, -0.04])),
    ];
  },

  /* a carpet lying in wait, its far end reared up and curling over. Flat
     in front so the pattern is seen from above and it cannot pass for a box */
  rug({ body, second, eye }) {
    /* height, depth and a sideways ripple, from the near fringe to the curl */
    const path: V[] = [[0.02, 0.43, 0], [0.018, 0.22, 0.03], [0.03, 0.03, -0.025], [0.11, -0.13, -0.02], [0.33, -0.23, 0.025], [0.58, -0.23, 0.02], [0.75, -0.18, -0.01], [0.81, -0.09, 0]];
    const layer = (half: number, lift: number): V[][] =>
      path.map(([y, z, ripple], i) => {
        const [py, pz] = path[Math.max(i - 1, 0)];
        const [ny, nz] = path[Math.min(i + 1, path.length - 1)];
        const length = Math.hypot(ny - py, nz - pz);
        const narrow = i > 5 ? 1 - (i - 5) * 0.14 : 1;
        return [-half, 0, half].map((x): V => [x * narrow + ripple, y + ((pz - nz) / length) * lift, z + ((ny - py) / length) * lift]);
      });
    const parts: Parts = [sheet(second, layer(0.25, 0)), sheet(body, layer(0.185, 0.012))];
    for (const [x, y, z, lie] of [[0.015, 0.045, 0.22, 1], [0.022, 0.34, -0.2, 0]]) {
      const flat: V = lie ? [1, 0.25, 1.25] : [1, 1.25, 0.25];
      parts.push(gem(CREAM, 0.11, [x, y, z], flat), gem(second, 0.062, [x, y + lie * 0.022, z + (1 - lie) * 0.022], flat));
    }
    for (let i = 0; i < 7; i++) {
      const x = -0.21 + i * 0.07;
      parts.push(rod(CREAM, [x, 0.018, 0.425], [x, 0.012, 0.5], 0.015, 0.006, 4));
    }
    for (const x of [-0.08, 0.08]) parts.push(gem(DARK, 0.055, [x + 0.022, 0.56, -0.2], [1, 1, 0.5]), glow(gem(eye, 0.04, [x + 0.022, 0.56, -0.167])));
    return parts;
  },

  /* ------------------------------------------------ plants */
  shrub({ body, second, eye, dim, pale }) {
    const leaves = second.clone().lerp(hex(0xd8ff6a), 0.14);
    const sunlit = pale.clone().lerp(leaves, 0.7);
    const parts: Parts = [box(dim, [0.2, 0.09, 0.04], [0, 0.34, 0.16]), ...eyes(eye, 0.052, 0.35, 0.19, 0.032)];
    for (const [x, y, z, r] of [[0, 0.33, -0.02, 0.2], [0.18, 0.27, -0.06, 0.14], [-0.18, 0.28, -0.08, 0.14], [0, 0.47, -0.08, 0.15], [0.12, 0.45, 0.02, 0.11], [-0.13, 0.46, 0, 0.11], [0, 0.29, -0.2, 0.15]]) {
      parts.push(gem(leaves, r, [x, y, z]), gem(sunlit, r * 0.45, [x * 1.3, y + r * 0.8, z]));
    }
    for (const side of [1, -1]) {
      parts.push(
        ...tube(body, [[side * 0.06, 0.2, 0], [side * 0.14, 0.07, 0.06], [side * 0.2, 0.02, 0.16]], 0.055, 0.022),
        ...tube(body, [[side * 0.04, 0.2, -0.04], [side * 0.15, 0.08, -0.16], [side * 0.22, 0.02, -0.24]], 0.048, 0.02),
        ...tube(body, [[side * 0.15, 0.33, 0.02], [side * 0.3, 0.4, 0.08], [side * 0.39, 0.31, 0.17]], 0.035, 0.016, 5),
        rod(body, [side * 0.3, 0.4, 0.08], [side * 0.38, 0.51, 0.1], 0.02, 0.003, 4),
        rod(body, [side * 0.39, 0.31, 0.17], [side * 0.36, 0.22, 0.23], 0.016, 0.002, 4),
      );
    }
    return parts;
  },

  shambler({ body, second, eye, dim }) {
    const leaves = second.clone().lerp(hex(0xd8ff6a), 0.1);
    const parts: Parts = [
      lathe(body, [[0.34, 0.01], [0.25, 0.12], [0.2, 0.34], [0.23, 0.56], [0.17, 0.74], [0, 0.83]], 0.85, 9),
      box(DARK, [0.2, 0.09, 0.05], [0, 0.63, 0.18]),
      ...eyes(eye, 0.05, 0.64, 0.215, 0.028),
      gem(leaves, 0.15, [0, 0.77, 0.02], [1.2, 0.7, 1.1]),
    ];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const y = 0.13 + (i % 8) * 0.095;
      const out = y < 0.3 ? 0.24 : 0.19;
      /* the face is left clear */
      if (Math.cos(a) > 0.7 && y > 0.5) continue;
      parts.push(rod(i % 3 ? leaves : dim, [Math.sin(a) * out * 0.7, y + 0.07, Math.cos(a) * out * 0.6], [Math.sin(a) * (out + 0.13), y - 0.08, Math.cos(a) * (out + 0.08)], 0.085, 0.004, 5));
    }
    for (const side of [1, -1]) {
      parts.push(...tube(body, [[side * 0.17, 0.62, 0], [side * 0.38, 0.55, 0.04], [side * 0.39, 0.3, 0.18]], 0.11, 0.075, 7), gem(dim, 0.1, [side * 0.39, 0.27, 0.19]), gem(leaves, 0.085, [side * 0.34, 0.6, 0.02], [1.2, 0.8, 1]));
      for (const dx of [-0.05, 0.05]) parts.push(rod(body, [side * 0.39, 0.25, 0.2], [side * 0.39 + dx, 0.09, 0.26], 0.035, 0.004, 4));
    }
    return parts;
  },

  fungus({ body, second, eye, pale }) {
    const toadstool = (x: number, z: number, h: number, cap: number): Parts => {
      const stalk = lathe(pale, [[cap * 0.5, 0], [cap * 0.3, h * 0.25], [cap * 0.28, h * 0.9]], 1, 8);
      const top = lathe(body, [[cap * 0.24, h * 0.84], [cap, h * 0.78], [cap * 0.88, h * 0.98], [cap * 0.5, h * 1.14], [0, h * 1.2]], 1, 11);
      return [stalk, top].map((part) => part.translate(x, 0, z));
    };
    const parts: Parts = [...toadstool(0, -0.04, 0.66, 0.29), ...toadstool(0.3, 0.14, 0.3, 0.14), ...toadstool(-0.29, 0.1, 0.4, 0.15), ...eyes(eye, 0.045, 0.36, 0.055, 0.03)];
    /* spots lying on the big cap, lower the further out they are */
    for (const [x, y, z, r] of [[0, 0.775, 0.04, 0.055], [0.14, 0.742, -0.1, 0.045], [-0.14, 0.742, -0.09, 0.04], [0.04, 0.715, -0.22, 0.035]]) parts.push(gem(second, r, [x, y, z], [1, 0.5, 1]));
    for (const side of [1, -1]) parts.push(...tube(second, [[side * 0.08, 0.3, 0], [side * 0.26, 0.45, 0.1], [side * 0.39, 0.3, 0.2], [side * 0.44, 0.38, 0.27]], 0.038, 0.01, 5));
    return parts;
  },

  /* a stalagmite with an eye, a mouth and too long a reach */
  roper({ body, second, eye, dim }) {
    const parts: Parts = [
      lathe(body, [[0.3, 0.01], [0.19, 0.16], [0.16, 0.42], [0.12, 0.66], [0.05, 0.86], [0, 0.93]], 1, 7),
      ball(CREAM, 0.085, [0, 0.62, 0.12], [1, 1, 0.6]),
      glow(gem(eye, 0.05, [0, 0.62, 0.17], [1, 1, 0.5])),
      box(DARK, [0.022, 0.07, 0.012], [0, 0.62, 0.2]),
      box(dim, [0.2, 0.04, 0.06], [0, 0.71, 0.14], [0.3, 0, 0]),
      box(DARK, [0.21, 0.09, 0.04], [0, 0.4, 0.155]),
    ];
    for (let i = 0; i < 5; i++) {
      const x = -0.08 + i * 0.04;
      parts.push(rod(BONE, [x, 0.445, 0.18], [x, 0.395, 0.19], 0.018, 0.001, 4), rod(BONE, [x + 0.01, 0.355, 0.18], [x, 0.4, 0.19], 0.015, 0.001, 4));
    }
    for (const side of [1, -1]) {
      parts.push(
        ...tube(second, [[side * 0.11, 0.56, 0], [side * 0.34, 0.68, 0.03], [side * 0.44, 0.45, 0.14], [side * 0.36, 0.33, 0.33]], 0.04, 0.014, 5),
        ...tube(second, [[side * 0.13, 0.35, -0.03], [side * 0.31, 0.2, -0.13], [side * 0.45, 0.03, -0.03], [side * 0.4, 0.025, 0.2]], 0.045, 0.012, 5),
        gem(dim, 0.09, [side * 0.18, 0.1, -0.08]),
      );
    }
    return parts;
  },

  /* ------------------------------------------------ elements */
  /* a whirlwind: narrow at the floor, wide at the shoulders */
  air({ body, second, eye, pale }) {
    const parts: Parts = [lathe(body, [[0.025, 0.02], [0.065, 0.18], [0.09, 0.36], [0.17, 0.55], [0.23, 0.7], [0.1, 0.78], [0, 0.79]], 1, 9)];
    for (const [y, r, x, lean] of [[0.09, 0.11, 0.03, 0.15], [0.22, 0.16, -0.05, -0.2], [0.37, 0.19, 0.05, 0.18], [0.52, 0.27, -0.03, -0.16], [0.67, 0.33, 0.03, 0.12]]) {
      parts.push(ring(y > 0.3 ? pale : second, r, 0.022, [x, y, 0], [Math.PI / 2 + lean, lean * 0.6, y * 9], Math.PI * 1.65));
    }
    parts.push(ball(pale, 0.12, [0, 0.86, 0.04]), ...eyes(eye, 0.047, 0.875, 0.15, 0.03), rod(pale, [0, 0.93, 0], [0.09, 1.05, -0.17], 0.075, 0.003, 6));
    for (const side of [1, -1]) {
      parts.push(...tube(pale, [[side * 0.17, 0.66, 0], [side * 0.36, 0.56, 0.08], [side * 0.34, 0.7, 0.25]], 0.075, 0.02, 7), ring(second, 0.08, 0.014, [side * 0.34, 0.7, 0.25], [0.5, side * 0.6, 0], Math.PI * 1.5));
    }
    return parts;
  },

  /* a wave that has stood up */
  water({ body, second, eye, pale }) {
    const parts: Parts = [
      lathe(body, [[0.38, 0.01], [0.33, 0.08], [0.2, 0.1], [0.12, 0.18], [0, 0.2]], 1, 13),
      ...tube(body, [[0, 0.1, -0.12], [0, 0.38, -0.19], [0, 0.63, -0.09], [0, 0.73, 0.09], [0, 0.66, 0.24]], 0.19, 0.095, 10),
      ball(body, 0.11, [0, 0.64, 0.26]),
      ...eyes(eye, 0.055, 0.66, 0.35, 0.03),
      /* foam along the crest */
      ...tube(pale, [[0, 0.56, -0.29], [0, 0.82, -0.12], [0, 0.85, 0.08], [0, 0.76, 0.22]], 0.03, 0.05, 6),
    ];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      parts.push(rod(pale, [Math.sin(a) * 0.31, 0.06, Math.cos(a) * 0.31], [Math.sin(a + 0.3) * 0.41, 0.17 + (i % 3) * 0.04, Math.cos(a + 0.3) * 0.41], 0.055, 0.003, 4));
    }
    for (const side of [1, -1]) {
      const hand: V = [side * 0.35, 0.46, 0.27];
      parts.push(...tube(second, [[side * 0.11, 0.51, -0.08], [side * 0.34, 0.6, 0.06], hand], 0.085, 0.06, 7), ball(body, 0.08, hand), gem(pale, 0.035, [hand[0], 0.37, 0.3]), rod(body, hand, [hand[0], 0.37, 0.3], 0.012, 0.012, 4));
    }
    return parts;
  },

  /* boulders that have decided to walk */
  earth({ body, second, eye, dim, pale }) {
    const parts: Parts = [
      gem(body, 0.23, [0, 0.55, 0], [1.25, 1, 0.85]),
      gem(dim, 0.14, [0, 0.33, -0.01], [1.2, 0.9, 1]),
      gem(body, 0.125, [0, 0.79, 0.09]),
      box(DARK, [0.14, 0.05, 0.03], [0, 0.79, 0.185]),
      ...eyes(eye, 0.042, 0.792, 0.2, 0.024),
      glow(gem(eye, 0.05, [0, 0.56, 0.19], [0.7, 1.5, 0.5])),
    ];
    for (const side of [1, -1]) {
      parts.push(
        gem(second, 0.12, [side * 0.14, 0.21, side * 0.04]),
        gem(body, 0.13, [side * 0.16, 0.085, side * 0.07 + 0.02], [1, 0.75, 1.15]),
        gem(second, 0.14, [side * 0.29, 0.68, -0.02]),
        gem(dim, 0.115, [side * 0.37, 0.49, 0.06]),
        gem(body, 0.13, [side * 0.38, 0.31, 0.15]),
        rod(pale, [side * 0.28, 0.73, -0.06], [side * 0.36, 0.94, -0.13], 0.055, 0.002, 5),
        rod(pale, [side * 0.19, 0.72, -0.1], [side * 0.2, 0.88, -0.19], 0.045, 0.002, 5),
      );
    }
    return parts;
  },
};

/** Every shape a monster can stand as: the fifteen families and the rest. */
export const SHAPES: Record<string, (c: Coat) => Parts> = { ...BEASTS, ...MONSTERS };

/* --------------------------------------------------- which id takes which */

/**
 * Words in a monster's id, per shape. A shape that is a family's name is that
 * family's figure, for a monster filed under another type: the 2024 book
 * calls a goblin a fey, and nobody wants it to have wings.
 */
export const SHAPE_WORDS: Record<string, string> = {
  /* people */
  humanoid: 'goblin hobgoblin bugbear gnoll sahuagin kobold grimlock',
  soldier: 'guard guard-captain knight veteran warrior-veteran warrior-infantry half-dragon',
  brigand: 'bandit bandit-captain assassin spy scout thug tough pirate pirate-captain vampire-familiar',
  caster: 'acolyte priest priest-acolyte mage archmage druid cultist cult-fanatic cultist-fanatic',
  brute: 'berserker gladiator tribal-warrior',
  commoner: 'commoner human doppelganger',
  noble: 'noble',
  dwarf: 'duergar azer gnome svirfneblin dwarf',
  drow: 'drow',
  minotaur: 'minotaur',
  werebear: 'werebear-hybrid',
  werewolf: 'werewolf-hybrid',
  wereboar: 'wereboar-hybrid',
  weretiger: 'weretiger-hybrid rakshasa',
  wererat: 'wererat-hybrid',
  satyr: 'satyr',
  hag: 'hag',
  medusa: 'medusa',
  ettin: 'ettin',
  harpy: 'harpy',
  merfolk: 'merfolk merrow',
  centaur: 'centaur',
  lamia: 'lamia',
  drider: 'drider ettercap',
  naga: 'naga',
  serpentfolk: 'salamander marilith',
  /* the dead */
  undead: 'minotaur-skeleton',
  zombie: 'zombie ghoul ghast flesh-golem',
  mummy: 'mummy',
  lich: 'lich',
  vampire: 'vampire',
  spectre: 'ghost specter spectre wraith shadow vampire-mist',
  wisp: 'will-o-wisp',
  /* animals */
  beast: 'wolf werewolf-wolf winter-wolf worg hyena jackal mastiff dog hound',
  bear: 'bear werebear-bear',
  cat: 'cat tiger panther leopard weretiger-tiger',
  lion: 'lion',
  sabre: 'saber-toothed-tiger',
  horse: 'horse warhorse warhorse-skeleton pony mule',
  unicorn: 'unicorn',
  pegasus: 'pegasus',
  nightmare: 'nightmare',
  hippogriff: 'hippogriff',
  griffon: 'griffon',
  sphinx: 'sphinx androsphinx gynosphinx',
  manticore: 'manticore',
  chimera: 'chimera',
  deer: 'deer',
  elk: 'elk',
  goat: 'goat',
  camel: 'camel',
  boar: 'boar wereboar-boar',
  hulk: 'rhinoceros hippopotamus triceratops gorgon bulette',
  elephant: 'elephant mammoth',
  rodent: 'rat weasel badger wererat-rat',
  ape: 'ape baboon',
  lizard: 'lizard basilisk ankylosaurus',
  crocodile: 'crocodile',
  theropod: 'allosaurus tyrannosaurus',
  frog: 'frog toad',
  turtle: 'turtle archelon',
  plesiosaur: 'plesiosaurus',
  snake: 'snake constrictor-snake grick',
  cobra: 'poisonous-snake venomous-snake',
  couatl: 'couatl flying-snake',
  worm: 'worm',
  hydra: 'hydra',
  seahorse: 'seahorse sea-horse',
  fish: 'shark whale piranha quipper',
  aboleth: 'aboleth',
  octopus: 'octopus kraken darkmantle',
  bat: 'bat vampire-bat cloaker',
  pterosaur: 'pteranodon',
  stirge: 'stirge',
  eagle: 'eagle hawk raven roc',
  owl: 'owl',
  vulture: 'vulture',
  axebeak: 'axe-beak',
  cockatrice: 'cockatrice',
  spider: 'spider',
  scorpion: 'scorpion',
  crab: 'crab chuul',
  insect: 'beetle ankheg rust-monster',
  centipede: 'centipede behir remorhaz',
  wasp: 'wasp',
  batswarm: 'swarm-of-bats',
  birdswarm: 'swarm-of-ravens',
  bugswarm: 'swarm-of-insects swarm-of-spiders swarm-of-beetles swarm-of-centipedes swarm-of-wasps swarm-of-crawling-claws',
  snakeswarm: 'swarm-of-poisonous-snakes swarm-of-venomous-snakes',
  fishswarm: 'swarm-of-quippers swarm-of-piranhas',
  /* things, plants and elements */
  mimic: 'mimic',
  cube: 'gelatinous-cube',
  armor: 'animated-armor',
  blade: 'flying-sword',
  rug: 'rug',
  shrub: 'shrub',
  shambler: 'shambling-mound',
  fungus: 'fungus shrieker',
  roper: 'roper',
  air: 'air-elemental djinni invisible-stalker',
  water: 'water-elemental',
  earth: 'earth-elemental xorn',
  /* winged little devils, living statues and blobs */
  fiend: 'gargoyle homunculus mephit',
  /* said outright, or the rat in it would win */
  swarm: 'swarm-of-rats',
  ooze: 'lemure gibbering-mouther',
};

/* Longest first, so `vampire-bat` is a bat and `ogre-zombie` is a zombie, as
   the colours are matched in `engine/beasts`. Whole words only, which is the
   difference from there: there is a rat in every "pirate". */
const WORDS = Object.entries(SHAPE_WORDS)
  .flatMap(([shape, words]) => words.split(' ').map((word) => ({ shape, word, match: new RegExp(`(^|[-:])${word}s?($|-)`) })))
  .sort((a, b) => b.word.length - a.word.length);

/** The shape an id names, if any; otherwise the family's figure stands in. */
export function shapeFor(monsterId: string | undefined): string | undefined {
  return monsterId ? WORDS.find(({ match }) => match.test(monsterId))?.shape : undefined;
}
