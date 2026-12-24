import { describe, expect, it } from 'vitest';
import fixture from '../data/srd/srd-2024-class-features.json';
import { CLASS_FEATURES } from '../data/classFeatures';
import { resourcesForClass } from '../data/classResources';
import { spellById } from '../data/spells2024';
import type { Ability, Build, ClassId } from '../types';
import { deriveBuild, emptyBuild, saveBonusOf, saveProficiencies } from './character';
import { reconcileClassOptions } from './classOptions';
import { armorProficiencies, weaponProficiencies } from './defense';
import { overspends } from './legality';

/** §169: the 2024 features that were a sentence and are now a number. */

const at = (classId: ClassId, level: number, more: Partial<Build> = {}) =>
  deriveBuild({
    ...emptyBuild(), ruleset: '2024', raceId: 'human',
    baseScores: { str: 12, dex: 12, con: 12, int: 10, wis: 16, cha: 14 },
    classes: [{ classId, level }], ...more,
  });
type Ctx = ReturnType<typeof at>;
const armor = (c: Ctx) => armorProficiencies(c.slices, c.race, c.featIds, c.build);
const weapons = (c: Ctx) => weaponProficiencies(c.slices, c.race, c.build).categories;
const skill = (c: Ctx, id: string) => c.proficiencies.skills.find((s) => s.skill === id)!;
const saves = (c: Ctx) => [...saveProficiencies(c)].sort();

describe('the two orders', () => {
  it('trains a Protector and a Warden', () => {
    expect(armor(at('cleric', 1)).has('heavy')).toBe(false);
    const protector = at('cleric', 1, { classOptionIds: ['protector'] });
    expect(armor(protector).has('heavy')).toBe(true);
    expect(weapons(protector).has('martial')).toBe(true);
    expect(weapons(at('druid', 1, { classOptionIds: ['warden'] })).has('martial')).toBe(true);
  });

  it('teaches a Thaumaturge and a Magician a cantrip, and lends their Wisdom', () => {
    const plain = at('cleric', 1);
    const learned = at('cleric', 1, { classOptionIds: ['thaumaturge'] });
    expect(learned.spellcasting.cantripsKnown).toBe(plain.spellcasting.cantripsKnown + 1);
    const gain = (id: string) => skill(learned, id).modifier - skill(plain, id).modifier;
    expect(['arcana', 'religion', 'nature'].map(gain)).toEqual([learned.mods.wis, learned.mods.wis, 0]);
    // "Minimum of +1", for a Druid with no Wisdom to lend.
    const dull = { baseScores: { str: 8, dex: 8, con: 8, int: 10, wis: 8, cha: 8 } };
    expect(
      skill(at('druid', 1, { ...dull, classOptionIds: ['magician'] }), 'nature').modifier -
        skill(at('druid', 1, dull), 'nature').modifier,
    ).toBe(1);
  });

  it('counts one, asks for it, and goes when the class does', () => {
    const both = at('cleric', 1, { classOptionIds: ['protector', 'thaumaturge'] });
    expect(both.spellcasting.cantripsKnown).toBe(at('cleric', 1).spellcasting.cantripsKnown);
    expect(overspends(both).map((o) => o.kind)).toContain('divine-order');
    const lapsed = at('fighter', 1, { classOptionIds: ['thaumaturge'] });
    expect(skill(lapsed, 'arcana').modifier).toBe(skill(at('fighter', 1), 'arcana').modifier);
    expect(reconcileClassOptions(lapsed.build, lapsed).build.classOptionIds).toEqual([]);
    expect(armor(at('cleric', 1, { ruleset: '2014', classOptionIds: ['protector'] })).has('heavy')).toBe(false);
  });
});

