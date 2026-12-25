import type { Dungeon } from '../engine/dungeon';
import type { Square } from '../encounter';
import type { ElevationMap, TerrainMap } from '../terrain';
import type { Token } from './DungeonMap';
import type { Camera } from '../engine/camera';
import type { ArtPiece } from '../mapArt';
import type { Throw } from '../tableTalk';

/**
 * §104: the map's whole contract, one named interface for both renderers -
 * the plan (`DungeonMap`) and the 3D board (`Board3D`).
 *
 * The battle screen spreads one literal into whichever is up, and a JSX
 * spread from a variable gets no excess-property check. The shared core is
 * one interface, each renderer declares its own extras, and the caller's
 * literal is typed, so a prop one of them never learned is a compile error
 * rather than something quietly missing from the board.
 */

export interface MapZone {
  id: string;
  label: string;
  tint: number;
  origin: Square;
  squares: Square[];
  /** A footprint being previewed, not a zone that exists. */
  ghost?: boolean;
}

/** Somebody pointing at a square (§172): a ring that spreads and fades. */
export interface MapPing {
  /** Unique per ping, so pointing at the same square twice is two rings. */
  id: string;
  at: Square;
  /** Who pointed, written beside it. */
  by: string;
}

/** §227: a line somebody drew, in squares and parts of one. */
export interface MapDrawing {
  id: string;
  points: { x: number; y: number }[];
  by: string;
  tint: number;
  /** On ground the players do not know: only the DM has it, and it is dashed. */
  hidden?: boolean;
}

/** What every projection of the battlefield answers. */
export interface MapCoreProps {
  dungeon: Dungeon;
  /** §81: traps already set off, by square key, drawn for everyone -
      that is what being sprung means, in every projection. */
  sprung?: string[];
  /** §190: ways out to another scene. Only the DM's are named. */
  ways?: { at: Square; label?: string }[];
  tokens?: Token[];
  /** What the DM painted onto squares. See `terrain.ts`. */
  terrain?: TerrainMap;
  /** §175: a picture under the grid, whole or in pieces. The plan and the 3D
      board draw it. */
  art?: ArtPiece[];
  /** Z per square, in steps. Level 0 is the floor and is not stored. */
  elevation?: ElevationMap;
  /** Sight lines from the selected combatant, drawn over everything. */
  sight?: { from: Square; to: Square; visible: boolean }[];
  /** §88: telegraphed enemy turns - the walk dashed, the strike solid. */
  intents?: { from: Square; to: Square; walk?: boolean }[];
  /** Areas of effect, squares precomputed so the map stays a drawing. */
  zones?: MapZone[];
  /** Squares the selected combatant can still reach, washed under the
      tokens. The dash tier is what a Dash would add, drawn apart. */
  reach?: { at: Square; dash?: boolean }[];
  /** The hovered square, outlined while a tool is armed. */
  cursor?: Square | null;
  /** One short line - the ruler, mostly. Rides `noteAt` when given. */
  note?: string;
  /** Where the note floats, clamped inside the drawing. */
  noteAt?: Square | null;
  /** The measurement being read: the walked route, origin to cursor. */
  ruler?: { points: Square[] } | null;
  /** The lob being aimed, drawn as X-COM draws a grenade. */
  arc?: { from: Square; to: Square } | null;
  /** Fog of war: what the party sees now, and what it has seen before.
      Squares in neither set are dark; explored-but-unseen are dim. */
  fog?: { visible: Set<string>; explored: Set<string> } | null;
  /** Squares being pointed at right now. The caller drops them when they
      have had their few seconds; a renderer only draws what it is given. */
  pings?: MapPing[];
  /** §217: the roll on the table just now. The 3D board throws it; on the
      plan the card draws it. */
  dice?: Throw | null;
  /** How dark each square is, by key - only the ones that are not
      bright. Under the fog: the fog is what the party knows, the gloom
      is what is there. */
  gloom?: Record<string, 'dim' | 'dark' | 'magical-dark'>;
  /** §229: rain and the like, by its id in `weather.ts`. The 3D board draws it. */
  weather?: string;
  onMove?: (id: string, to: Square) => void;
  /** Present while a terrain brush is selected; once per square entered. */
  onPaint?: (at: Square) => void;
  /** The hovered square changed. Fired once per square, null on leaving. */
  onHover?: (at: Square | null) => void;
  /** A token was clicked without being dragged. Targeting, mostly. */
  onTokenClick?: (id: string) => void;
  /** A token was double-clicked: open the full thing. */
  onTokenOpen?: (id: string) => void;
  /** Where the camera is looking. Omitted means the whole map. */
  camera?: Camera;
  /** Present to make the map pannable and zoomable. See `useMapCamera`. */
  onCamera?: (next: Camera) => void;
  /** A square to keep in sight - whoever's turn it is. */
  focus?: Square | null;
  /** §172: the Point button is armed - the next click points. */
  pointing?: boolean;
  /** §172: point at a square. An Alt+click calls it too, armed or not. */
  onPoint?: (at: Square) => void;
  /** §227: what has been drawn on the map, under the tools and over the fog. */
  drawings?: MapDrawing[];
  /** Held while the Draw button is down: a press and a drag is a line. */
  pen?: { tint: number; draw: (points: { x: number; y: number }[]) => void };
}

/** The top-down projection's extras - the one that prints and paints. */
export interface TopDownExtraProps {
  /** §81: the DM's own view of the furniture. In the editor a hidden room
      is drawn dashed and every trap is marked; at the table it is false. */
  authoring?: boolean;
  /** §73: a paint stroke ended (pointer up or gone). Lets a rectangle
      tool commit on release rather than guessing from per-square calls. */
  onPaintEnd?: () => void;
}
