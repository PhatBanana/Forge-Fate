import { WHOLE_MAP, frameOn } from './engine/camera';
import type { Camera } from './engine/camera';
import { isoProjection } from './engine/iso';
import type { Bounds } from './engine/orbit';
import type { MapCoreProps } from './components/mapContract';

/** How near a monster has to be to the party to count as part of the fight. */
const NEAR = 12;

/**
 * §186: the ground a fight is on, as squares of the storey being looked at.
 *
 * The party, the rooms they stand in, whatever living thing is within sixty
 * feet of them and whoever is up, however far off. Not every monster on the
 * map: a dungeon stocked from end to end would frame as the whole dungeon,
 * which is the view this is an answer to.
 * Read off what is being drawn, so a room or a monster the screen is not showing
 * cannot be given away by where the camera points.
 */
export function fightGround({ tokens = [], dungeon }: Pick<MapCoreProps, 'tokens' | 'dungeon'>): Bounds | null {
  const party = tokens.filter((t) => t.kind === 'character');
  const foes = tokens.filter((t) => t.kind !== 'character' && !t.down);
  const near = party.length
    ? foes.filter((f) => f.active || party.some((p) => Math.max(Math.abs(p.at.x - f.at.x), Math.abs(p.at.y - f.at.y)) <= NEAR))
    : foes;
  const on = [...party, ...near].map((t) => t.at);
  if (!on.length) return null;
  const rooms = dungeon.rooms.filter((r) =>
    (party.length ? party : near).some(({ at }) => at.x >= r.x && at.y >= r.y && at.x < r.x + r.w && at.y < r.y + r.h),
  );
  const x = [...on.flatMap((s) => [s.x, s.x + 1]), ...rooms.flatMap((r) => [r.x, r.x + r.w])];
  const y = [...on.flatMap((s) => [s.y, s.y + 1]), ...rooms.flatMap((r) => [r.y, r.y + r.h])];
  return {
    x0: Math.max(0, Math.min(...x) - 1),
    y0: Math.max(0, Math.min(...y) - 1),
    x1: Math.min(dungeon.width, Math.max(...x) + 1),
    y1: Math.min(dungeon.height, Math.max(...y) + 1),
  };
}

/** The flat or the tactical camera, looking at that ground. */
export function cameraOn(
  ground: Bounds | null,
  { dungeon, elevation = {}, terrain = {} }: Pick<MapCoreProps, 'dungeon' | 'elevation' | 'terrain'>,
  tactical: boolean,
  facing: number,
): Camera {
  if (!ground) return WHOLE_MAP;
  const { x0, y0, x1, y1 } = ground;
  if (!tactical) {
    const whole = { x0: 0, y0: 0, w: dungeon.width, h: dungeon.height };
    return frameOn(whole, [{ x: x0, y: y0 }, { x: x1, y: y1 }]);
  }
  const { frame, centreOf } = isoProjection(dungeon, elevation, terrain, facing);
  // The four corners: a rectangle of squares is a diamond in this view.
  const corners = [x0, x1 - 1].flatMap((x) => [y0, y1 - 1].map((y) => centreOf({ x, y })));
  return frameOn(frame, corners);
}
