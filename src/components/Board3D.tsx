import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { World } from '../board3d/world';
import { canUseWebGl } from '../engine/gl/context';
import { boundsOf, clampOrbit, fitOrbit, panOrbit, squaresPerPixel, turnTowards } from '../engine/orbit';
import type { Bounds } from '../engine/orbit';
import type { Orbit } from '../engine/orbit';
import type { Square } from '../encounter';
import { keyOf } from '../terrain';
import { DungeonMap } from './DungeonMap';
import type { MapCoreProps } from './mapContract';
import { HAND } from './useInk';
import type { Point } from '../inkLines';
import { boardSummary } from './boardSummary';
import { useReducedMotion } from './useReducedMotion';
import { useTheme } from './useTheme';

/**
 * §171: the board in three dimensions, with a camera that goes anywhere.
 *
 * Same props and same handlers as every other map, so nothing behind it knows
 * which one is up. What it adds is its own camera: the flat maps share one
 * that thinks in rectangles of a drawing, and there is no drawing here.
 *
 * ## The hands
 *
 * A click acts, a drag looks. Left-dragging a miniature moves it, as on the
 * other maps; left-dragging the ground turns the board, unless the thing in
 * hand paints (`strokes`). Right-drag turns it from anywhere, middle-drag or
 * shift slides it, the wheel comes closer. On a phone one finger turns, two
 * slide, pinch and twist. Because a drag may turn out to be a look, a click on
 * the ground lands when the button comes up rather than when it goes down.
 *
 * ## Falling back
 *
 * No WebGL, a lost context or a 3D library that would not load all end in the
 * plan.
 */

/** What the screen's own buttons and keys can ask of the camera. */
export interface Lens {
  zoom(by: number): void;
  turn(by: number): void;
  pan(right: number, up: number): void;
  /** All of the board, or this much of it. */
  fit(on?: Bounds): void;
}

interface Board3DProps extends MapCoreProps {
  /** Filled in while the board is up, so buttons outside can drive it. */
  lens?: RefObject<Lens | null>;
  /** Dragging over the ground paints instead of turning the board. */
  strokes?: boolean;
  /** §175: the workshop's view, and the end of a stroke, for its tools. */
  authoring?: boolean;
  onPaintEnd?: () => void;
}

export function Board3D(props: Board3DProps) {
  const [dead, setDead] = useState(false);
  const onDead = useCallback(() => setDead(true), []);
  if (dead || !canUseWebGl()) return <DungeonMap {...props} />;
  return <Stage {...props} onDead={onDead} />;
}

/** Pixels a press may wander and still be a click. */
const SLOP = 6;

type Hold =
  | { kind: 'token'; id: string; moved: boolean }
  | { kind: 'ground'; at: Square | null; x: number; y: number }
  | { kind: 'paint'; last: string }
  | { kind: 'ink'; points: Point[] }
  | { kind: 'turn' }
  | { kind: 'slide' };

