import { read, write } from './persist';

/**
 * §172: the sound of the place, made in code.
 *
 * No files and no network: filtered noise for wind, rain and fire, a few
 * oscillators for drips, birds, clinks and drums. The DM picks the mood and it
 * travels as one word; every device that has turned sound on builds it here.
 */

export const MOODS = [
  { id: 'none', label: 'Silence' },
  { id: 'tavern', label: 'Tavern' },
  { id: 'drips', label: 'Dungeon drips' },
  { id: 'forest', label: 'Forest' },
  { id: 'rain', label: 'Rain' },
  { id: 'drums', label: 'Battle drums' },
  { id: 'fire', label: 'Fire' },
] as const;

export type Mood = (typeof MOODS)[number]['id'];

export const isMood = (v: unknown): v is Mood => MOODS.some((m) => m.id === v);

export const moodName = (mood: Mood): string => MOODS.find((m) => m.id === mood)!.label;

// --------------------------------------------------------- this device's say

export interface SoundPrefs {
  on: boolean;
  /** 0 to 1. */
  volume: number;
}

const KEY = 'dnd-forge:sound:v1';

/** Off until somebody on this device says otherwise. */
export function readSoundPrefs(): SoundPrefs {
  try {
    const raw = JSON.parse(read(KEY) ?? '{}') as Partial<SoundPrefs> | null;
    const volume = Number(raw?.volume ?? 0.5);
    return {
      on: raw?.on === true,
      volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.5,
    };
  } catch {
    return { on: false, volume: 0.5 };
  }
}

export const writeSoundPrefs = (prefs: SoundPrefs): void => write(KEY, JSON.stringify(prefs));

// ------------------------------------------------------------------ the synth

export interface Ambience {
  play(mood: Mood): void;
  volume(level: number): void;
  close(): void;
}

/** One mood while it plays. */
interface Voice {
  ctx: AudioContext;
  out: GainNode;
  noise: AudioBuffer;
  sources: AudioScheduledSourceNode[];
  timers: ReturnType<typeof setInterval>[];
}

const between = (low: number, high: number) => low + Math.random() * (high - low);

function gainAt(voice: Voice, level: number, into: AudioNode = voice.out): GainNode {
  const gain = voice.ctx.createGain();
  gain.gain.value = level;
  gain.connect(into);
  return gain;
}

function filterAt(voice: Voice, type: BiquadFilterType, frequency: number, into: AudioNode, q = 0.7) {
  const filter = voice.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  filter.connect(into);
  return filter;
}

/** A looping bed of noise through one filter or two. */
function bed(voice: Voice, filters: [BiquadFilterType, number, number?][], level: number): GainNode {
  const gain = gainAt(voice, level);
  let into: AudioNode = gain;
  for (const [type, frequency, q] of [...filters].reverse()) {
    into = filterAt(voice, type, frequency, into, q);
  }
  const source = voice.ctx.createBufferSource();
  source.buffer = voice.noise;
  source.loop = true;
  source.connect(into);
  source.start(voice.ctx.currentTime, between(0, 1.5));
  voice.sources.push(source);
  return gain;
}

/** A slow wobble on a level or a pitch. */
function sway(voice: Voice, target: AudioParam, rate: number, depth: number): void {
  const lfo = voice.ctx.createOscillator();
  lfo.frequency.value = rate;
  const amount = voice.ctx.createGain();
  amount.gain.value = depth;
  lfo.connect(amount);
  amount.connect(target);
  lfo.start();
  voice.sources.push(lfo);
}

