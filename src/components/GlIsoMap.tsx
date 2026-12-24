import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { toUserSpace } from '../engine/letterbox';
import { keyOf } from '../terrain';
import type { Square } from '../encounter';
import { IsoMap } from './IsoMap';
import type { IsoMapProps } from './IsoMap';
import { useMapCamera } from './useMapCamera';
import { usePointCapture } from './usePointer';
import { isoProjection } from '../engine/iso';
import { canUseWebGl } from '../engine/gl/context';
import { createRenderer } from '../engine/gl/renderer';
import type { Renderer } from '../engine/gl/renderer';
import { DARK, LIGHT } from '../engine/gl/palette';
import { TERRAIN_UVS, buildTerrain, depthRange } from '../engine/gl/scene';
import {
  diamondWash,
  fogWash,
  gloomWash,
  reachWash,
  zoneWash,
} from '../engine/gl/overlays';
import { arcLines, intentLines, rulerLine, sightLines, trapLines } from '../engine/gl/lines';
import {
  glyphSprites,
  noteText,
  tokenSprites,
  zoneLabels,
} from '../engine/gl/sprites';
import { motionFor, pruneAnims } from '../engine/gl/motion';
import type { TokenAnim } from '../engine/gl/motion';
import { useReducedMotion } from './useReducedMotion';
import { groundCells } from '../engine/iso';
import type { BeastArt } from '../engine/beasts';

/**
 * The tactical view, rendered the way a PlayStation would have (§66).
 *
 * Same props as `IsoMap` - the type is shared, so the two renderers cannot
 * drift apart - and the same pointer contract: TableTab hands both the same
 * handlers and cannot tell which one is mounted.
 *
 * ## Which renderer answers
 *
 * This component owns the choice. `classic` (the user's toggle) or an
 * environment without WebGL or a context that died and would not come back -
 * every one of those renders the SVG `IsoMap` instead, which is also what
 * every jsdom test gets, since jsdom's `getContext` returns null. The
 * fallback is not a degraded mode: it is the shipping SVG view, tooltips,
 * per-token titles and printability included, which is why it doubles as
 * the accessible tactical mode.
 *
 * ## How drawing stays honest with clicking
 *
 * The projection comes from `engine/iso.ts` - the same module the SVG uses -
 * and the camera's `ViewBox` is the same object `toUserSpace` consumes, so
 * where a square is drawn and where a click lands cannot disagree (§32.1's
 * lesson, carried into the third renderer).
 */

export function GlIsoMap({ classic = false, ...props }: IsoMapProps & { classic?: boolean }) {
  const [dead, setDead] = useState(false);
  // Stable, because it is a dependency of GlSurface's mount effect - an
  // inline closure here would tear the renderer down on every render.
  const onDead = useCallback(() => setDead(true), []);
  if (classic || dead || !canUseWebGl()) return <IsoMap {...props} />;
  return <GlSurface {...props} onDead={onDead} />;
}

const PING_WASH: typeof LIGHT.cursor = [0.88, 0.3, 0.08, 0.8];

