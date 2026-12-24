import { describe, expect, it } from 'vitest';
import { SPELLS, SPELLS_BY_ID } from './spells';
import type { CastingTime, Spell } from './spells';
import { SPELLS_2024, spellById, spellsIn } from './spells2024';
import { FACTS_2024 } from './spells2024Facts';
import { areaOf } from './spellAreas';
import { srdKey } from './srd/names';
import facts from './srd/srd-2024-spells.json';
import text from './srd/srd-2024-text.json';

/**
 * The 2024 spell list against SRD 5.2, §165.
 *
 * Facts are compared field by field. The effect - dice, saves, healing - has no
 * reliable structure in the source (a third of the damaging spells carry none),
 * so it is checked against the words: every die the app quotes for a spell has
 * to appear in that spell's own text.
 */

interface SrdSpell {
  name: string; level: number; school: string; concentration: boolean; ritual: boolean;
  classes: string[]; range: string; duration: string; castingTime: string;
  components: string[]; material: string | null;
  area?: [shape: string, feet: number];
}

const srd = (facts as unknown as { records: Record<string, SrdSpell> }).records;
const words = (text as unknown as { records: { spells: Record<string, string[]> } }).records.spells;

const inSrd = SPELLS_2024.flatMap((spell) => {
  const book = srd[srdKey(spell.name)];
  return book ? [{ spell, book, prose: words[srdKey(spell.name)].join(' ') }] : [];
});

const TIMES: Record<string, CastingTime> = {
  Action: 'action', 'Bonus Action': 'bonus', Reaction: 'reaction',
  '1 minute': 'minute', '10 minutes': '10-minutes', '1 hour': 'hour',
  '8 hours': '8-hours', '12 hours': '12-hours', '24 hours': '24-hours',
};

const duration = (s: string) =>
  s.toLowerCase().replace(/^concentration,\s*/, '').replace(/^up to\s*/, '').replace(/\b1 day\b/, '24 hours');

/** Runs a check over every shared spell and reports all the failures at once. */
const wrong = (check: (row: (typeof inSrd)[number]) => string | false) =>
  inSrd.flatMap((row) => {
    const problem = check(row);
    return problem ? [`${row.spell.name}: ${problem}`] : [];
  });