function Stage({ lens, strokes = false, authoring, onPaintEnd, onDead, ...props }: Board3DProps & { onDead: () => void }) {
  const { dungeon, tokens = [], fog, focus, onMove, onPaint, onHover, onTokenClick, onTokenOpen, pointing, onPoint, pen } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [ready, setReady] = useState(false);
  const still = useReducedMotion();
  const theme = useTheme();
  const latest = useRef({ props: { ...props, authoring }, still, theme });
  latest.current = { props: { ...props, authoring }, still, theme };

  // ----------------------------------------------------------- the camera
  /*
    In refs, not state. A turn is sixty small changes a second, and none of
    them is news to React: the battle screen behind this is large, and
    rendering it for each would be the difference between a smooth turn and
    a slide show.
  */
  const goal = useRef<Orbit | null>(null);
  const shown = useRef<Orbit | null>(null);
  const frame = useRef<number | null>(null);
  const before = useRef(0);

  const draw = useCallback(() => {
    if (frame.current !== null) return;
    const tick = (now: number) => {
      frame.current = null;
      const board = world.current;
      const to = goal.current;
      if (!board || !to) return;
      const from = shown.current ?? to;
      const gap = Math.min(64, now - before.current);
      before.current = now;
      const near = latest.current.still ? 1 : 1 - Math.exp(-gap / 70);
      const yaw = turnTowards(from.yaw, to.yaw);
      const mix = (a: number, b: number) => (Math.abs(b - a) < 0.002 ? b : a + (b - a) * near);
      const next = {
        x: mix(from.x, to.x),
        z: mix(from.z, to.z),
        yaw: mix(from.yaw, yaw),
        pitch: mix(from.pitch, to.pitch),
        dist: mix(from.dist, to.dist),
      };
      shown.current = next;
      board.look(next);
      const settling =
        next.x !== to.x || next.z !== to.z || next.yaw !== yaw || next.pitch !== to.pitch || next.dist !== to.dist;
      if (board.frame(now) || settling) draw();
    };
    frame.current = requestAnimationFrame(tick);
  }, []);

  const bounds = useCallback(() => {
    const cells = world.current?.ground?.cells;
    const { width, height } = latest.current.props.dungeon;
    return cells?.length ? boundsOf(cells) : { x0: 0, y0: 0, x1: width, y1: height };
  }, []);

  /** Move the camera. `at once` is for a hand on it, which must not lag. */
  const aim = useCallback(
    (change: (from: Orbit) => Orbit, atOnce = false) => {
      if (!goal.current) return;
      goal.current = clampOrbit(change(goal.current), bounds());
      if (atOnce) shown.current = goal.current;
      draw();
    },
    [bounds, draw],
  );

  const fit = useCallback((on?: Bounds) => {
    const box = canvas.current?.getBoundingClientRect();
    if (!box?.height) return;
    const yaw = goal.current?.yaw ?? 0;
    goal.current = fitOrbit(on ?? bounds(), box.width / box.height, yaw);
    draw();
  }, [bounds, draw]);

  // --------------------------------------------------------------- set up
  useEffect(() => {
    let gone = false;
    let made: World | null = null;
    let watch: ResizeObserver | null = null;
    const el = canvas.current!;
    const lost = (e: Event) => {
      e.preventDefault();
      onDead();
    };
    el.addEventListener('webglcontextlost', lost);
    import('../board3d/world')
      .then(({ World }) => {
        if (gone) return;
        made = new World(el, draw);
        world.current = made;
        made.update({ ...latest.current.props, theme: latest.current.theme, still: latest.current.still }, 0);
        const resize = () => {
          const { width, height } = el.getBoundingClientRect();
          if (!width || !height || !made) return;
          made.resize(width, height, window.devicePixelRatio || 1);
          if (!goal.current) fit();
          draw();
        };
        watch = new ResizeObserver(resize);
        watch.observe(el);
        resize();
        setReady(true);
      })
      .catch(onDead);
    return () => {
      gone = true;
      watch?.disconnect();
      el.removeEventListener('webglcontextlost', lost);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      made?.destroy();
      world.current = null;
    };
  }, [draw, fit, onDead]);

  // Every render: the world works out what is new.
  useEffect(() => {
    if (!world.current) return;
    world.current.update({ ...props, authoring, theme, still }, performance.now());
    draw();
  });

  // Another map: look at all of it.
  const size = `${dungeon.seed}/${dungeon.width}/${dungeon.height}`;
  const framed = useRef(size);
  useEffect(() => {
    if (framed.current === size) return;
    framed.current = size;
    fit();
  }, [size, fit]);

  // Keep whoever is up in view, but only once they have left it.
  const focusKey = focus ? keyOf(focus) : null;
  useEffect(() => {
    if (!ready || !focus || !world.current || world.current.sees(focus)) return;
    aim((o) => ({ ...o, x: focus.x + 0.5, z: focus.y + 0.5 }));
    // The key, not the square: a fresh literal on every render is not a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, ready, aim]);

  useEffect(() => {
    if (!lens) return;
    lens.current = {
      zoom: (by) =>
        aim((o) => {
          // The middle of a map is often solid rock. Coming closer to that
          // helps nobody, so come closer to the nearest floor instead.
          const cells = world.current?.ground?.cells ?? [];
          let near = { x: o.x, z: o.z };
          let gap = Infinity;
          for (const { x, y } of cells) {
            const far = Math.hypot(x + 0.5 - o.x, y + 0.5 - o.z);
            if (far < gap) [gap, near] = [far, { x: x + 0.5, z: y + 0.5 }];
          }
          return { ...o, ...(gap > 0.8 ? near : {}), dist: o.dist / by };
        }),
      turn: (by) => aim((o) => ({ ...o, yaw: o.yaw + by })),
      pan: (right, up) => aim((o) => panOrbit(o, right * o.dist * 0.5, up * o.dist * 0.5)),
      fit,
    };
    return () => {
      lens.current = null;
    };
  }, [lens, aim, fit]);

  // Not React's onWheel, which cannot stop the page from scrolling too.
  useEffect(() => {
    const el = canvas.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const by = Math.exp(Math.max(-200, Math.min(200, px)) * 0.0016);
      // Towards the pointer: what is under it stays under it.
      const at = by < 1 && world.current?.pick(e.clientX, e.clientY, el.getBoundingClientRect()).at;
      aim((o) => ({
        ...o,
        ...(at && { x: o.x + (at.x + 0.5 - o.x) * (1 - by), z: o.z + (at.y + 0.5 - o.z) * (1 - by) }),
        dist: o.dist * by,
      }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [aim]);

  // ------------------------------------------------------------- the hands
  const hold = useRef<Hold | null>(null);
  const last = useRef({ x: 0, y: 0 });
  const hovered = useRef<string | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ x: number; y: number; gap: number; angle: number } | null>(null);

  const under = (e: { clientX: number; clientY: number }) =>
    world.current?.pick(e.clientX, e.clientY, canvas.current!.getBoundingClientRect()) ?? { at: null, token: null };

  /** §227: the line under the hand, or none. */
  const sketch = (points: Point[] | null) => {
    world.current?.sketch(points, pen?.tint ?? 0);
    draw();
  };
  const spotUnder = (e: { clientX: number; clientY: number }) =>
    world.current?.spot(e.clientX, e.clientY, canvas.current!.getBoundingClientRect()) ?? null;

  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    if (!b) return null;
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      gap: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  };
  const perPixel = () => squaresPerPixel(goal.current!, canvas.current!.getBoundingClientRect().height);
  const slide = (dx: number, dy: number) =>
    aim((o) => panOrbit(o, -dx * perPixel(), (dy * perPixel()) / Math.sin(o.pitch)), true);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (!world.current || !goal.current) return;
    canvas.current!.setPointerCapture?.(e.pointerId);
    last.current = { x: e.clientX, y: e.clientY };
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch.current = spread();
      // The second finger makes it a look, whatever the first had begun.
      if (pinch.current) {
        if (hold.current?.kind === 'paint') onPaintEnd?.();
        if (hold.current?.kind === 'ink') sketch(null);
        hold.current = null;
        return;
      }
    }
    if (e.button === 1 || (e.button === 2 && e.shiftKey)) hold.current = { kind: 'slide' };
    else if (e.button === 2) hold.current = { kind: 'turn' };
    else if (e.button === 0) {
      const { at, token } = under(e);
      const spot = token?.at ?? at;
      // §172: Alt points, whatever is in hand. So does the Point button, on
      // release, and a miniature under it is a place and not a thing to drag.
      if (e.altKey && onPoint) {
        if (spot) onPoint(spot);
      } else if (pen) {
        const from = spotUnder(e);
        // Off the board there is nothing to draw on, so it is a look.
        hold.current = from ? { kind: 'ink', points: [from, from] } : { kind: 'turn' };
        if (from) sketch([from, from]);
      } else if (pointing) hold.current = { kind: 'ground', at: spot, x: e.clientX, y: e.clientY };
      else if (token) hold.current = { kind: 'token', id: token.id, moved: false };
      else if (strokes && onPaint && at) {
        hold.current = { kind: 'paint', last: keyOf(at) };
        onPaint(at);
      } else hold.current = { kind: 'ground', at, x: e.clientX, y: e.clientY };
    }
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!world.current || !goal.current) return;
    const dx = e.clientX - last.current.x;
    const dy = e.clientY - last.current.y;
    if (fingers.current.has(e.pointerId)) {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [was, now] = [pinch.current, spread()];
      if (was && now) {
        pinch.current = now;
        slide(now.x - was.x, now.y - was.y);
        const twist = turnTowards(0, now.angle - was.angle);
        aim((o) => ({ ...o, dist: (o.dist * was.gap) / now.gap, yaw: o.yaw + twist }), true);
        return;
      }
    }
    last.current = { x: e.clientX, y: e.clientY };

    const held = hold.current;
    if (held?.kind === 'ground' && Math.hypot(e.clientX - held.x, e.clientY - held.y) > SLOP) {
      hold.current = { kind: 'turn' };
      return;
    }
    if (held?.kind === 'turn') {
      aim((o) => ({ ...o, yaw: o.yaw - dx * 0.0075, pitch: o.pitch + dy * 0.006 }), true);
      return;
    }
    if (held?.kind === 'slide') {
      slide(dx, dy);
      return;
    }

    if (held?.kind === 'ink') {
      const next = spotUnder(e);
      const was = held.points.at(-1)!;
      if (!next || Math.hypot(next.x - was.x, next.y - was.y) < HAND) return;
      held.points.push(next);
      sketch(held.points);
      return;
    }

    const { at, token } = under(e);
    const key = at && keyOf(at);
    if (key !== hovered.current) {
      hovered.current = key;
      onHover?.(at);
    }
    const el = canvas.current!;
    // The square, in words, for the probes and for anybody's debugging.
    el.dataset.at = key ?? '';
    el.title = token?.title ?? '';
    el.style.cursor = token ? (token.targetable ? 'crosshair' : 'grab') : '';
    if (!held || !at) return;
    if (held.kind === 'token') {
      const from = tokens.find((t) => t.id === held.id)?.at;
      if (from && keyOf(from) !== key) held.moved = true;
      if (held.moved) onMove?.(held.id, at);
    } else if (held.kind === 'paint' && held.last !== key) {
      held.last = key!;
      onPaint?.(at);
    }
  };

  const release = (e: ReactPointerEvent, acts: boolean) => {
    const held = hold.current;
    hold.current = null;
    fingers.current.delete(e.pointerId);
    pinch.current = null;
    if (held?.kind === 'paint') onPaintEnd?.();
    if (held?.kind === 'ink') sketch(null);
    if (!acts || !held) return;
    if (held.kind === 'ink') pen?.draw(held.points);
    if (held.kind === 'token' && !held.moved) onTokenClick?.(held.id);
    if (held.kind === 'ground' && held.at) onPaint?.(held.at);
  };

  return (
    <>
      <canvas
        ref={canvas}
        className="dmap board3d"
        data-ready={ready || undefined}
        role="img"
        aria-label={`3D map. ${tokens.length} on the board${fog ? ', in fog of war' : ''}. The list after this names them.`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => release(e, true)}
        onPointerCancel={(e) => release(e, false)}
        onPointerLeave={() => {
          if (hold.current) return;
          hovered.current = null;
          onHover?.(null);
        }}
        onDoubleClick={(e) => {
          const { token } = under(e);
          if (token) onTokenOpen?.(token.id);
        }}
      />
      {!ready && <p className="board3d-wait">Setting the table…</p>}
      <p className="sr-only">{boardSummary(tokens)}</p>
    </>
  );
}
