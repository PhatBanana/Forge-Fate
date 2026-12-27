import {
  ACESFilmicToneMapping, AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, FrontSide,
  Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PointLight, Quaternion, RingGeometry, Scene, SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer,
} from 'three';
import type { Object3D, Sprite } from 'three';
import type { ModelAsset, placeSourceModel } from '../miniFile';
import { defaultMiniOf } from './defaultMinis';
import type { MapCoreProps } from '../components/mapContract';
import type { Token } from '../components/DungeonMap';
import type { Square } from '../encounter';
import { INKS } from '../inkLines';
import type { Point } from '../inkLines';
import { FOV, boundsOf, eyeOf, facingOf, pickPost, pickSquare, squaresPerPixel, turnTowards } from '../engine/orbit';
import type { Orbit, Vec3 } from '../engine/orbit';
import { keyOf } from '../terrain';
import { openPicture } from '../mapArt';
import type { ArtPiece } from '../mapArt';
import { EDGE_H, EDGE_W, CURB_H, LOW_H, SIDES, layGround, meshGround } from './ground';
import type { Ground } from './ground';
import { SCENERY, doorway } from './scenery';
import { FURNITURE, facingFor, flame } from './furniture';
import { surfaceTexture } from './textures';
import type { Between } from './ground';
import type { Surface } from './textures';
import { beastFigure, figureHeight, heroFigure, miniGeometry } from './figures';
import { dropLabel, fitLabel, label } from './labels';
import type { LabelLine } from './labels';
import { DiceTray } from './dice';
import { clearStretch } from '../diceLanding';
import { isWeather } from '../weather';
import { BEAT, SKIES, Sky } from './weather';

/**
 * §171: the 3D board itself: ground, light, miniatures and everything drawn
 * over them.
 *
 * It is handed the same props as every other map and works out for itself
 * what changed, because React hands over fresh objects on every render and
 * rebuilding a dungeon on each would cost more than the fight.
 *
 * It holds no rules and no clock of its own. `frame(now)` draws one picture
 * and says whether anything is still moving; the component asks again only if
 * so. A board nobody is touching costs nothing.
 */

export interface WorldProps extends MapCoreProps {
  theme: 'light' | 'dark';
  /** §175: the workshop's own view: armed traps and hidden rooms marked. */
  authoring?: boolean;
  /** Somebody asked for no motion: everything arrives instead of travelling. */
  still: boolean;
}

const WALK_MS = 190;
const WALK_MAX_MS = 1500;
const LUNGE_MS = 340;
const FLASH_MS = 420;
const FALL_MS = 520;
const SLIDE_MS = 130;
const FLOAT_MS = 1300;
const PING_MS = 1100;
/** Half the width of a drawn line, in squares. */
const INK_W = 0.065;
/** The disc under a miniature. */
const BASE_H = 0.07;

interface Walk {
  start: number;
  span: number;
  path: Vec3[];
  hop: boolean;
}

/** One combatant's miniature and everything that belongs to it. */
interface Mini {
  token: Token;
  root: Group;
  body: Mesh<BufferGeometry, MeshStandardMaterial>;
  source?: ReturnType<typeof placeSourceModel>;
  sourceLook?: string;
  base: Mesh<BufferGeometry, MeshStandardMaterial>;
  ring: Mesh<BufferGeometry, MeshBasicMaterial>;
  badge: Sprite | null;
  badgeKey: string;
  badgeFace?: string;
  float: { sprite: Sprite; start: number } | null;
  radius: number;
  tall: number;
  home: Vec3;
  yaw: number;
  walk: Walk | null;
  lunge: { start: number; yaw: number } | null;
  flash: number | null;
  fall: number | null;
  /** The numbers already played, so a redraw does not play them again. */
  seen: { flash?: number; lunge?: number; walk?: number; float?: number; down?: boolean };
}

interface Pointing {
  start: number;
  root: Group;
  rings: Mesh<BufferGeometry, MeshBasicMaterial>[];
  name: Sprite;
}

type Tint = [number, number, number, number];
const tintOf = (hex: number, alpha: number): Tint => {
  const c = new Color(hex);
  return [c.r, c.g, c.b, alpha];
};
const REACH = tintOf(0x58b7e8, 0.32);
const DASH = tintOf(0xe7b24a, 0.26);
const ZONES = [tintOf(0xe0452f, 0.4), tintOf(0x3fae52, 0.4), tintOf(0x4b83e0, 0.4), tintOf(0xa35bd0, 0.4)];
/** Ground found before and not in sight now. */
/** §190: the same blue the plan draws a way out in. */
const WAY = 0x3f93c9;
const KNOWN = new Color(0.36, 0.37, 0.44);
const GLOOM = {
  dim: new Color(0.6, 0.62, 0.78),
  dark: new Color(0.3, 0.32, 0.47),
  'magical-dark': new Color(0.24, 0.14, 0.34),
};
const UP = new Vector3(0, 1, 0);

const keysOf = (keys: ReadonlySet<string> | undefined) => keys && [...keys].join(' ');

interface CachedSource {
  cancel: AbortController;
  asset?: ModelAsset;
  place?: typeof placeSourceModel;
}

const defaultFor = ({ figure, shape, miniSource, beast }: Token) =>
  figure || shape || miniSource ? undefined : defaultMiniOf(beast?.monsterId);

const sourceKey = (token: Token) => token.miniSource ?? defaultFor(token)?.url;

export class World {
  private renderer: WebGLRenderer;
  private sources = new Map<string, CachedSource>();
  private scene = new Scene();
  private camera = new PerspectiveCamera((FOV * 180) / Math.PI, 1, 0.5, 600);
  private sky = new HemisphereLight();
  private fill = new AmbientLight();
  private sun = new DirectionalLight();
  private lamp = new PointLight(0xffb765, 0, 9, 1.6);
  private land = new Group();
  /** Room walls by the side they stand on: whole, and cut down to a curb. */
  private whole = [new Group(), new Group(), new Group(), new Group()];
  private curbs = [new Group(), new Group(), new Group(), new Group()];
  private marks = new Group();
  /** §227: lines that were drawn, and the one being drawn. */
  private ink = new Group();
  private wet = new Group();
  private words: Sprite[] = [];
  private pings = new Map<string, Pointing>();
  private minis = new Map<string, Mini>();
  private tray = new DiceTray();
  /** §229: what is coming down, and when a frame of it was last drawn. */
  private air = new Sky();
  private drawn = { at: 0, busy: true };
  /** The last roll heard of, and the part of the board it was thrown on. */
  private rolled: { id?: string; on: ReturnType<typeof clearStretch> } = { on: null };
  private surfaces = new Map<string, MeshStandardMaterial>();
  private flats = new Map<string, MeshBasicMaterial>();
  private solids = new Map<string, BufferGeometry>();
  /** §274: miniatures from files, by the file and then by how big they stand. */
  private models = new Map<string, Map<number, BufferGeometry | null>>();
  private pictures = new Map<string, HTMLImageElement>();
  private signs = new Map<string, unknown>();
  /** §225: the very objects last looked at, by the same names. */
  private held = new Map<string, unknown>();
  private cloth: { texture: CanvasTexture; size: string; drawn: Map<string, string> } | null = null;
  private props: WorldProps | null = null;
  private orbit: Orbit = { x: 0, z: 0, yaw: 0, pitch: 1, dist: 30 };
  private high = 1;
  private wide = 1;
  ground: Ground | null = null;