describe('the 2024 spell list against SRD 5.2', () => {
  it('carries every spell in SRD 5.2, once', () => {
    const names = SPELLS_2024.map((s) => srdKey(s.name));
    expect(Object.keys(srd).filter((k) => !names.includes(k))).toEqual([]);
    expect(inSrd).toHaveLength(339);
    const ids = SPELLS_2024.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('states the level, school, class list, concentration and ritual SRD 5.2 states', () => {
    expect(wrong(({ spell, book }) => {
      const classes = spell.classes.filter((c) => c !== 'artificer').sort().join();
      if (spell.level !== book.level) return `level ${spell.level}, srd ${book.level}`;
      if (spell.school !== book.school) return `school ${spell.school}, srd ${book.school}`;
      if (classes !== book.classes.join()) return `classes ${classes}, srd ${book.classes.join()}`;
      if (spell.concentration !== book.concentration) return 'concentration';
      return spell.ritual !== book.ritual && 'ritual';
    })).toEqual([]);
  });

  it('states the casting time, range, duration and components SRD 5.2 states', () => {
    expect(wrong(({ spell, book }) => {
      if (spell.castingTime !== TIMES[book.castingTime]) return `casts in ${spell.castingTime}, srd ${book.castingTime}`;
      const range = spell.range.toLowerCase();
      const fits = book.range === 'Self' ? /^self( \(|$)/.test(range) : range === book.range.toLowerCase();
      if (!fits) return `range ${spell.range}, srd ${book.range}`;
      if (duration(spell.duration) !== duration(book.duration)) return `lasts ${spell.duration}, srd ${book.duration}`;
      // Printed on the sheet, so the two ways of saying it may not disagree.
      if (/^concentration/i.test(spell.duration) !== spell.concentration) return `"${spell.duration}" against its flag`;
      const c = spell.components;
      const app = [c?.m && 'M', c?.s && 'S', c?.v && 'V'].filter(Boolean).join('');
      if (app !== book.components.join('')) return `components ${app}, srd ${book.components.join('')}`;
      return (c?.m ?? null) !== book.material && `material "${c?.m}"`;
    })).toEqual([]);
  });

  /** Magic Missile is three darts of 1d4+1, and Scorching Ray three rays of 2d6. */
  const IN_PARTS: Record<string, string> = { 'magic-missile': '1d4 + 1', 'scorching-ray': '2d6' };

  it('quotes only dice that SRD 5.2 gives that spell', () => {
    expect(wrong(({ spell, prose }) => {
      const { damage, healing } = spell;
      const quoted = [
        IN_PARTS[spell.id] ?? damage?.dice,
        ...(damage?.more ?? []).map((part) => part.dice),
        IN_PARTS[spell.id] ? undefined : damage?.perSlot,
        healing?.dice, healing?.perSlot,
        damage?.flat && spell.id !== 'magic-missile' ? `+ ${damage.flat}` : undefined,
      ].filter((d): d is string => Boolean(d));
      const missing = quoted.filter((d) => !prose.includes(d));
      return missing.length > 0 && `${missing.join(', ')} not in its text`;
    })).toEqual([]);
  });

  it('rolls to hit, or calls for the save, that SRD 5.2 calls for', () => {
    const NAMES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
    expect(wrong(({ spell, prose }) => {
      const damage = spell.damage;
      if (!damage || damage.lands === 'later' || damage.lands === 'table') return false;
      if (damage.lands === 'auto') return /spell attack/.test(prose) && 'makes an attack roll';
      if (!damage.save) return !/(melee|ranged) spell attack/i.test(prose) && 'no attack roll in its text';
      if (!new RegExp(`${NAMES[damage.save]} saving throw`).test(prose)) return `no ${damage.save} save in its text`;
      // Its opening thunder is all or nothing; the lightning two rounds later halves.
      if (spell.id === 'storm-of-vengeance') return Boolean(damage.halfOnSave) && 'halves the thunder';
      return Boolean(damage.halfOnSave) !== /half (as much|the initial) damage/.test(prose) && 'half on a save';
    })).toEqual([]);
  });

  it('covers the ground SRD 5.2 says it covers', () => {
    const SHAPES: Record<string, string> = { cylinder: 'sphere', emanation: 'sphere' };
    expect(wrong(({ spell, book }) => {
      const damage = spell.damage;
      if (!damage || damage.lands === 'later' || damage.lands === 'table') return false;
      // Its cube is the piece of a wall it can delete, not who it hits.
      if (spell.id === 'disintegrate') return areaOf(spell, '2024') !== undefined && 'one creature';
      const area = areaOf(spell, '2024');
      if (!book.area) return area && spell.id !== 'ice-knife' ? 'no area in the srd' : false;
      const [shape, feet] = book.area;
      return (area?.shape !== (SHAPES[shape] ?? shape) || area.feet !== feet)
        && `${area?.shape} ${area?.feet}, srd ${shape} ${feet}`;
    })).toEqual([]);
  });

  it('adds the casting modifier exactly where the text does', () => {
    // The hand's *grapple* adds it and its punch does not; the pillar of light
    // adds it when it heals and not when it burns.
    const NOT_THE_MAIN_ROLL = new Set(['bigbys-hand', 'conjure-celestial']);
    expect(wrong(({ spell, prose }) => {
      const either = spell.damage?.addsModifier || spell.healing?.addsModifier || false;
      if (!spell.damage && !spell.healing) return false;
      return !NOT_THE_MAIN_ROLL.has(spell.id)
        && either !== /plus your spellcasting ability modifier/.test(prose) && `modifier: ${either}`;
    })).toEqual([]);
  });

  it('keeps no summary that quotes a die the spell no longer rolls', () => {
    const dice = (s: string) => s.match(/\d+d\d+/g) ?? [];
    expect(wrong(({ spell, prose }) => {
      const stale = dice(`${spell.summary} ${spell.note ?? ''}`).filter((d) => !prose.includes(d));
      return stale.length > 0 && stale.join(', ');
    })).toEqual([]);
  });

  it('leaves the spells SRD 5.2 does not carry as 2014 states them', () => {
    const outside = SPELLS_2024.filter((s) => !srd[srdKey(s.name)]);
    expect(outside).toHaveLength(18);
    for (const spell of outside) expect(spell, spell.name).toEqual(SPELLS_BY_ID[spell.id]);
  });

  it('holds no fact that merely repeats the 2014 table', () => {
    const idle = Object.entries(FACTS_2024).flatMap(([id, row]) =>
      Object.entries(row)
        .filter(([field, value]) =>
          JSON.stringify(SPELLS_BY_ID[id]?.[field as keyof Spell]) === JSON.stringify(value))
        .map(([field]) => `${id}.${field}`));
    expect(idle).toEqual([]);
  });
});

describe('looking a spell up by edition', () => {
  it('gives each edition its own numbers', () => {
    expect(spellById('cure-wounds', '2014')?.healing?.dice).toBe('1d8');
    expect(spellById('cure-wounds', '2024')?.healing?.dice).toBe('2d8');
    expect(spellById('spiritual-weapon', '2014')?.concentration).toBe(false);
    expect(spellById('spiritual-weapon', '2024')?.concentration).toBe(true);
  });

  it('keeps a renamed spell on the id a saved character already holds', () => {
    expect(spellById('feeblemind', '2014')?.name).toBe('Feeblemind');
    expect(spellById('feeblemind', '2024')?.name).toBe('Befuddlement');
  });

  it('lists no 2024-only spell for 2014, but can still name one', () => {
    expect(spellsIn('2014')).toBe(SPELLS);
    expect(spellsIn('2014').some((s) => s.id === 'starry-wisp')).toBe(false);
    expect(spellById('starry-wisp', '2014')?.name).toBe('Starry Wisp');
    expect(spellById('no-such-spell', '2024')).toBeUndefined();
  });
});