function GlSurface({
  dungeon,
  tokens = [],
  terrain = {},
  elevation = {},
  sight = [],
  intents = [],
  zones = [],
  reach = [],
  cursor = null,
  note,
  noteAt = null,
  ruler = null,
  arc = null,
  orientation = 0,
  fog = null,
  gloom,
  sprung = [],
  onMove,
  onPaint,
  onHover,
  onTokenClick,
  onTokenOpen,
  camera,
  onCamera,
  focus = null,
  pings,
  pointing,
  onPoint,
  onDead,
}: IsoMapProps & { onDead: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const dragging = useRef<string | null>(null);
  const brushDown = useRef(false);
  const lastPainted = useRef<string | null>(null);
  const lastHover = useRef<string | null>(null);
  const dragTravelled = useRef(false);
  /** Bumped when a lost context is restored, to rebuild the renderer. */
  const [contextEra, setContextEra] = useState(0);
  /*
    §68: the animation clock. Live animations, the sequence numbers already
    consumed, the running frame handle, and the one closure the ticker calls
    - refreshed every commit so a mid-animation React render never draws
    with stale props. Refs throughout: none of this is render state, and a
    setState per animation frame would be sixty commits a second.
  */
  const anims = useRef<TokenAnim[]>([]);
  const reducedMotion = useReducedMotion();
  const seenSeqs = useRef<
    Record<string, { flash?: number; lunge?: number; walk?: number; down?: boolean }>
  >({});
  const rafId = useRef<number | null>(null);
  const redrawSprites = useRef<(now: number) => void>(() => {});
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
  );

  useThemeObserver(setTheme);

  const proj = useMemo(
    () => isoProjection(dungeon, elevation, terrain, orientation),
    [dungeon, elevation, terrain, orientation],
  );
  const palette = theme === 'dark' ? DARK : LIGHT;

  const cam = useMapCamera(
    canvasRef,
    proj.frame,
    camera,
    onCamera,
    focus ? proj.centreOf(focus) : null,
  );
  const view = cam.view;
  /*
    The mount effect's closures (a portrait decoding late, a resize) outlive
    this render's `cam` object - repainting through the render-time view
    would snap the board back to wherever the camera stood at mount. The ref
    always holds the current frame's view.
  */
  const viewRef = useRef(view);
  viewRef.current = view;

  // ------------------------------------------------------------ lifecycle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const built = createRenderer(canvas);
    if (!built) {
      onDead();
      return;
    }
    renderer.current = built;
    built.onFrame(() => {
      // A portrait decoded after its card was drawn: paint again.
      if (renderer.current) renderer.current.render(viewRef.current);
    });

    const onLost = (e: Event) => {
      // Asking the browser to restore is opt-in; without this the context
      // stays dead and so would the board.
      e.preventDefault();
      renderer.current = null;
    };
    const onRestored = () => setContextEra((era) => era + 1);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        renderer.current?.resize(rect.width, rect.height, window.devicePixelRatio || 1);
        renderer.current?.render(viewRef.current);
      }
    };
    fit();
    // jsdom has no ResizeObserver; the GL path never really runs there, but
    // the mount effect does, and a mocked renderer deserves a working one.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    observer?.observe(canvas);

    return () => {
      observer?.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      built.destroy();
      renderer.current = null;
    };
    // The camera view is read through a ref-stable closure; re-creating the
    // renderer for a pan would be absurd, so cam is deliberately not a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextEra, onDead]);

  // ------------------------------------------------------------ the scene
  /*
    §148: what the party has explored is what the map is made of. Passing
    the explored set here rather than washing over the result is the only
    way an unseen room can actually be absent - a wall is a standing prism
    and no amount of tint on the floor hides its cap.
  */
  const known = fog?.explored;
  const ground = useMemo(() => groundCells(dungeon, terrain, known), [dungeon, terrain, known]);

  const terrainMesh = useMemo(
    // §150: the real terrain textures rather than the white texel. The UVs
    // are a constant because the addresses are arithmetic, which is what
    // lets this bake them into a vertex buffer without a renderer in hand.
    () => buildTerrain(dungeon, elevation, terrain, proj, palette, known, TERRAIN_UVS),
    [dungeon, elevation, terrain, proj, palette, known],
  );

  const pawnArt = useMemo(() => {
    const art = new Map<
      string,
      { label: string; kind: 'character' | 'monster'; portrait?: string }
    >();
    for (const token of tokens) {
      art.set(token.id, {
        label: token.label,
        kind: token.kind,
        ...(token.portrait ? { portrait: token.portrait } : {}),
      });
    }
    return art;
  }, [tokens]);

  /*
    §149: what each *kind* of monster looks like. Keyed by monster id rather
    than by combatant, which is where the economy is - five goblins are one
    entry and one raster, however many of them are on the board.
  */
  const beastArt = useMemo(() => {
    const art = new Map<string, BeastArt>();
    for (const token of tokens) {
      if (token.beast) art.set(token.beast.monsterId, token.beast);
    }
    return art;
  }, [tokens]);

  useEffect(() => {
    const r = renderer.current;
    if (!r) return;

    /*
      §68: new attacks and hits start animations. A sequence number this
      component has not consumed yet is the signal; a token seen for the
      first time records its numbers without animating, or a remount would
      replay every stale flash at once.
    */
    const now = performance.now();
    for (const token of tokens) {
      const seen = seenSeqs.current[token.id];
      /*
        §79: reduced motion is enforced here, at the one gate every
        animation enters through. Nothing is enqueued, so `motionFor`
        naturally answers stillness and tokens snap to their end states -
        the walk arrives, the death lies down - without the motion module
        (pure, node-tested functions of elapsed time) learning anything
        about user preferences.
      */
      if (seen && !reducedMotion) {
        if (token.flash && token.flash !== seen.flash) {
          anims.current.push({ id: token.id, kind: 'hit', start: now });
        }
        if (token.lunge && token.lunge.seq !== seen.lunge) {
          const from = proj.centreOf(token.at);
          const to = proj.centreOf(token.lunge.toward);
          anims.current.push({
            id: token.id,
            kind: 'lunge',
            start: now,
            dir: { x: to.x - from.x, y: to.y - from.y },
          });
        }
        if (token.down && !seen.down) {
          // §70: the drop to nought. Derived rather than reported - the
          // `down` flag flipping IS the death, whatever caused it - and it
          // covers monsters' cards the same as character sprites.
          anims.current.push({ id: token.id, kind: 'death', start: now });
        }
        if (token.walk && token.walk.seq !== seen.walk) {
          // §69: the route projected once, at the rotation it started under.
          // A walk supersedes any walk still in flight - one body, one route.
          anims.current = anims.current.filter(
            (anim) => !(anim.id === token.id && anim.kind === 'walk'),
          );
          anims.current.push({
            id: token.id,
            kind: 'walk',
            start: now,
            path: token.walk.route.map((sq) => ({ ...proj.centreOf(sq), depth: proj.depthOf(sq) })),
            hop: !token.walk.slide,
          });
        }
      }
      seenSeqs.current[token.id] = {
        flash: token.flash,
        lunge: token.lunge?.seq,
        walk: token.walk?.seq,
        down: token.down,
      };
    }

    const { sprites, texts } = tokenSprites(tokens, proj, motionFor(anims.current, now));
    r.update({
      palette,
      depthMax: depthRange(proj),
      terrain: terrainMesh,
      reach: reachWash(reach, proj, palette),
      zones: zoneWash(zones, proj, palette),
      gloom: gloomWash(gloom, ground, proj, palette),
      fog: fogWash(fog, ground, proj, palette),
      // §172: a pinged square is washed in the cursor's pass, in the ring's
      // vermilion so it is not mistaken for the cursor. The latest one also
      // gets its name, in the note's place when nothing else is being said.
      cursor: diamondWash(
        [
          ...(cursor ? [{ at: cursor, color: palette.cursor }] : []),
          ...(pings ?? []).map((ping) => ({ at: ping.at, color: PING_WASH })),
        ],
        proj,
      ),
      sight: sightLines(sight, proj, palette),
      intents: intentLines(intents, proj, palette),
      rulerArc: mergeLines(
        mergeLines(rulerLine(ruler, proj, palette), arcLines(arc, proj, palette)),
        // §104: sprung traps ride the over-everything pass, ruler ink.
        trapLines(dungeon.traps, sprung, proj, palette),
      ),
      sprites: [...glyphSprites(terrain, proj), ...sprites],
      tokenTexts: texts,
      zoneTexts: zoneLabels(zones, proj),
      noteText: note
        ? noteText(note, noteAt, view, proj)
        : noteText(pings?.at(-1)?.by, pings?.at(-1)?.at ?? null, view, proj),
      pawnArt,
      beastArt,
    });
    r.render(view);

    // The ticker redraws only the sprite layers - the ground does not move
    // because somebody swung a sword.
    redrawSprites.current = (tick: number) => {
      const moved = tokenSprites(tokens, proj, motionFor(anims.current, tick));
      r.update({
        sprites: [...glyphSprites(terrain, proj), ...moved.sprites],
        tokenTexts: moved.texts,
      });
      r.render(view);
    };
    if (anims.current.length && rafId.current === null) {
      const tick = () => {
        const at = performance.now();
        anims.current = pruneAnims(anims.current, at);
        redrawSprites.current(at);
        rafId.current = anims.current.length ? requestAnimationFrame(tick) : null;
      };
      rafId.current = requestAnimationFrame(tick);
    }
  });

  // The clock dies with the component, not with the current renderer.
  useEffect(
    () => () => {
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
    },
    [],
  );

  // ------------------------------------------------------------- pointing
  const squareAt = (clientX: number, clientY: number): Square | null =>
    proj.squareAtPoint(
      toUserSpace(canvasRef.current?.getBoundingClientRect(), view, clientX, clientY),
    );

  const pointer = usePointCapture(onPoint, pointing, squareAt);

  /** The topmost token standing on a square - the one the SVG would have
      drawn last, and so the one a click means. */
  const tokenAt = (at: Square | null) => {
    if (!at) return null;
    const standing = tokens.filter((t) => t.at.x === at.x && t.at.y === at.y);
    if (standing.length === 0) return null;
    return standing.reduce((top, t) => (proj.depthOf(t.at) >= proj.depthOf(top.at) ? t : top));
  };

  /*
    §79: what the canvas cannot say, said beside it. A canvas is one opaque
    box to a screen reader, and this one used to answer with a seed number
    for the entire combat surface. The visually-hidden list mirrors the
    board - who stands where, who is down - from the same tokens array the
    pixels draw from, so it cannot drift. Full keyboard play on the GL
    board stays honest future work; Classic look remains the
    keyboard-and-reader tactical mode, and the toggle beside the camera
    says so.
  */
  const boardSummary =
    tokens.length === 0
      ? 'Nobody on the map yet.'
      : tokens
          .map(
            (t) =>
              `${t.title ?? t.label} at column ${t.at.x + 1}, row ${t.at.y + 1}${t.down ? ', down' : ''}`,
          )
          .join('; ');

  return (
    <>
    <canvas
      ref={canvasRef}
      className="dmap glmap"
      style={{ '--map-ratio': `${proj.w} / ${proj.h}` } as CSSProperties}
      role="img"
      aria-label={`Tactical map. ${tokens.length} on the board. The list after this canvas names them; the Classic look toggle offers the fully readable map.`}
      onContextMenu={cam.onContextMenu}
      {...pointer}
      onPointerDown={(e) => {
        if (!dragging.current && cam.onPointerDown(e)) return;
        if (e.button !== 0) return;
        const at = squareAt(e.clientX, e.clientY);
        const token = tokenAt(at);
        if (token) {
          dragging.current = token.id;
          dragTravelled.current = false;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          return;
        }
        if (!onPaint || !at) return;
        brushDown.current = true;
        lastPainted.current = keyOf(at);
        onPaint(at);
      }}
      onPointerMove={(e) => {
        if (cam.onPointerMove(e)) return;
        const at = squareAt(e.clientX, e.clientY);
        if (onHover) {
          const key = at ? keyOf(at) : null;
          if (key !== lastHover.current) {
            lastHover.current = key;
            onHover(at);
          }
        }
        if (dragging.current) {
          if (at) {
            const before = tokens.find((t) => t.id === dragging.current)?.at;
            if (before && (before.x !== at.x || before.y !== at.y)) dragTravelled.current = true;
            onMove?.(dragging.current, at);
          }
          return;
        }
        if (!brushDown.current || !onPaint || !at) return;
        const key = keyOf(at);
        if (key === lastPainted.current) return;
        lastPainted.current = key;
        onPaint(at);
      }}
      onPointerUp={(e) => {
        cam.onPointerUp(e);
        if (dragging.current && !dragTravelled.current) onTokenClick?.(dragging.current);
        dragging.current = null;
        brushDown.current = false;
        lastPainted.current = null;
      }}
      onPointerCancel={(e) => {
        cam.onPointerUp(e);
        dragging.current = null;
        brushDown.current = false;
        lastPainted.current = null;
      }}
      onPointerLeave={() => {
        if (cam.active()) return;
        dragging.current = null;
        brushDown.current = false;
        lastPainted.current = null;
        lastHover.current = null;
        onHover?.(null);
      }}
      onDoubleClick={(e) => {
        const token = tokenAt(squareAt(e.clientX, e.clientY));
        if (token) onTokenOpen?.(token.id);
      }}
    />
    <p className="sr-only">{boardSummary}</p>
    </>
  );
}

const mergeLines = (a: Float32Array, b: Float32Array): Float32Array => {
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

/**
 * Watch the root element's `data-theme`, the attribute `theme.ts` writes.
 * A hook rather than an effect inline so the observer's lifetime is plainly
 * the component's.
 */
function useThemeObserver(onTheme: (theme: 'light' | 'dark') => void): void {
  useEffect(() => {
    const root = document.documentElement;
    const read = () => onTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [onTheme]);
}