/** A struck or chirped tone: a quick rise, an exponential fall. */
function tone(
  voice: Voice,
  at: number,
  { from, to = from, length, level, type = 'sine', into }: {
    from: number;
    to?: number;
    length: number;
    level: number;
    type?: OscillatorType;
    into?: AudioNode;
  },
): void {
  const osc = voice.ctx.createOscillator();
  const gain = voice.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.01, length / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain);
  gain.connect(into ?? voice.out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

/** A short puff of noise: a crackle, a stick on a skin. */
function burst(voice: Voice, at: number, frequency: number, length: number, level: number): void {
  const source = voice.ctx.createBufferSource();
  source.buffer = voice.noise;
  const gain = voice.ctx.createGain();
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(voice.out);
  source.connect(filterAt(voice, 'bandpass', frequency, gain, 1.2));
  source.start(at, between(0, 1.5), length);
}

/**
 * Call `make` for events a little way ahead of the clock, spaced by what it
 * returns. Looking ahead is what keeps them in time when a hidden tab is only
 * woken once a second.
 */
function every(voice: Voice, make: (at: number) => number): void {
  let next = voice.ctx.currentTime + 0.1;
  const fill = () => {
    next = Math.max(next, voice.ctx.currentTime);
    while (next < voice.ctx.currentTime + 1.5) next += make(next);
  };
  fill();
  voice.timers.push(setInterval(fill, 250));
}

const BUILD: Record<Exclude<Mood, 'none'>, (voice: Voice) => void> = {
  rain(v) {
    bed(v, [['highpass', 500], ['lowpass', 5500]], 0.3);
    bed(v, [['lowpass', 350]], 0.35);
    every(v, (at) => {
      tone(v, at, { from: between(1200, 3200), to: between(600, 1200), length: 0.04, level: between(0.02, 0.08) });
      return between(0.02, 0.18);
    });
  },
  fire(v) {
    const roar = bed(v, [['lowpass', 320]], 0.7);
    sway(v, roar.gain, 0.23, 0.2);
    bed(v, [['bandpass', 900, 0.6]], 0.05);
    every(v, (at) => {
      burst(v, at, between(1500, 6000), between(0.008, 0.05), between(0.15, 0.7));
      return between(0.03, 0.35);
    });
  },
  drips(v) {
    bed(v, [['lowpass', 130]], 0.5);
    // A cave: each drip comes back a few times, quieter.
    const echo = v.ctx.createDelay(1);
    echo.delayTime.value = 0.33;
    const back = gainAt(v, 0.42, echo);
    echo.connect(filterAt(v, 'lowpass', 2200, back));
    echo.connect(v.out);
    const wet = gainAt(v, 1);
    wet.connect(echo);
    every(v, (at) => {
      const pitch = between(500, 1100);
      tone(v, at, { from: pitch, to: pitch * 2.1, length: 0.11, level: between(0.08, 0.22), into: wet });
      return between(0.5, 2.6);
    });
  },
  forest(v) {
    const wind = bed(v, [['bandpass', 450, 0.5]], 0.35);
    sway(v, wind.gain, 0.09, 0.22);
    bed(v, [['highpass', 3800], ['lowpass', 7000]], 0.025);
    every(v, (at) => {
      const pitch = between(2200, 4200);
      const notes = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < notes; i++) {
        tone(v, at + i * 0.13, {
          from: pitch * between(0.9, 1.1),
          to: pitch * between(1.1, 1.5),
          length: 0.09,
          level: 0.05,
        });
      }
      return between(1.2, 4.5);
    });
  },
  tavern(v) {
    // Voices with no words: four bands of noise, each rising and falling.
    for (const [pitch, rate] of [[320, 3.1], [480, 4.3], [700, 2.3], [1100, 5.2]] as const) {
      const talk = bed(v, [['bandpass', pitch, 5]], 0.22);
      sway(v, talk.gain, rate, 0.14);
      sway(v, talk.gain, rate * 0.31, 0.08);
    }
    // Mugs.
    every(v, (at) => {
      const pitch = between(2300, 3400);
      tone(v, at, { from: pitch, length: 0.18, level: 0.04 });
      tone(v, at + 0.004, { from: pitch * 1.51, length: 0.12, level: 0.025 });
      return between(1.5, 5);
    });
    // Somebody's lute in the corner, wandering a pentatonic.
    const scale = [220, 247, 294, 330, 392, 440, 494];
    let step = 2;
    every(v, (at) => {
      step = Math.min(scale.length - 1, Math.max(0, step + Math.floor(between(-2, 3))));
      tone(v, at, { from: scale[step], length: 0.7, level: 0.07, type: 'triangle' });
      return Math.random() < 0.15 ? 0.9 : 0.3;
    });
  },
  drums(v) {
    // A bar of eight: how hard each beat is struck.
    const bar = [1, 0, 0.45, 0.45, 0.85, 0, 0.6, 0.35];
    let beat = 0;
    every(v, (at) => {
      const hit = bar[beat % bar.length];
      if (hit) {
        tone(v, at, { from: 115, to: 42, length: 0.45, level: 0.8 * hit });
        burst(v, at, 180, 0.09, 0.9 * hit);
      }
      beat += 1;
      return 0.3;
    });
    bed(v, [['lowpass', 90]], 0.3);
  },
};

/**
 * The player of moods. Call from a click or a key press: a browser will not
 * let a page make noise it was not asked for. Null where there is no WebAudio.
 */
export function createAmbience(level: number): Ambience | null {
  const Ctx =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctx) return null;
  const ctx = new Ctx();
  void ctx.resume?.();
  const master = ctx.createGain();
  master.gain.value = level;
  master.connect(ctx.destination);

  // Two seconds of hiss that every bed loops.
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  let mood: Mood = 'none';
  let voice: Voice | null = null;

  const hush = () => {
    const old = voice;
    voice = null;
    if (!old) return;
    old.timers.forEach(clearInterval);
    old.out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    for (const source of old.sources) source.stop(ctx.currentTime + 0.8);
    setTimeout(() => old.out.disconnect(), 900);
  };

  return {
    play: (next) => {
      void ctx.resume?.();
      if (next === mood) return;
      mood = next;
      hush();
      if (next === 'none') return;
      const out = ctx.createGain();
      out.gain.value = 0;
      out.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
      out.connect(master);
      voice = { ctx, out, noise, sources: [], timers: [] };
      BUILD[next](voice);
    },
    volume: (next) => master.gain.setTargetAtTime(next, ctx.currentTime, 0.05),
    close: () => {
      hush();
      mood = 'none';
      void ctx.close?.();
    },
  };
}
