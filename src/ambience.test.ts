// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOODS, createAmbience, readSoundPrefs, writeSoundPrefs } from './ambience';
import { resetForTests, webStorageAdapter, write } from './persist';

/** §172. Enough of WebAudio to build every mood and count what was started. */
function fakeAudio() {
  const made = { started: 0, stopped: 0, closed: false };
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  });
  const node = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: param(),
    frequency: param(),
    Q: param(),
    delayTime: param(),
    start: () => void (made.started += 1),
    stop: () => void (made.stopped += 1),
  });
  class Ctx {
    currentTime = 0;
    sampleRate = 100;
    destination = node();
    createGain = node;
    createBiquadFilter = node;
    createOscillator = node;
    createBufferSource = node;
    createDelay = node;
    createBuffer = (_channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    });
    resume = () => Promise.resolve();
    close = () => {
      made.closed = true;
      return Promise.resolve();
    };
  }
  return { made, Ctx };
}

describe('the sound of the place', () => {
  beforeEach(() => {
    localStorage.clear();
    resetForTests(webStorageAdapter(localStorage));
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is off until this device says otherwise, and remembers', () => {
    expect(readSoundPrefs()).toEqual({ on: false, volume: 0.5 });
    writeSoundPrefs({ on: true, volume: 0.2 });
    expect(readSoundPrefs()).toEqual({ on: true, volume: 0.2 });
    write('dnd-forge:sound:v1', '{"on":"yes","volume":40}');
    expect(readSoundPrefs()).toEqual({ on: false, volume: 1 });
    write('dnd-forge:sound:v1', 'not json');
    expect(readSoundPrefs()).toEqual({ on: false, volume: 0.5 });
  });

  it('builds every mood, and stops what it started', () => {
    const { made, Ctx } = fakeAudio();
    vi.stubGlobal('AudioContext', Ctx);
    const sound = createAmbience(0.5)!;
    for (const mood of MOODS) {
      const before = made.started;
      sound.play(mood.id);
      vi.advanceTimersByTime(2000);
      if (mood.id !== 'none') expect(made.started, mood.id).toBeGreaterThan(before);
    }
    sound.play('none');
    expect(made.stopped).toBeGreaterThan(0);
    sound.close();
    expect(made.closed).toBe(true);
    // No mood's clock is left running.
    vi.advanceTimersByTime(2000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does without where there is no WebAudio', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(createAmbience(1)).toBeNull();
  });
});
