import { BufferGeometry, Color, Float32BufferAttribute, Group, LineSegments, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3, Vector4 } from 'three';
import type { Bounds, Orbit } from '../engine/orbit';
import type { Weather } from '../weather';

/**
 * §229: rain, snow, ash and mist over the 3D board.
 *
 * Every drop is worked out on the graphics card from where it began and what
 * time it is, so a frame of a downpour sends it two numbers. The drops fill a
 * box round whatever is being looked at. The box moves with the eye and the
 * drops do not: one that leaves by a side comes back in at the other.
 *
 * It falls only over ground the board was given. On a player's board that is
 * the ground they know, so the edge of the rain gives nothing away.
 */

/** How the light changes: the sun's share, and the sky by day. */
export const SKIES: Record<Weather, { sun: number; sky: number }> = {
  rain: { sun: 0.45, sky: 0x66747d },
  snow: { sun: 0.75, sky: 0xaab6c0 },
  mist: { sun: 0.55, sky: 0x8d9799 },
  ash: { sun: 0.5, sky: 0x6b625c },
};

interface Fall {
  count: number;
  /** Squares a second. */
  speed: number;
  /** Squares to the east for each one down. */
  lean: number;
  /** How far it wanders to the side. Nought is a streak. */
  sway: number;
  /** Across, in squares, for what is a flake. */
  wide: number;
  day: number;
  night: number;
  alpha: number;
}

const FALLS: Partial<Record<Weather, Fall>> = {
  rain: { count: 4000, speed: 15, lean: 0.14, sway: 0, wide: 0, day: 0xe4eef5, night: 0x9fb4d8, alpha: 0.5 },
  snow: { count: 6000, speed: 1.3, lean: 0.25, sway: 0.35, wide: 0.05, day: 0xffffff, night: 0xd3def5, alpha: 0.95 },
  ash: { count: 3000, speed: 0.7, lean: 0.5, sway: 0.5, wide: 0.05, day: 0x1f1c1a, night: 0xb8aea8, alpha: 0.85 },
};

/** How high up it starts. */
const TALL = 10;
/** Seconds before the clock starts again, so its fractions stay fine. */
const LOOP = 600;
/** Weather by itself is drawn this often and no more, in milliseconds. */
export const BEAT = 30;

const EDGE = /* glsl */ `
  uniform vec4 on;
  float inside(vec2 p) {
    vec2 out_ = max(on.xy - p, p - on.zw);
    return 1.0 - smoothstep(0.0, 1.5, max(out_.x, out_.y));
  }
`;

const FALLING = /* glsl */ `
  attribute float tail;
  uniform float time, box, speed, lean, sway, wide, streak, scale;
  uniform vec3 about;
  varying float shown;
  varying float spark;
  ${EDGE}
  void main() {
    float own = fract(position.x * 91.7 + position.z * 37.3);
    float y = ${TALL.toFixed(1)} * fract(position.y - time * speed * (0.8 + own * 0.4) / ${TALL.toFixed(1)});
    vec2 p = about.xz + mod(position.xz * box - about.xz, box) - box * 0.5;
    p.x += lean * (${TALL.toFixed(1)} - y);
    p += sway * vec2(sin(time * (0.7 + own) + own * 40.0), cos(time * (0.5 + own) + own * 70.0));
    shown = inside(p) * smoothstep(0.0, 1.5, ${TALL.toFixed(1)} - y);
    spark = own;
    y += tail * streak;
    p.x -= tail * streak * lean;
    vec4 seen = viewMatrix * vec4(p.x, about.y + y, p.y, 1.0);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = clamp((wide + streak * 0.16) * (0.6 + own * 0.8) * scale / -seen.z, 1.5, 18.0);
  }
`;

const DROP = /* glsl */ `
  uniform vec3 tint;
  uniform float alpha, wide, embers;
  varying float shown;
  varying float spark;
  void main() {
    float a = alpha * shown;
    if (wide > 0.0) a *= 1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5));
    if (a < 0.01) discard;
    gl_FragColor = vec4(spark < embers ? vec3(1.0, 0.5, 0.16) : tint, a);
  }
`;

