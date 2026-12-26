import { describe, expect, it } from 'vitest';
import text2014 from './srd/srd-2014-text.json';
import text2024 from './srd/srd-2024-text.json';
import { srdKey } from './srd/names';
import { inflictingSpells, inflictsOf } from './spellConditions';
import type { Inflicts } from './spellConditions';
import { CONDITIONS_BY_ID } from './conditions';
import { spellById } from './spells2024';
import type { Ruleset } from '../types';

/**
 * §167: every row against its own edition's words.
 *
 * Prose has no structure to diff, so this asks for the words each claim would
 * have to be made of, and - where a claim is absent - that they are not there.
 */
const words = {
  '2014': (text2014 as unknown as { records: { spells: Record<string, string[]> } }).records.spells,
  '2024': (text2024 as unknown as { records: { spells: Record<string, string[]> } }).records.spells,
};
const NAMES = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };

const rows = (['2014', '2024'] as Ruleset[]).flatMap((ruleset) =>
  inflictingSpells(ruleset).map((id) => {
    const spell = spellById(id, ruleset)!;
    return {
      name: `${id} (${ruleset})`,
      id,
      ruleset,
      spell,
      row: inflictsOf({ id }, ruleset)!,
      prose: (words[ruleset][srdKey(spell.name)] ?? []).join(' ').toLowerCase(),
    };
  }));

const wrong = (check: (r: (typeof rows)[number]) => string | false | undefined) =>
  rows.flatMap((r) => {
    const problem = check(r);
    return problem ? [`${r.name}: ${problem}`] : [];
  });

const every = (row: Inflicts) => [...row.conditions, ...(row.either ?? []).flatMap((e) => e.conditions), ...(row.worsens ?? [])];