  /** Something the props do not carry arrived, a portrait: draw again. */
  private wake: () => void;
  private glowing = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  constructor(canvas: HTMLCanvasElement, wake: () => void) {
    this.wake = wake;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(
      this.sky, this.fill, this.sun, this.sun.target, this.lamp, this.land, ...this.whole, ...this.curbs, this.marks,
      this.ink, this.wet, this.air.group,
    );
  }

  resize(w: number, h: number, ratio: number) {
    this.high = h;
    this.wide = w;
    // A phone's three-times screen costs nine times the pixels for nothing
    // anybody can see on a board.
    this.renderer.setPixelRatio(Math.min(2, ratio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  look(orbit: Orbit) {
    this.orbit = orbit;
    const eye = eyeOf(orbit);
    // A camera on the move is drawn at every chance, whatever the weather.
    this.drawn.busy ||= this.camera.position.distanceTo(eye as Vector3) > 1e-4;
    this.air.look(orbit, (this.high * this.renderer.getPixelRatio()) / (2 * Math.tan(FOV / 2)));
    this.camera.position.set(eye.x, eye.y, eye.z);
    this.camera.lookAt(orbit.x, 0, orbit.z);
    this.camera.updateMatrixWorld();
    /*
      Look over the near walls. A wall whose outside faces the eye stands
      between it and the room, so it drops to a curb, the way a doll's house
      has no front.
    */
    SIDES.forEach(({ dx, dy }, side) => {
      const between = dx * Math.sin(orbit.yaw) + dy * Math.cos(orbit.yaw) > 0.12;
      if (this.whole[side].visible === between) this.renderer.shadowMap.needsUpdate = true;
      this.whole[side].visible = !between;
      this.curbs[side].visible = between;
    });
  }

  // ------------------------------------------------------------- pointing

  /** From the eye through a point on the screen. */
  private ray(clientX: number, clientY: number, box: DOMRect): Vector3 {
    return new Vector3(
      ((clientX - box.left) / box.width) * 2 - 1,
      1 - ((clientY - box.top) / box.height) * 2,
      0.5,
    )
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize();
  }

  /** Where on the board that is, to a part of a square. */
  spot(clientX: number, clientY: number, box: DOMRect): Point | null {
    const { props, ground } = this;
    if (!props || !ground || !box.width || !box.height) return null;
    const eye = this.camera.position;
    const ray = this.ray(clientX, clientY, box);
    const { width, height } = props.dungeon;
    const hit = pickSquare(eye, ray, width, height, ground.topAt);
    if (!hit) return null;
    const on = (at: number, most: number) => Math.max(0, Math.min(most, at));
    return { x: on(eye.x + ray.x * hit.t, width), y: on(eye.z + ray.z * hit.t, height) };
  }

  /** What a pointer means: the miniature it is on, and the square under it. */
  pick(clientX: number, clientY: number, box: DOMRect): { at: Square | null; token: Token | null } {
    const { props, ground } = this;
    if (!props || !ground || !box.width || !box.height) return { at: null, token: null };
    const eye = this.camera.position;
    const ray = this.ray(clientX, clientY, box);
    const hit = pickSquare(eye, ray, props.dungeon.width, props.dungeon.height, ground.topAt);
    let token: Token | null = null;
    // A little past the ground: the far side of a disc is still the miniature.
    let nearest = hit ? hit.t + 0.6 : Infinity;
    for (const mini of this.minis.values()) {
      const t = pickPost(eye, ray, mini.home, mini.radius, mini.token.down ? 0.4 : mini.tall);
      if (t !== null && t < nearest) {
        nearest = t;
        token = mini.token;
      }
    }
    return { at: hit?.at ?? null, token };
  }

  /** Whether a square is comfortably on the screen. */
  sees(at: Square): boolean {
    const p = new Vector3(at.x + 0.5, this.ground?.floorAt(at) ?? 0, at.y + 0.5).project(this.camera);
    return p.z < 1 && Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.82;
  }

  // -------------------------------------------------------- what changed

  private changed(name: string, value: unknown): boolean {
    if (this.signs.has(name) && Object.is(this.signs.get(name), value)) return false;
    this.signs.set(name, value);
    return true;
  }

  /** The same for something big. It is only spelled out when it is not the
      object it was: a giant map is a quarter of a megabyte of squares. */
  private remade<T>(name: string, value: T, spell: (value: T) => string | undefined): boolean {
    if (this.held.has(name) && this.held.get(name) === value) return false;
    this.held.set(name, value);
    return this.changed(name, spell(value));
  }

  update(props: WorldProps, now: number) {
    if (props.dice?.id !== this.rolled.id) {
      // One already out when the board opened stays on the card.
      this.rolled = { id: props.dice?.id, on: this.props && props.dice ? clearStretch(this.renderer.domElement) : null };
    }
    this.props = props;
    const { fog } = props;
    // All of them are asked before any is acted on: a change hiding behind
    // an earlier one would otherwise be noticed a render late.
    this.spread(props);
    const land = [
      this.changed('art', props.art?.map(({ x, y, w, h }) => [x, y, w, h].join()).join(' ')),
      this.changed('dungeon', props.dungeon),
      this.remade('terrain', props.terrain, JSON.stringify),
      this.remade('elevation', props.elevation, JSON.stringify),
      this.remade('known', fog?.explored, keysOf),
      this.changed('sprung', props.sprung?.join(' ')),
      this.changed('ways', props.ways?.map((way) => keyOf(way.at)).join(' ')),
      this.remade('seen', fog?.visible, keysOf),
      this.remade('gloom', props.gloom, JSON.stringify),
    ].includes(true);
    if (land) this.buildLand(props);
    const lit = [this.changed('theme', props.theme), this.changed('weather', props.weather)].includes(true);
    if (lit) this.air.set(isWeather(props.weather) ? props.weather : null, props.theme === 'dark');
    if (lit || land) this.lightUp(props);
    if (land) {
      const { cells, floorAt } = this.ground!;
      const floors = cells.map(floorAt).sort((a, b) => a - b);
      this.air.over(boundsOf(cells), floors[floors.length >> 1] ?? 0);
    }
    const { reach, zones, cursor, sight, intents, ruler, arc, note, noteAt } = props;
    const drawn = JSON.stringify([reach, zones, cursor, sight, intents, ruler, arc, note, noteAt]);
    if (this.changed('marks', drawn) || land) this.buildMarks(props);
    if (this.changed('ink', props.drawings) || land) {
      empty(this.ink);
      for (const { points, tint, hidden } of props.drawings ?? []) this.draw(this.ink, points, tint, hidden);
    }
    this.placeMinis(props, now);
    this.placePings(props, now);
    const { on } = this.rolled;
    this.tray.place(on && props.dice, now, props.still, () => ({
      camera: this.camera,
      yaw: this.orbit.yaw,
      pitch: this.orbit.pitch,
      view: squaresPerPixel(this.orbit, this.high) * Math.min(this.high, this.wide * (on!.to - on!.from)),
      across: on!.from + on!.to - 1,
      floor: (x, z) => {
        const at = { x: Math.floor(x), y: Math.floor(z) };
        return this.ground?.has(keyOf(at)) ? this.ground.floorAt(at) : 0;
      },
    }));
    if (land) this.renderer.shadowMap.needsUpdate = true;
  }

  // ------------------------------------------- things made once and kept

  private surface(name: Surface): MeshStandardMaterial {
    return kept(this.surfaces, name, () => {
      const map = surfaceTexture(name);
      return new MeshStandardMaterial({
        map,
        vertexColors: true,
        ...(name === 'water'
          ? { roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.8 }
          : { roughness: 0.94, bumpMap: map, bumpScale: 1.6 }),
      });
    });
  }

  /** For solids coloured by their corners, under a tint of the square's. */
  private painted(tint = new Color(1, 1, 1)): MeshStandardMaterial {
    return kept(
      this.surfaces,
      `painted${tint.getHexString()}`,
      () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.86, flatShading: true, color: tint }),
    );
  }

  private flat(colour: number, opacity: number): MeshBasicMaterial {
    return kept(
      this.flats,
      `${colour}/${opacity}`,
      () => new MeshBasicMaterial({ color: colour, transparent: opacity < 1, opacity, toneMapped: false }),
    );
  }

  private solid(name: string, make: () => BufferGeometry): BufferGeometry {
    return kept(this.solids, name, make);
  }

  /**
   * §175: the picture under the map, painted onto one canvas the size of the
   * grid. A player's arrives in pieces, so only what is new is drawn.
   */
  private spread({ art = [], dungeon }: WorldProps) {
    if (!art.length && !this.cloth) return;
    const size = `${dungeon.width}/${dungeon.height}`;
    if (this.cloth?.size !== size) {
      this.cloth?.texture.dispose();
      const canvas = document.createElement('canvas');
      const px = Math.min(64, Math.floor(4096 / Math.max(dungeon.width, dungeon.height)));
      canvas.width = dungeon.width * px;
      canvas.height = dungeon.height * px;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      this.cloth = { texture, size, drawn: new Map() };
      const cloth = this.surfaces.get('picture');
      if (cloth) cloth.map = texture;
    }
    const cloth = this.cloth!;
    const context = cloth.texture.image.getContext('2d');
    if (!context) return;
    const px = cloth.texture.image.width / dungeon.width;
    const wipe = ({ x, y, w, h }: Omit<ArtPiece, 'src'>) => {
      context.fillStyle = '#b9ad90';
      context.fillRect(x * px, y * px, w * px, h * px);
      cloth.texture.needsUpdate = true;
    };
    const here = new Set<string>();
    for (const piece of art) {
      const { src, x, y, w, h } = piece;
      const place = [x, y, w, h].join();
      here.add(place);
      if (cloth.drawn.get(place) === src) continue;
      if (!cloth.drawn.has(place)) wipe(piece);
      cloth.drawn.set(place, src);
      openPicture(src).then(
        (image) => {
          // It may have been replaced while it was opening.
          if (this.cloth !== cloth || cloth.drawn.get(place) !== src) return;
          context.drawImage(image, x * px, y * px, w * px, h * px);
          cloth.texture.needsUpdate = true;
          this.wake();
        },
        () => undefined,
      );
    }
    for (const place of [...cloth.drawn.keys()]) {
      if (here.has(place)) continue;
      cloth.drawn.delete(place);
      const [x, y, w, h] = place.split(',').map(Number);
      wipe({ x, y, w, h });
    }
  }

  private pictureSurface(): MeshStandardMaterial {
    return kept(
      this.surfaces,
      'picture',
      () => new MeshStandardMaterial({ map: this.cloth?.texture, vertexColors: true, roughness: 1 }),
    );
  }

  // ------------------------------------------------------------- the land

  private buildLand(props: WorldProps) {
    const { dungeon, terrain = {}, elevation = {}, fog, gloom = {}, sprung = [] } = props;
    const { art } = props;
    const pictured = (x: number, y: number) =>
      !!art?.some((p) => x + 0.5 >= p.x && y + 0.5 >= p.y && x + 0.5 < p.x + p.w && y + 0.5 < p.y + p.h);
    const input = { dungeon, terrain, elevation, known: fog?.explored, pictured };
    const ground = layGround(input);
    this.ground = ground;
    for (const group of [this.land, ...this.whole, ...this.curbs]) empty(group);

    // Only the workshop is ever handed a hidden room to draw.
    const hidden = new Set<string>();
    for (const room of props.authoring ? dungeon.rooms.filter((r) => r.hidden) : []) {
      for (let x = room.x; x < room.x + room.w; x++) {
        for (let y = room.y; y < room.y + room.h; y++) hidden.add(`${x},${y}`);
      }
    }
    const shades = new Map<string, Color>();
    const shade = (key: string) =>
      kept(shades, key, () => {
        const tint = new Color(1, 1, 1);
        if (gloom[key]) tint.multiply(GLOOM[gloom[key]]);
        if ((fog && !fog.visible.has(key)) || hidden.has(key)) tint.multiply(KNOWN);
        return tint;
      });
    const stand = (group: Group, mesh: Mesh, casts = true) => {
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    for (const [surface, geometry] of meshGround(input, ground, shade)) {
      const mesh = new Mesh(geometry, surface === 'picture' ? this.pictureSurface() : this.surface(surface));
      mesh.userData.own = true;
      stand(this.land, mesh, surface !== 'water');
    }

    // Trees and the like: one instanced mesh a kind, however many there are.
    const things = { ...SCENERY, ...FURNITURE };
    for (const kind of Object.keys(things) as (keyof typeof things)[]) {
      const on = ground.cells.filter((at) => terrain[keyOf(at)] === kind);
      if (!on.length) continue;
      const mesh = new InstancedMesh(this.solid(kind, things[kind]!), this.painted(), on.length);
      on.forEach((at, i) => {
        // Turned and sized by where it stands, so a wood is not a parade.
        const wild = kind === 'tree' || kind === 'rock' || kind === 'rubble' || kind === 'bush';
        const luck = ((at.x * 73 + at.y * 151) % 97) / 97;
        const size = wild ? 0.88 + luck * 0.26 : 1;
        const turn = wild ? luck * Math.PI * 2 : (-facingFor(kind, at.x, at.y, terrain, ground) * Math.PI) / 2;
        mesh.setMatrixAt(
          i,
          new Matrix4().compose(
            new Vector3(at.x + 0.5, ground.floorAt(at), at.y + 0.5),
            new Quaternion().setFromAxisAngle(UP, turn),
            new Vector3(size, size, size),
          ),
        );
        mesh.setColorAt(i, shade(keyOf(at)));
      });
      stand(this.land, mesh);
      if (kind === 'brazier') this.kindle(on.filter((at) => !fog || fog.visible.has(keyOf(at))));
    }

    // A room's walls, with a door's width left out where there is a door.
    const doors = new Set(ground.doorways.map((d) => `${keyOf(d.at)}/${d.side}`));
    for (let side = 0; side < 4; side++) {
      const edges = ground.edges.filter((e) => e.side === side && !doors.has(`${keyOf(e.at)}/${side}`));
      if (!edges.length) continue;
      for (const [group, tall] of [[this.whole[side], EDGE_H], [this.curbs[side], CURB_H]] as const) {
        const box = this.solid(`edge${tall}`, () => edgeBox(tall));
        const mesh = new InstancedMesh(box, this.surface('wall'), edges.length);
        edges.forEach(({ at }, i) => {
          mesh.setMatrixAt(i, onEdge(ground, at, side));
          mesh.setColorAt(i, shade(keyOf(at)));
        });
        stand(group, mesh);
      }
    }
    for (const { at, side, locked } of ground.doorways) {
      const how = locked ? 'barred' : 'open';
      const mesh = new Mesh(this.solid(`door-${how}`, () => doorway(how)), this.painted(shade(keyOf(at))));
      mesh.applyMatrix4(onEdge(ground, at, side));
      stand(this.land, mesh);
    }

    // §219: walls and doors on the line between two squares.
    const lit = ({ beside }: Between) => shade(keyOf(beside.find((at) => !fog || fog.visible.has(keyOf(at))) ?? beside[0]));
    const { walls, gates } = ground.between;
    if (walls.length) {
      const mesh = new InstancedMesh(this.solid(`edge${LOW_H}`, () => edgeBox(LOW_H)), this.surface('wall'), walls.length);
      walls.forEach((wall, i) => {
        mesh.setMatrixAt(i, onLine(wall));
        mesh.setColorAt(i, lit(wall));
      });
      stand(this.land, mesh);
    }
    for (const gate of gates) {
      const how = gate.open ? 'open' : 'shut';
      const mesh = new Mesh(this.solid(`door-${how}`, () => doorway(how)), this.painted(lit(gate)));
      mesh.applyMatrix4(onLine(gate));
      stand(this.land, mesh);
    }

    for (const trap of dungeon.traps) {
      const key = keyOf(trap);
      const set = !sprung.includes(key);
      if ((set && !props.authoring) || (fog && !fog.explored.has(key))) continue;
      for (const turn of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new Mesh(this.solid('spring', () => new BoxGeometry(0.9, 0.04, 0.09)), this.flat(set ? 0xd98a2b : 0xb3261e, 1));
        bar.position.set(trap.x + 0.5, ground.floorAt(trap) + 0.03, trap.y + 0.5);
        bar.rotation.y = turn;
        this.land.add(bar);
      }
    }

    // §190: a way out, the plan's frame and arrow laid on the floor.
    for (const { at } of props.ways ?? []) {
      if (fog && !fog.explored.has(keyOf(at))) continue;
      const sign = new Group();
      const lay = (name: string, make: () => BufferGeometry, x: number, z: number, turn = 0) => {
        const mesh = new Mesh(this.solid(name, make), this.flat(WAY, 1));
        mesh.position.set(x, 0, z);
        mesh.rotation.y = turn;
        sign.add(mesh);
      };
      for (const side of [-0.42, 0.42]) {
        lay('waySide', () => new BoxGeometry(0.92, 0.05, 0.08), 0, side);
        lay('waySide', () => new BoxGeometry(0.92, 0.05, 0.08), side, 0, Math.PI / 2);
        lay('wayBarb', () => new BoxGeometry(0.32, 0.05, 0.09), 0.13, side / 4, (Math.sign(side) * Math.PI) / 4);
      }
      lay('wayShaft', () => new BoxGeometry(0.44, 0.05, 0.09), 0, 0);
      sign.position.set(at.x + 0.5, ground.floorAt(at) + 0.03, at.y + 0.5);
      this.land.add(sign);
    }
  }

  /** Fire in the braziers. The first few cast light; past that the glow is
      paint, because every light is paid for by every pixel. */
  private kindle(on: Square[]) {
    for (const at of on) {
      const fire = new Mesh(this.solid('flame', flame), this.glowing);
      fire.position.set(at.x + 0.5, this.ground!.floorAt(at), at.y + 0.5);
      this.land.add(fire);
    }
    for (const at of on.slice(0, 6)) {
      const light = new PointLight(0xff9a45, 5, 6, 1.5);
      light.position.set(at.x + 0.5, this.ground!.floorAt(at) + 1.2, at.y + 0.5);
      this.land.add(light);
    }
  }

  private lightUp({ dungeon, theme, weather }: WorldProps) {
    const over = isWeather(weather) ? SKIES[weather] : null;
    const indoors = dungeon.rooms.length > 0;
    const night = theme === 'dark';
    this.scene.background = new Color(night ? 0x0b0c13 : indoors ? 0x211c18 : (over?.sky ?? 0x9fb4bf));
    this.sky.color.set(night ? 0x93a6d6 : 0xfff3dc);
    this.sky.groundColor.set(night ? 0x262033 : 0x6d5d4a);
    this.sky.intensity = night ? 1 : 1.25;
    this.fill.intensity = night ? 0.25 : 0.35;
    this.sun.color.set(night ? 0xb9c9ff : 0xffe9c4);
    this.sun.intensity = (night ? 1.7 : 3) * (over?.sun ?? 1);
    this.lamp.intensity = night ? 14 : 0;

    // The sun's shadow hugs the board, so a small room gets a sharp shadow
    // instead of a sixty-square field's share of one.
    const xs = this.ground!.cells.map((c) => c.x);
    const ys = this.ground!.cells.map((c) => c.y);
    const [x0, x1] = xs.length ? [Math.min(...xs), Math.max(...xs) + 1] : [0, 1];
    const [y0, y1] = ys.length ? [Math.min(...ys), Math.max(...ys) + 1] : [0, 1];
    const reach = Math.hypot(x1 - x0, y1 - y0) / 2 + 2;
    this.sun.target.position.set((x0 + x1) / 2, 0, (y0 + y1) / 2);
    this.sun.position.set(-0.55, 1, 0.38).multiplyScalar(reach * 1.6).add(this.sun.target.position);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 0.5;
    cam.far = reach * 4;
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------- what is drawn over it

  private say(lines: LabelLine[], at: Vector3) {
    const sprite = label(lines);
    sprite.position.copy(at);
    this.words.push(sprite);
    this.scene.add(sprite);
  }

  private buildMarks(props: WorldProps) {
    const { reach = [], zones = [], cursor, sight = [], intents = [], ruler, arc, note, noteAt } = props;
    const ground = this.ground!;
    empty(this.marks);
    this.words.forEach(dropLabel);
    this.words = [];

    const wash = new Wash(ground);
    // Colour on ground nobody has found would draw the room it belongs to.
    const real = (squares: Square[]) => squares.filter((at) => ground.has(keyOf(at)));
    for (const { at, dash } of reach.filter((r) => ground.has(keyOf(r.at)))) wash.tile(at, dash ? DASH : REACH, 0.012);
    wash.rim(real(reach.map((r) => r.at)), tintOf(0xffd277, 0.9), 0.02);
    wash.rim(real(reach.filter((r) => !r.dash).map((r) => r.at)), tintOf(0x8fdcff, 0.95), 0.021);
    zones.forEach((zone, i) => {
      const [r, g, b, a] = ZONES[zone.tint % ZONES.length];
      const lift = 0.024 + i * 0.004;
      const squares = real(zone.squares);
      for (const at of squares) wash.tile(at, [r, g, b, zone.ghost ? a * 0.6 : a], lift, 0);
      wash.rim(squares, [r, g, b, zone.ghost ? 0.6 : 0.95], lift + 0.002);
    });
    if (cursor) {
      wash.tile(cursor, tintOf(0xfff3c4, 0.4), 0.06, 0);
      wash.rim([cursor], tintOf(0xfff3c4, 1), 0.062, 0.07);
    }
    this.marks.add(wash.build());

    const over = (at: Square, up = 0.75) => new Vector3(at.x + 0.5, ground.floorAt(at) + up, at.y + 0.5);
    for (const { from, to, visible } of sight) {
      this.beam(over(from), over(to), visible ? 0x59c46c : 0xd9503f, visible ? 0 : 0.35);
    }
    for (const { from, to, walk } of intents) {
      const up = walk ? 0.12 : 0.6;
      this.beam(over(from, up), over(to, up), walk ? 0xe08a4a : 0xe2331f, walk ? 0.3 : 0, 0.035);
    }
    const points = ruler?.points ?? [];
    for (let i = 1; i < points.length; i++) {
      this.beam(over(points[i - 1], 0.12), over(points[i], 0.12), 0xfff3d6, 0, 0.03);
    }
    if (arc) {
      const [from, to] = [over(arc.from), over(arc.to, 0.05)];
      const rise = 1 + from.distanceTo(to) * 0.28;
      let was = from;
      for (let i = 1; i <= 20; i++) {
        const t = i / 20;
        const next = from.clone().lerp(to, t);
        next.y += 4 * rise * t * (1 - t);
        this.beam(was, next, 0xffc04d, 0, 0.035);
        was = next;
      }
    }

    for (const zone of zones) {
      if (zone.label) this.say([{ text: zone.label, plate: 'rgba(24,18,14,0.78)', size: 0.86 }], over(zone.origin, 0.25));
    }
    if (note) {
      this.say(
        [{ text: note, colour: '#1c1510', plate: 'rgba(255,243,214,0.95)' }],
        noteAt ? over(noteAt, 0.9) : new Vector3(this.orbit.x, 0.9, this.orbit.z),
      );
    }
  }

  /** §227: the line under the hand, as it is drawn. */
  sketch(points: Point[] | null, tint: number) {
    empty(this.wet);
    if (points) this.draw(this.wet, points, tint);
  }

  /**
   * A line on the ground: a flat ribbon that climbs with it. Cut into short
   * runs, each laid at its own height, and a disc at each bend to round it.
   */
  private draw(into: Group, points: Point[], tint: number, dashed = false) {
    const { ground, props } = this;
    if (!ground || !props) return;
    const at: number[] = [];
    const { width, height } = props.dungeon;
    const rise = ({ x, y }: Point) =>
      ground.topAt(Math.min(width - 1, Math.floor(x)), Math.min(height - 1, Math.floor(y))) + 0.05;
    const dot = (p: Point) => {
      const y = rise(p);
      for (let i = 0; i < 8; i++) {
        const [a, b] = [(i * Math.PI) / 4, ((i + 1) * Math.PI) / 4];
        at.push(p.x, y, p.y, p.x + Math.cos(a) * INK_W, y, p.y + Math.sin(a) * INK_W);
        at.push(p.x + Math.cos(b) * INK_W, y, p.y + Math.sin(b) * INK_W);
      }
    };
    let run = 0;
    if (!dashed || points.length < 3) dot(points[0]);
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const long = Math.hypot(to.x - from.x, to.y - from.y);
      if (long) {
        const [sx, sy] = [((from.y - to.y) / long) * INK_W, ((to.x - from.x) / long) * INK_W];
        const parts = Math.ceil(long / 0.25);
        for (let p = 0; p < parts; p++, run += long / parts) {
          if (dashed && run % 1 > 0.55) continue;
          const [a, b] = [p, p + 1].map((n) => ({
            x: from.x + ((to.x - from.x) * n) / parts,
            y: from.y + ((to.y - from.y) * n) / parts,
          }));
          const [ya, yb] = [rise(a), rise(b)];
          at.push(a.x + sx, ya, a.y + sy, a.x - sx, ya, a.y - sy, b.x - sx, yb, b.y - sy);
          at.push(a.x + sx, ya, a.y + sy, b.x - sx, yb, b.y - sy, b.x + sx, yb, b.y + sy);
        }
      }
      if (!dashed) dot(to);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(at, 3));
    const colour = INKS[tint] ?? INKS[0];
    const mesh = new Mesh(
      geometry,
      kept(this.flats, colour, () => new MeshBasicMaterial({ color: colour, side: DoubleSide, toneMapped: false })),
    );
    mesh.userData.own = true;
    into.add(mesh);
  }

  /** A line through the air. `gap` cuts it into dashes of that length. */
  private beam(from: Vector3, to: Vector3, colour: number, gap = 0, thick = 0.028) {
    const along = to.clone().sub(from);
    const length = along.length();
    if (length < 1e-4) return;
    along.normalize();
    const turn = new Quaternion().setFromUnitVectors(UP, along);
    const dash = gap || length;
    for (let at = 0; at < length; at += dash * 1.7) {
      const run = Math.min(dash, length - at);
      const rod = new Mesh(this.solid('rod', () => new CylinderGeometry(1, 1, 1, 8)), this.flat(colour, 0.9));
      rod.quaternion.copy(turn);
      rod.position.copy(from).addScaledVector(along, at + run / 2);
      rod.scale.set(thick, run, thick);
      rod.renderOrder = 5;
      this.marks.add(rod);
    }
  }

  private placePings({ pings = [], still }: WorldProps, now: number) {
    const live = new Set(pings.map((p) => p.id));
    for (const id of [...this.pings.keys()]) if (!live.has(id)) this.dropPing(id);
    for (const { id, at, by } of pings) {
      if (this.pings.has(id)) continue;
      const root = new Group();
      root.position.set(at.x + 0.5, (this.ground?.floorAt(at) ?? 0) + 0.08, at.y + 0.5);
      const rings = [0.45, 0.8].map((size) => {
        const ring = new Mesh(
          this.solid('ping', () => new RingGeometry(0.84, 1, 40).rotateX(-Math.PI / 2)),
          // Its own, because each ring fades at its own moment.
          new MeshBasicMaterial({ color: 0xffd257, transparent: true, depthTest: false, toneMapped: false }),
        );
        ring.renderOrder = 12;
        ring.scale.setScalar(size);
        return ring;
      });
      const post = new Mesh(
        this.solid('post', () => new CylinderGeometry(0.02, 0.05, 2, 8).translate(0, 1, 0)),
        this.flat(0xffd257, 0.9),
      );
      const name = label([{ text: by, colour: '#1c1510', plate: 'rgba(255,210,87,0.95)', size: 0.9 }]);
      name.position.y = 2;
      root.add(...rings, post, name);
      this.scene.add(root);
      this.pings.set(id, { start: still ? -1 : now, root, rings, name });
    }
  }

  private dropPing(id: string) {
    const { root, rings, name } = this.pings.get(id)!;
    dropLabel(name);
    for (const ring of rings) ring.material.dispose();
    this.scene.remove(root);
    this.pings.delete(id);
  }

  // ----------------------------------------------------------- miniatures

  private picture(src: string): HTMLImageElement | null {
    const image = kept(this.pictures, src, () => {
      const made = new Image();
      made.onload = () => {
        for (const mini of this.minis.values()) if (mini.token.portrait === src) this.badge(mini);
        this.wake();
      };
      made.src = src;
      return made;
    });
    return image.complete && image.naturalWidth > 0 ? image : null;
  }

  /** The DM's own miniature for this one. A string that is not one leaves it as it was. */
  private model({ figure, beast }: Token): BufferGeometry | null {
    if (!figure) return null;
    const scale = beast?.scale ?? 1;
    const sizes = kept(this.models, figure, () => new Map<number, BufferGeometry | null>());
    return kept(sizes, scale, () => miniGeometry(figure, scale));
  }

  private standing(at: Square): Vec3 {
    return { x: at.x + 0.5, y: this.ground!.floorAt(at), z: at.y + 0.5 };
  }

  private placeMinis({ tokens = [], still }: WorldProps, now: number) {
    const live = new Set(tokens.map((t) => t.id));
    for (const id of [...this.minis.keys()]) if (!live.has(id)) this.dropMini(id);

    for (const token of tokens) {
      const had = this.minis.get(token.id);
      const mini = had ?? this.makeMini(token);
      const was = mini.home;
      const { seen } = mini;
      mini.token = token;
      mini.home = this.standing(token.at);
      const own = this.model(token);
      const body = own ?? (token.beast ? beastFigure(token.beast, token.beast.monsterId) : heroFigure(token.classId));
      if (mini.body.geometry !== body) this.fitMini(mini, body);
      this.fitSource(mini);

      // A miniature seen for the first time has no past to act out.
      if (had && !still) {
        if (token.walk && token.walk.seq !== seen.walk && token.walk.route.length > 1) {
          const path = token.walk.route.map((at) => this.standing(at));
          const span = Math.min(WALK_MAX_MS, (path.length - 1) * WALK_MS);
          mini.walk = { start: now, span, path, hop: !token.walk.slide };
        } else if (was.x !== mini.home.x || was.z !== mini.home.z) {
          const { x, y, z } = mini.root.position;
          mini.walk = { start: now, span: SLIDE_MS, path: [{ x, y, z }, mini.home], hop: false };
        }
        if (token.lunge && token.lunge.seq !== seen.lunge) {
          const { toward } = token.lunge;
          mini.lunge = { start: now, yaw: Math.atan2(toward.x - token.at.x, toward.y - token.at.y) };
        }
        if (token.flash && token.flash !== seen.flash) mini.flash = now;
        if (token.down && !seen.down) mini.fall = now;
      }
      if (had && token.float && token.float.seq !== seen.float) {
        if (mini.float) dropLabel(mini.float.sprite);
        const sprite = label([
          { text: token.float.text, colour: token.float.heal ? '#8ff0a0' : '#ff8d7a', size: 1.5 },
        ]);
        this.scene.add(sprite);
        mini.float = { sprite, start: now };
      }
      mini.seen = {
        flash: token.flash,
        lunge: token.lunge?.seq,
        walk: token.walk?.seq,
        float: token.float?.seq,
        down: token.down,
      };
      mini.yaw = turnTowards(mini.yaw, facingOf(token, tokens));

      const { material } = mini.body;
      // A cloak in somebody's file is often one sheet, drawn from both sides.
      const side = own ? DoubleSide : FrontSide;
      if (material.side !== side) {
        material.side = side;
        material.needsUpdate = true;
      }
      const faint = !!token.hiding;
      if (material.transparent !== faint) {
        material.transparent = faint;
        material.needsUpdate = true;
      }
      material.opacity = faint ? 0.45 : 1;
      material.color.setScalar(token.down ? 0.5 : 1);
      mini.base.material.color
        .set(token.kind === 'character' ? 0x2c6da3 : 0x9b2f25)
        .multiplyScalar(token.down ? 0.45 : 1);
      mini.ring.visible = !!token.active || !!token.targetable;
      mini.ring.material = this.flat(token.targetable ? 0xff4b33 : 0xffcf4a, 0.96);
      const { label: letters, odds, conditions, bloodied, down, kind, portrait } = token;
      // Compared apart: a picture is half a megabyte to spell out.
      const key = JSON.stringify([letters, odds, conditions, bloodied, down, kind]);
      if (key !== mini.badgeKey || portrait !== mini.badgeFace) {
        mini.badgeFace = portrait;
        mini.badgeKey = key;
        this.badge(mini);
      }
    }
    const used = new Set(tokens.map(sourceKey));
    for (const [id, source] of this.sources) {
      if (used.has(id)) continue;
      this.sources.delete(id);
      source.cancel.abort();
      source.asset?.dispose();
    }
  }

  private fitSource(mini: Mini) {
    const { miniSource, down, hiding, beast } = mini.token;
    const preset = defaultFor(mini.token);
    const id = miniSource ?? preset?.url;
    const scale = beast?.scale ?? 1;
    const look = id && `${id}:${+!!down}:${+!!hiding}:${scale}`;
    if (look === mini.sourceLook) return;
    mini.source?.dispose();
    mini.source = undefined;
    mini.sourceLook = undefined;
    mini.body.material.visible = true;
    mini.tall = figureHeight(mini.body.geometry) + BASE_H;
    if (!id) return;
    let source = this.sources.get(id);
    if (!source) {
      const pending: CachedSource = { cancel: new AbortController() };
      this.sources.set(id, pending);
      void import('../miniFile').then(async ({ loadDefaultMini, loadSourceModel, placeSourceModel }) => {
        if (this.sources.get(id) !== pending) return;
        const asset = preset ? await loadDefaultMini(preset, pending.cancel.signal) : await loadSourceModel(id);
        if (!asset) return;
        if (this.sources.get(id) !== pending) {
          asset.dispose();
          return;
        }
        pending.asset = asset;
        pending.place = placeSourceModel;
        for (const mini of this.minis.values()) {
          if (sourceKey(mini.token) === id) this.fitSource(mini);
        }
        this.wake();
      }).catch(() => {}); // The board already has a figure to show if this model cannot be drawn.
      source = pending;
    }
    if (!source.asset || !source.place) return;
    mini.source = source.place(source.asset, scale, down, hiding);
    mini.sourceLook = look;
    mini.body.add(mini.source.scene);
    mini.body.material.visible = false;
    mini.tall = mini.source.tall + BASE_H;
  }

  private makeMini(token: Token): Mini {
    const body = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
    const base = new Mesh(
      this.solid('disc', () => new CylinderGeometry(1, 1.08, BASE_H, 32).translate(0, BASE_H / 2, 0)),
      new MeshStandardMaterial({ roughness: 0.5, metalness: 0.15 }),
    );
    const ring = new Mesh(
      this.solid('ring', () => new TorusGeometry(1.17, 0.075, 8, 40).rotateX(Math.PI / 2)),
      this.flat(0xffcf4a, 0.96),
    );
    body.castShadow = base.castShadow = true;
    body.receiveShadow = base.receiveShadow = true;
    ring.position.y = 0.05;
    const root = new Group();
    root.add(body, base, ring);
    this.scene.add(root);
    const mini: Mini = {
      token, root, body, base, ring, badge: null, badgeKey: '', float: null, radius: 0.4, tall: 1,
      home: this.standing(token.at), yaw: 0, walk: null, lunge: null, flash: null, fall: null, seen: {},
    };
    this.minis.set(token.id, mini);
    return mini;
  }

  private fitMini(mini: Mini, body: BufferGeometry) {
    mini.body.geometry = body;
    mini.radius = 0.4 * Math.max(0.7, mini.token.beast?.scale ?? 1);
    mini.tall = figureHeight(body) + BASE_H;
    mini.base.scale.set(mini.radius, 1, mini.radius);
    mini.ring.scale.set(mini.radius, 1, mini.radius);
  }

  private badge(mini: Mini) {
    if (mini.badge) dropLabel(mini.badge);
    const { token } = mini;
    const face = token.portrait ? this.picture(token.portrait) : null;
    const lines: LabelLine[] = [];
    if (token.odds) lines.push({ text: token.odds, colour: '#ffe08a', size: 1.35 });
    if (token.conditions?.length) {
      const text = token.conditions.map((c) => c.short).join(' ');
      lines.push({ text, colour: '#1c1510', plate: 'rgba(240,206,120,0.95)', size: 0.72 });
    }
    lines.push({
      text: token.down ? `✕ ${token.label}` : token.label,
      plate: token.down ? 'rgba(60,20,16,0.9)' : 'rgba(22,18,16,0.82)',
      edge: token.bloodied ? '#ff6a55' : token.kind === 'character' ? '#8cc6f2' : '#e59a8e',
      ...(face ? { picture: face } : {}),
    });
    mini.badge = label(lines);
    mini.root.add(mini.badge);
  }

  private dropMini(id: string) {
    const mini = this.minis.get(id)!;
    if (mini.badge) dropLabel(mini.badge);
    if (mini.float) dropLabel(mini.float.sprite);
    mini.source?.dispose();
    mini.body.material.dispose();
    mini.base.material.dispose();
    this.scene.remove(mini.root);
    this.minis.delete(id);
  }

  /** Pose one miniature for this instant. True while it is still going. */
  private pose(mini: Mini, now: number, perPixel: number): boolean {
    const { token, root, body } = mini;
    let moving = false;
    let { x, y, z } = mini.home;
    let yaw = mini.yaw;

    if (mini.walk) {
      const { start, span, path, hop } = mini.walk;
      const t = (now - start) / span;
      if (t >= 1) mini.walk = null;
      else {
        moving = true;
        const along = Math.max(0, t) * (path.length - 1);
        const leg = Math.min(Math.floor(along), path.length - 2);
        const f = along - leg;
        const [a, b] = [path[leg], path[leg + 1]];
        x = a.x + (b.x - a.x) * f;
        y = a.y + (b.y - a.y) * f;
        z = a.z + (b.z - a.z) * f;
        if (hop) {
          y += Math.sin(f * Math.PI) * 0.16;
          yaw = Math.atan2(b.x - a.x, b.z - a.z);
        }
      }
    }
    if (mini.lunge) {
      const t = (now - mini.lunge.start) / LUNGE_MS;
      if (t >= 1) mini.lunge = null;
      else {
        moving = true;
        yaw = mini.lunge.yaw;
        const out = Math.sin(t * Math.PI) * 0.45;
        x += Math.sin(yaw) * out;
        z += Math.cos(yaw) * out;
      }
    }
    const { emissive } = body.material;
    emissive.setRGB(0, 0, 0);
    if (mini.flash !== null) {
      const t = (now - mini.flash) / FLASH_MS;
      if (t >= 1) mini.flash = null;
      else {
        moving = true;
        emissive.setRGB(0.9 * (1 - t), 0.06 * (1 - t), 0);
        x += Math.sin(t * 34) * 0.07 * (1 - t);
      }
    }
    // Knocked down: over it goes, onto its back, across its own disc.
    let tip = token.down ? 1 : 0;
    if (mini.fall !== null) {
      const t = (now - mini.fall) / FALL_MS;
      if (t >= 1 || !token.down) mini.fall = null;
      else {
        moving = true;
        tip = t * t;
      }
    }
    root.position.set(x, y, z);
    body.rotation.set((-tip * Math.PI) / 2, yaw, 0, 'YXZ');
    body.position.set(
      Math.sin(yaw) * tip * mini.tall * 0.45,
      BASE_H + tip * 0.16 * (token.beast?.scale ?? 1),
      Math.cos(yaw) * tip * mini.tall * 0.45,
    );
    body.scale.y = token.stance === 'sneak' ? 0.8 : 1;

    if (mini.badge) {
      // About 24 pixels a line up close, shrinking with the board far off.
      fitLabel(mini.badge, Math.max(11 * perPixel, Math.min(24 * perPixel, 0.62)));
      mini.badge.position.y = (token.down ? 0.55 : mini.tall) + 0.1;
    }
    if (mini.float) {
      const t = (now - mini.float.start) / FLOAT_MS;
      if (t >= 1) {
        dropLabel(mini.float.sprite);
        mini.float = null;
      } else {
        moving = true;
        const rise = this.props?.still ? 0.5 : t * (2 - t);
        fitLabel(mini.float.sprite, Math.max(0.4, 24 * perPixel));
        mini.float.sprite.position.set(x, y + mini.tall + 0.5 + rise * 0.8, z);
        mini.float.sprite.material.opacity = Math.min(1, (1 - t) / 0.3);
      }
    }
    if (token.active) this.lamp.position.set(x, y + 2.1, z);
    return moving;
  }

  // -------------------------------------------------------------- drawing

  frame(now: number): boolean {
    const perPixel = squaresPerPixel(this.orbit, this.high);
    let moving = false;
    let lit = false;
    let stood = '';
    for (const mini of this.minis.values()) {
      moving = this.pose(mini, now, perPixel) || moving;
      lit ||= !!mini.token.active;
      const { position: at } = mini.root;
      const { geometry, rotation, scale } = mini.body;
      stood += `${geometry.id},${at.x},${at.y},${at.z},${rotation.x},${rotation.y},${scale.y},${mini.radius};`;
    }
    // §225: the shadows are drawn again only when something casting one moved.
    if (this.changed('stood', stood)) this.renderer.shadowMap.needsUpdate = true;
    this.lamp.visible = lit;
    for (const sprite of this.words) fitLabel(sprite, Math.min(24 * perPixel, 1.1));
    for (const { start, rings, name } of this.pings.values()) {
      fitLabel(name, 24 * perPixel);
      if (start < 0) continue;
      moving = true;
      rings.forEach((ring, i) => {
        const t = ((now - start) / PING_MS + i * 0.5) % 1;
        ring.scale.setScalar(0.3 + t * 1.5);
        ring.material.opacity = 1 - t;
      });
    }
    /*
      §229: rain is always moving, and a phone that drew it at every chance
      would be warm by the second round. When nothing else moves it gets half
      the frames.
    */
    const falls = this.air.falling && !this.props?.still;
    if (falls && !moving && !this.drawn.busy && now - this.drawn.at < BEAT) return true;
    if (falls) this.air.tick(now);
    this.renderer.render(this.scene, this.camera);
    moving = this.tray.frame(this.renderer, this.camera, now) || moving;
    this.drawn = { at: now, busy: moving };
    return moving || falls;
  }

  destroy() {
    for (const id of [...this.minis.keys()]) this.dropMini(id);
    for (const { asset, cancel } of this.sources.values()) {
      cancel.abort();
      asset?.dispose();
    }
    this.sources.clear();
    for (const id of [...this.pings.keys()]) this.dropPing(id);
    this.tray.destroy();
    this.air.clear();
    for (const group of [this.land, ...this.whole, ...this.curbs, this.marks, this.ink, this.wet]) empty(group);
    this.words.forEach(dropLabel);
    for (const material of this.surfaces.values()) {
      material.map?.dispose();
      material.dispose();
    }
    for (const material of this.flats.values()) material.dispose();
    this.cloth?.texture.dispose();
    this.cloth = null;
    this.glowing.dispose();
    for (const geometry of this.solids.values()) geometry.dispose();
    for (const sizes of this.models.values()) for (const geometry of sizes.values()) geometry?.dispose();
    this.renderer.dispose();
  }
}

function kept<K, V>(from: Map<K, V>, key: K, make: () => V): V {
  const had = from.get(key);
  if (had !== undefined) return had;
  const made = make();
  from.set(key, made);
  return made;
}

/** Take everything out, freeing what was built for this group alone. */
function empty(group: Object3D) {
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof InstancedMesh) child.dispose();
    else if (child instanceof Mesh && child.userData.own) child.geometry.dispose();
  }
}