const LAID = /* glsl */ `
  varying vec2 spot;
  void main() {
    vec4 at = modelMatrix * vec4(position, 1.0);
    spot = at.xz;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

const DRIFT = /* glsl */ `
  uniform vec3 tint;
  uniform float time, alpha, layer;
  varying vec2 spot;
  ${EDGE}
  float luck(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
  float cloud(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(luck(i), luck(i + vec2(1, 0)), f.x), mix(luck(i + vec2(0, 1)), luck(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = spot * 0.22 + vec2(time * (0.05 + layer * 0.03), layer * 17.0 + time * 0.02);
    float thick = cloud(p) * 0.6 + cloud(p * 2.3 - time * 0.04) * 0.28 + cloud(p * 5.1) * 0.12;
    float a = alpha * smoothstep(0.3, 0.75, thick) * inside(spot);
    if (a < 0.01) discard;
    gl_FragColor = vec4(tint, a);
  }
`;

/** How wide a box of drops fills the view from this far off. */
export const boxFor = (dist: number): number => Math.max(16, dist * 1.8);

export class Sky {
  readonly group = new Group();
  private parts: (LineSegments | Points | Mesh)[] = [];
  /** Shared by every part: one write reaches them all. */
  private uniforms = {
    time: { value: 0 },
    about: { value: new Vector3() },
    box: { value: 16 },
    streak: { value: 0 },
    scale: { value: 1 },
    on: { value: new Vector4() },
  };

  get falling(): boolean {
    return this.parts.length > 0;
  }

  /** Start one, or stop. */
  set(weather: Weather | null, night: boolean) {
    this.clear();
    if (!weather) return;
    const fall = FALLS[weather];
    if (fall) this.add(this.drops(fall, night, weather === 'ash' ? 0.2 : 0));
    else for (const layer of [0, 1, 2]) this.add(this.sheet(layer, night));
  }

  /** The ground it falls on, and how high that mostly is. */
  over({ x0, y0, x1, y1 }: Bounds, floor: number) {
    this.uniforms.on.value.set(x0, y0, x1, y1);
    this.uniforms.about.value.y = floor;
    this.spread();
  }

  look({ x, z, dist }: Orbit, scale: number) {
    this.uniforms.about.value.setX(x).setZ(z);
    this.uniforms.box.value = boxFor(dist);
    // A streak or a flake at its true size would be nothing from across the room.
    this.uniforms.streak.value = 0.35 + dist * 0.012;
    this.uniforms.scale.value = scale;
  }

  tick(now: number) {
    this.uniforms.time.value = (now / 1000) % LOOP;
  }

  clear() {
    for (const part of this.parts) {
      this.group.remove(part);
      part.geometry.dispose();
      (part.material as ShaderMaterial).dispose();
    }
    this.parts = [];
  }

  private add(part: LineSegments | Points | Mesh) {
    // The card moves it, so three cannot know where it is.
    part.frustumCulled = false;
    part.renderOrder = 5;
    this.parts.push(part);
    this.group.add(part);
    this.spread();
  }

  /** The mist lies over the whole of the ground and a little past it. */
  private spread() {
    const { x: x0, y: y0, z: x1, w: y1 } = this.uniforms.on.value;
    for (const part of this.parts) {
      const layer = part.userData.layer as number | undefined;
      if (layer === undefined) continue;
      part.position.set((x0 + x1) / 2, this.uniforms.about.value.y + 0.3 + layer * 0.45, (y0 + y1) / 2);
      part.scale.set(x1 - x0 + 3, 1, y1 - y0 + 3);
    }
  }

  private drops({ count, day, night: dark, alpha, speed, lean, sway, wide }: Fall, night: boolean, embers: number) {
    const ends = wide ? 1 : 2;
    const from = new Float32Array(count * ends * 3);
    const tail = new Float32Array(count * ends);
    for (let i = 0; i < count; i++) {
      const at = [Math.random(), Math.random(), Math.random()];
      for (let end = 0; end < ends; end++) {
        from.set(at, (i * ends + end) * 3);
        tail[i * ends + end] = end;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(from, 3));
    geometry.setAttribute('tail', new Float32BufferAttribute(tail, 1));
    const material = this.painted(FALLING, DROP, night ? dark : day, { alpha, speed, lean, sway, wide, embers });
    return wide ? new Points(geometry, material) : new LineSegments(geometry, material);
  }

  private sheet(layer: number, night: boolean) {
    const sheet = new Mesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      this.painted(LAID, DRIFT, night ? 0x7c89a6 : 0xe6ebec, { alpha: 0.28, layer }),
    );
    sheet.userData.layer = layer;
    return sheet;
  }

  private painted(vertexShader: string, fragmentShader: string, tint: number, own: Record<string, number>): ShaderMaterial {
    // The shaders write what the screen shows, so the colour is not made linear.
    const c = new Color().setHex(tint, '');
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...this.uniforms,
        tint: { value: c },
        ...Object.fromEntries(Object.entries(own).map(([name, value]) => [name, { value }])),
      },
    });
  }
}