describe('the conditions spells cause, against both SRDs', () => {
  it('has the text of every one of them', () => {
    expect(wrong(({ prose }) => !prose && 'no text')).toEqual([]);
  });

  it('names real conditions the text names, and the save it calls for', () => {
    // "Falls prone" and "knocked prone" both say prone; asleep is unconscious.
    expect(wrong(({ row, prose }) => {
      const bad = every(row).filter((id) => !CONDITIONS_BY_ID[id] || !prose.includes(id));
      if (bad.length) return bad.join();
      // §249: nobody resists a help, and nothing in these asks them to.
      if (row.boon) return /must (make|succeed on) an? [a-z]+ saving throw/.test(prose) && 'a boon with a save';
      const save = NAMES[row.save];
      return !new RegExp(`${save} saving throw|saving throw of ${save}`).test(prose) && `no ${row.save} save`;
    })).toEqual([]);
  });

  it('agrees with the damage about which save it is', () => {
    expect(wrong(({ spell, row }) =>
      !!spell.damage?.save && !spell.damage.lands && spell.damage.save !== row.save && 'two different saves',
    )).toEqual([]);
  });

  it('repeats the save where the text does, and nowhere else', () => {
    // Said in ways the pattern misses, or not something a turn's edge can see:
    // out of sight of the fear; walked where they were pointed; an action spent; one of Eyebite's three effects.
    const TABLE = new Set(['fear', 'ottos-irresistible-dance', 'eyebite', 'earthquake', 'grease', 'compulsion']);
    expect(wrong(({ id, row, prose }) => {
      if (TABLE.has(id)) return !!row.repeat && 'should be left to the table';
      const again = /at the (start|end) of each (of|round)|repeats? the save|repeat the save|another [a-z]+ saving throw at the end of its turn/.test(prose);
      return again !== !!row.repeat
        // Dominate repeats on damage alone.
        && !(row.onDamage === 'saves' && !row.repeat)
        // Storm of Vengeance's later rounds are other effects altogether.
        && id !== 'storm-of-vengeance'
        && `repeat: ${row.repeat ?? 'none'}`;
    })).toEqual([]);
  });

  it('ends or tests it on damage where the text does', () => {
    expect(wrong(({ row, prose, id }) => {
      const hurt = /takes? (any )?damage|damages? (it|the target|a creature)|deals? damage to the target|harms the target|harmful to it/.test(prose);
      const mine = !!row.onDamage || !!row.either?.some((e) => e.onDamage);
      return hurt !== mine && id !== 'mass-suggestion' && `on damage: ${row.onDamage ?? 'nothing'}`;
    })).toEqual([]);
  });

  it('lays the first choice down as the default, whole', () => {
    expect(wrong(({ row }) => {
      const first = row.either?.[0];
      return !!first && JSON.stringify({ ...row, onDamage: undefined, ...first }) !== JSON.stringify({ ...row }) && 'default differs from its first choice';
    })).toEqual([]);
  });

  it('takes away only what the text takes away, and all of it', () => {
    // §213: none of this is a condition, so nothing above would catch it.
    expect(wrong(({ row, prose }) => {
      if (!!row.halfSpeed !== /speed is halved/.test(prose)) return 'half speed';
      const [, ac] = /takes a [-−](\d) penalty to ac and dexterity saving throws/.exec(prose) ?? [];
      if (row.acPenalty !== (ac ? Number(ac) : undefined)) return `ac penalty: ${row.acPenalty}`;
      if (row.dexPenalty !== (ac ? Number(ac) : undefined)) return `dex penalty: ${row.dexPenalty}`;
      return !!row.noReactions !== /can't (use|take) reactions/.test(prose) && 'no reactions';
    })).toEqual([]);
  });

  it('§249: gives only what the text gives, and all of it', () => {
    expect(wrong(({ row, prose }) => {
      const d4 = /subtracts? (a d4|the number rolled|1d4)|must roll a d4 and subtract/.test(prose) ? -1
        : /adds? (the number rolled|1d4)|roll a d4 and add/.test(prose) ? 1 : undefined;
      if (row.d4 !== d4) return `d4: ${row.d4}, not ${d4}`;
      const [, bonus] = /\+(\d) bonus to (?:ac|armor class)/.exec(prose) ?? [];
      if (row.acBonus !== (bonus ? Number(bonus) : undefined)) return `ac bonus: ${row.acBonus}`;
      const [, base] = /base ac becomes (\d+)/.exec(prose) ?? [];
      if (row.acBase !== (base ? Number(base) : undefined)) return `base ac: ${row.acBase}`;
      if (!!row.hasted !== /speed is doubled.*wave of lethargy/.test(prose)) return 'hasted';
      if (!!row.lit !== /outlined in/.test(prose)) return 'lit';
      return !!row.fleeting !== /spell ends (early immediately after the target makes an attack|for a target that attacks)/.test(prose) && 'fleeting';
    })).toEqual([]);
  });

  it('claims the smaller print only where the text has it', () => {
    expect(wrong(({ name, row, prose }) => {
      // Haste's comes when the spell goes, and `wearOut` lays it.
      if ((!!row.rooted || name === 'haste (2024)') !== /incapacitated( condition)? and (has )?a speed of 0/.test(prose)) return 'rooted';
      if (!!row.brittle !== /targeted by another spell/.test(prose)) return 'brittle';
      if (!!row.lasting !== /for the entire possible duration/.test(prose)) return 'lasting';
      const jolts = /concentration is broken\. when/.test(prose)
        ? 'con save'
        : /prone condition, and its concentration is broken/.test(prose) ? 'with the save' : undefined;
      if (row.jolts !== jolts) return `jolts: ${row.jolts}`;
      // "a 9th level spell slot", "level 5 (up to 10 minutes)": the lowest named.
      const [, higher = ''] = /(?:at higher levels|higher-level spell slot)\.\*\*(.*)/.exec(prose) ?? [];
      const from = /up to (?:10 minutes|8 hours)/.test(higher) && /duration is concentration|concentration can last/.test(higher)
        ? Number(/\d/.exec(higher)![0])
        : undefined;
      return row.longerFrom !== from && `longer from ${row.longerFrom}, not ${from}`;
    })).toEqual([]);
  });

  it('adds targets with the slot where the text does', () => {
    // SRD 5.1 carries the clause for Hold Monster; the feed this came from lost it.
    const LOST = new Set(['hold-monster (2014)']);
    expect(wrong(({ name, row, prose }) =>
      /(target|affect) one additional/.test(prose) !== !!row.morePerSlot && !LOST.has(name) && 'targets per slot',
    )).toEqual([]);
  });

  it('is choosy about creatures only where the text is', () => {
    expect(wrong(({ row, prose, spell }) => {
      // This feed's Dominate Beast says "a creature"; its name says the rest.
      if (row.only && !`${spell.name.toLowerCase()} ${prose}`.includes(row.only)) return `not limited to a ${row.only}`;
      if (row.spares?.some((t) => !prose.includes(t))) return 'spares';
      if (row.weak && !/undead and oozes have disadvantage/.test(prose)) return 'weak';
      if (!!row.wary !== /fighting (it|the creature)/.test(prose)) return 'wary';
      if (!!row.clever !== /intelligence is 4 or higher/.test(prose)) return 'clever';
      if (!!row.mindless !== /intelligence score of 4 or less/.test(prose)) return 'mindless';
      return !!row.sleepless !== /don't sleep/.test(prose) && 'sleepless';
    })).toEqual([]);
  });
});