/** From "standing on the north edge of a square" to the edge asked for. */
function onEdge(ground: Ground, at: Square, side: number): Matrix4 {
  const { dx, dy } = SIDES[side];
  const out = 0.5 + EDGE_W / 2;
  return new Matrix4()
    .makeRotationY((-side * Math.PI) / 2)
    .setPosition(at.x + 0.5 + dx * out, ground.floorAt(at), at.y + 0.5 + dy * out);
}

/** The same for a wall between two squares, which stands on the line itself. */
const onLine = ({ x, y, floor, level }: Between): Matrix4 =>
  new Matrix4().makeRotationY(level ? 0 : Math.PI / 2).setPosition(x, floor, y);

/** A stretch of wall one square long, its bricks as large as the ground's. */
function edgeBox(tall: number): BufferGeometry {
  const box = new BoxGeometry(1 + EDGE_W * 2, tall, EDGE_W).translate(0, tall / 2, 0).toNonIndexed();
  const at = box.getAttribute('position');
  const n = box.getAttribute('normal');
  const uv = box.getAttribute('uv');
  for (let i = 0; i < at.count; i++) {
    const across = Math.abs(n.getX(i)) > 0.5 ? at.getZ(i) : at.getX(i);
    const up = Math.abs(n.getY(i)) > 0.5 ? at.getZ(i) : at.getY(i);
    uv.setXY(i, across / 4, up / 4);
  }
  box.setAttribute('color', new Float32BufferAttribute(new Float32Array(at.count * 3).fill(1), 3));
  return box;
}

