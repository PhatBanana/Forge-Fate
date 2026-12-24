import { useEffect, useState } from 'react';
import { cross, dot, facesOf, resting, spin, times, turn, unit } from '../diceShapes';
import type { Solid, Vec } from '../diceShapes';
import type { TableRoll } from '../tableTalk';

const TUMBLE_MS = 1200;
/** More than this and the rest are a number, not a picture. */
const SHOWN = 8;
const LIGHT = unit([-0.4, 0.55, 0.75]);
const RADIUS = 30;

interface Pictured {
  solid: Solid;
  /** Which face ends up in front. */
  face: number;
  labels: string[];
}

const marks = (n: number, from: (i: number) => number | string) =>
  Array.from({ length: n }, (_, i) => String(from(i)));

/** A d100 is thrown the way it is at a table: a tens die and a units die. */
function pictured(sides: number, value: number): Pictured[] {
  if (sides === 100) {
    const past = value % 100;
    return [
      { solid: 10, face: Math.floor(past / 10), labels: marks(10, (i) => `${i}0`) },
      { solid: 10, face: past % 10, labels: marks(10, (i) => i) },
    ];
  }
  return [{ solid: sides as Solid, face: value - 1, labels: marks(sides, (i) => i + 1) }];
}

/** A number out of the roll's id, so every screen throws it the same way. */
function seed(text: string): number {
  let n = 2166136261;
  for (const ch of text) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

function Die({ die, t, thrown }: { die: Pictured; t: number; thrown: string }) {
  const faces = facesOf(die.solid);
  const n = seed(thrown);
  const axis: Vec = [(n % 17) - 8 || 3, ((n >> 5) % 13) - 6 || 2, ((n >> 9) % 7) - 3];
  const left = (1 - t) ** 3;
  const m = times(spin(axis, left * (9 + (n % 5))), resting(faces[die.face]));
  const hop = Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * 14;
  const at = (v: Vec) => {
    const p = turn(m, v);
    return [p[0] * RADIUS, -p[1] * RADIUS] as const;
  };
  // A square has the most room for a number; a twentieth of a die the least.
  const size = die.solid === 6 ? 19 : die.solid === 20 ? 10 : die.solid === 4 ? 15 : 12;
  return (
    <svg className="talk-die" viewBox="-34 -34 68 68" data-face={die.labels[die.face]} aria-hidden="true">
      <g transform={`translate(0 ${-hop.toFixed(2)})`}>
        {faces.map((face, i) => {
          const normal = turn(m, face.normal);
          if (normal[2] <= 0.02) return null; // Turned away.
          const right = turn(m, cross(face.up, face.normal));
          const up = turn(m, face.up);
          const [x, y] = at(face.centre);
          const shade = Math.min(1, 0.45 + 0.65 * Math.max(0, dot(normal, LIGHT)));
          const label = die.labels[i];
          return (
            <g key={i}>
              <polygon
                points={face.corners.map((c) => at(c).join(',')).join(' ')}
                style={{ fill: `color-mix(in srgb, var(--die), #000 ${Math.round((1 - shade) * 100)}%)` }}
              />
              <text
                transform={`matrix(${[right[0], -right[1], -up[0], up[1], x, y].map((v) => v.toFixed(3)).join(' ')})`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={size}
                // At rest the other faces' numbers step back, so a twenty-sided
                // die says one thing.
                opacity={Math.min(1, normal[2] * 1.4) * (t === 1 && i !== die.face ? 0.35 : 1)}
                textDecoration={die.solid > 6 && (label === '6' || label === '9') ? 'underline' : undefined}
              >
                {label}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/**
 * The dice of one roll, tumbling to rest. The faces were decided before this
 * was drawn; the movement only delivers them. `still` is for those who asked
 * for no movement: the dice are simply there.
 */
export function DiceTumble({ roll, still }: { roll: TableRoll; still: boolean }) {
  const [t, setT] = useState(still ? 1 : 0);
  useEffect(() => {
    if (still || typeof requestAnimationFrame === 'undefined') {
      setT(1);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const passed = Math.min(1, Math.max(0, (now - began) / TUMBLE_MS));
      setT(passed);
      if (passed < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [roll.id, still]);

  const dice = roll.values.flatMap((value) => pictured(roll.sides, value));
  return (
    <div className={`talk-dice${roll.secret ? ' is-secret' : ''}`} data-settled={t === 1}>
      {dice.slice(0, SHOWN).map((die, i) => (
        <Die key={i} die={die} t={t} thrown={`${roll.id}:${i}`} />
      ))}
      {dice.length > SHOWN && <span className="talk-more">+{dice.length - SHOWN} more</span>}
    </div>
  );
}