describe('skills and saves', () => {
  it('gives a Barbarian one more pick at 3rd, from their own list', () => {
    expect(at('barbarian', 3).proficiencies.skillPicks).toBe(at('barbarian', 2).proficiencies.skillPicks + 1);
    const three = ['athletics', 'perception', 'survival'] as Build['skillIds'];
    expect(at('barbarian', 2, { skillIds: three }).proficiencies.illegalPicks).toHaveLength(1);
    expect(at('barbarian', 3, { skillIds: three }).proficiencies.illegalPicks).toEqual([]);
    const off = ['athletics', 'perception', 'arcana'] as Build['skillIds'];
    expect(at('barbarian', 3, { skillIds: off }).proficiencies.illegalPicks).toEqual(['arcana']);
  });

  it('adds the saves later features grant, in each edition', () => {
    expect(saves(at('rogue', 14))).toEqual(['dex', 'int']);
    expect(saves(at('rogue', 15))).toEqual(['cha', 'dex', 'int', 'wis']);
    expect(saves(at('rogue', 15, { ruleset: '2014' }))).toEqual(['dex', 'int', 'wis']);
    expect(saves(at('monk', 14))).toHaveLength(6);
    expect(saves(at('monk', 14, { ruleset: '2014' }))).toHaveLength(6);
  });

  it('and the one Resilient was taken for', () => {
    const plain = at('wizard', 4);
    const tough = at('wizard', 4, { featIds: ['resilient'], featAsiChoices: { resilient: 'con' as Ability } });
    expect(saves(plain)).not.toContain('con');
    expect(saves(tough)).toContain('con');
    expect(saveBonusOf(tough, 'con')).toBe(tough.mods.con + tough.proficiency);
  });
});

describe('spells a class keeps prepared', () => {
  it('are free of the count, from the level they arrive', () => {
    const ids = (c: Ctx) => c.spellcasting.granted.map((s) => s.id);
    expect(ids(at('ranger', 1))).toEqual(['hunters-mark']);
    expect(ids(at('paladin', 1))).toEqual([]);
    expect(ids(at('paladin', 5))).toEqual(['divine-smite', 'find-steed']);
    expect(ids(at('ranger', 1, { ruleset: '2014' }))).toEqual([]);
    const ranger = at('ranger', 5);
    expect(ranger.spellcasting.castable.map((s) => s.id)).toContain('hunters-mark');
    expect(ranger.spellcasting.openSpells).toBe(ranger.spellcasting.spellsPrepared);
  });
});

/** The other way round: what the SRD says, looked for in the app. */
describe('the 2024 features against SRD 5.2', () => {
  const book = (fixture as unknown as {
    records: Record<string, { levels: { level: number; features: { name: string; text: string }[] }[] }>;
  }).records;
  const printed = Object.entries(book).flatMap(([classId, { levels }]) =>
    levels.flatMap(({ level, features }) => features.map((f) => ({ classId: classId as ClassId, level, ...f }))));
  const row = (f: { classId: ClassId; level: number; name: string }) =>
    CLASS_FEATURES[f.classId].find(
      (r) => r.name === f.name && r.level === f.level && (r.rulesets ?? ['2024']).includes('2024'));

  it('keeps every spell prepared that the text always has prepared', () => {
    // Chosen from your own book, so there is no spell to name.
    const CHOSEN = new Set(['Spell Mastery', 'Signature Spells', 'Spellcasting', 'Pact Magic']);
    const wrong = printed.flatMap((f) => {
      const named = /always have the ([^.]*?) spells? prepared/.exec(f.text)?.[1];
      if (!named || CHOSEN.has(f.name)) return [];
      const mine = (row(f)?.prepared ?? []).map((id) => spellById(id, '2024')!.name).join(' and ');
      return mine === named ? [] : [`${f.classId} ${f.name}: ${mine || 'nothing'}, not ${named}`];
    });
    expect(wrong).toEqual([]);
  });

  it('counts every feature that runs out until a rest', () => {
    /** Counted under another name, or not a use of anything. */
    const ELSEWHERE: Record<string, string> = {
      'Font of Inspiration': 'bardic-inspiration', 'Channel Divinity': 'channel-divinity',
      "Monk's Focus": 'ki', 'Font of Magic': 'sorcery-points', Archdruid: 'archdruid',
      'Lay On Hands': 'lay-on-hands', 'Greater Divine Intervention': 'divine-intervention',
      'Wild Resurgence': 'wild-resurgence',
    };
    // The slots themselves, a familiar that leaves at dawn, and a DC that climbs.
    const NOT_A_USE = new Set(['Pact Magic', 'Spellcasting', 'Wild Companion', 'Relentless Rage']);
    const missing = printed.flatMap((f) => {
      if (NOT_A_USE.has(f.name)) return [];
      if (!/until you finish|when you finish a (short or )?long rest/i.test(f.text)) return [];
      const id = ELSEWHERE[f.name] ?? f.name.toLowerCase().replace(/['’]/g, '').replace(/ /g, '-');
      const held = resourcesForClass(f.classId, '2024').some((r) => r.id.startsWith(id) && r.minLevel <= f.level);
      return held ? [] : [`${f.classId} ${f.level} ${f.name}`];
    });
    expect(missing).toEqual([]);
  });
});