const washed = new MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
  toneMapped: false,
});

/** Colour laid over squares, all of it one mesh. */
class Wash {
  private at: number[] = [];
  private colour: number[] = [];
  private ground: Ground;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  private rect(x0: number, z0: number, x1: number, z1: number, y: number, tint: Tint) {
    this.at.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0);
    for (let i = 0; i < 6; i++) this.colour.push(...tint);
  }

  tile({ x, y }: Square, tint: Tint, lift: number, inset = 0.05) {
    const h = this.ground.topAt(x, y) + lift;
    this.rect(x + inset, y + inset, x + 1 - inset, y + 1 - inset, h, tint);
  }

  /** The line round a set of squares: exactly this far, and no further. */
  rim(squares: Square[], tint: Tint, lift: number, w = 0.055) {
    const set = new Set(squares.map(keyOf));
    for (const { x, y } of squares) {
      const h = this.ground.topAt(x, y) + lift;
      if (!set.has(`${x},${y - 1}`)) this.rect(x, y, x + 1, y + w, h, tint);
      if (!set.has(`${x},${y + 1}`)) this.rect(x, y + 1 - w, x + 1, y + 1, h, tint);
      if (!set.has(`${x - 1},${y}`)) this.rect(x, y, x + w, y + 1, h, tint);
      if (!set.has(`${x + 1},${y}`)) this.rect(x + 1 - w, y, x + 1, y + 1, h, tint);
    }
  }

  build(): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.at, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colour, 4));
    const mesh = new Mesh(geometry, washed);
    mesh.userData.own = true;
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    return mesh;
  }
}
