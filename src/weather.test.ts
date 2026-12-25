import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import type { ShaderMaterial } from 'three';
import { SKIES, Sky, boxFor } from './board3d/weather';
import { DIST_MAX, DIST_MIN } from './engine/orbit';
import { WEATHERS, isWeather } from './weather';

const partsOf = (sky: Sky) => sky.group.children as unknown as { material: ShaderMaterial; scale: { x: number; z: number }; position: { x: number; y: number; z: number } }[];

describe('§229: weather', () => {
  it('draws every kind the DM can pick, and knows no other', () => {
    for (const { id } of WEATHERS) {
      const sky = new Sky();
      sky.set(id, false);
      expect(sky.falling, id).toBe(true);
      expect(SKIES[id].sun).toBeLessThan(1);
    }
    for (const odd of ['hail', '', 'constructor', undefined, { id: 'rain' }]) expect(isWeather(odd)).toBe(false);
  });

  it('stops, and leaves nothing behind', () => {
    const sky = new Sky();
    sky.set('mist', true);
    sky.set('rain', true);
    expect(sky.group.children).toHaveLength(1);
    sky.set(null, true);
    expect(sky.falling).toBe(false);
    expect(sky.group.children).toHaveLength(0);
  });

  it('covers the ground it was given, whichever came first', () => {
    const on = { x0: 4, y0: 6, x1: 24, y1: 16 };
    for (const first of [true, false]) {
      const sky = new Sky();
      if (first) sky.over(on, 1);
      sky.set('mist', false);
      if (!first) sky.over(on, 1);
      const [sheet] = partsOf(sky);
      expect(sheet.position).toMatchObject({ x: 14, y: 1.3, z: 11 });
      expect(sheet.scale.x).toBeGreaterThan(20);
      expect(sheet.scale.z).toBeGreaterThan(10);
      expect(sheet.material.uniforms.on.value).toMatchObject({ x: 4, y: 6, z: 24, w: 16 });
    }
  });

  it('gives every part the one clock, and keeps the clock small', () => {
    const sky = new Sky();
    sky.set('mist', false);
    sky.tick(3_601_000);
    for (const { material } of partsOf(sky)) expect(material.uniforms.time.value).toBeCloseTo(1);
  });

  it('writes a colour as the screen shows it', () => {
    const sky = new Sky();
    sky.set('snow', true);
    const { tint } = partsOf(sky)[0].material.uniforms;
    expect((tint.value as Color).r).toBeCloseTo(0xd3 / 255);
  });

  it('fills the view from close to and from far off', () => {
    for (const dist of [DIST_MIN, 30, DIST_MAX]) {
      expect(boxFor(dist)).toBeGreaterThan(dist * Math.tan((38 * Math.PI) / 360) * 2 * 1.6);
    }
  });
});
