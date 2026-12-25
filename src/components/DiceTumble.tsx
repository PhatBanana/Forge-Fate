import { useEffect, useState } from 'react';
import { cross, dot, facesOf, resting, spin, times, turn, unit } from '../diceShapes';
import type { Vec } from '../diceShapes';
import { diceOf, seed, TUMBLE_MS, underlined } from '../diceThrow';
import type { Pictured } from '../diceThrow';
import type { Throw } from '../tableTalk';

const LIGHT = unit([-0.4, 0.55, 0.75]);
const RADIUS = 30;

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
    <svg className={`talk-die${die.secret ? ' is-secret' : ''}${die.out ? ' is-out' : ''}`} viewBox="-34 -34 68 68" data-face={die.labels[die.face]} aria-hidden="true">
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
                textDecoration={underlined(die.solid, label) ? 'underline' : undefined}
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
export function DiceTumble({ roll, still }: { roll: Throw; still: boolean }) {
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

  const { dice, more } = diceOf(roll);
  return (
    <div className="talk-dice" data-settled={t === 1}>
      {dice.map((die, i) => (
        <Die key={i} die={die} t={t} thrown={`${roll.id}:${i}`} />
      ))}
      {more > 0 && <span className="talk-more">+{more} more</span>}
    </div>
  );
}
