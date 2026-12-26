import { describe, expect, it } from 'vitest';
import type { Monster, MonsterAbility } from '../data/monsters';
import { CONDITIONS_BY_ID } from '../data/conditions';
import { onHitOf, onHitSpells } from '../data/spellConditions';
import m2014 from '../data/srd/srd-2014-monsters.json';
import m2024 from '../data/srd/srd-2024-monsters.json';
import text2014 from '../data/srd/srd-2014-text.json';
import text2024 from '../data/srd/srd-2024-text.json';
import type { Ruleset } from '../types';
import { chargeOf } from './charge';
import { pairOf, riderOf, saveRiderOf, sureHoldOf } from './monsterHolds';
import { breathsOf, legendarySaveOf, saveAttackOf } from './saveAttack';
import { gripOf, wantsOf } from './wants';
import { asSwing } from './swallow';
import type { Rider } from './spellEffects';

/** §200: the parser against every stat block in both SRDs. */
const EDITIONS: Ruleset[] = ['2014', '2024'];
const bestiary = {
  '2014': (m2014 as unknown as { records: Monster[] }).records,
  '2024': (m2024 as unknown as { records: Monster[] }).records,
};

const NAMES_A_CONDITION =
  /\b(blinded|charmed|deafened|frightened|grappled|incapacitated|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)\b/i;

const readOf = (ability: MonsterAbility): Rider | null => {
  if (ability.toHit !== undefined) return riderOf(ability);
  const sure = sureHoldOf(ability);
  return sure ? { hold: sure } : saveRiderOf(ability);
};

const needsOf = (m: Monster, ability: MonsterAbility): boolean => {
  if (ability.toHit !== undefined) return !!(wantsOf(ability.desc ?? '') || gripOf(m, ability.desc ?? ''));
  const effect = saveAttackOf(ability)?.effect
    ?? ((m.legendary ?? []).includes(ability) ? legendarySaveOf(ability, m.actions)?.effect : undefined);
  return effect?.kind === 'save' && !!(effect.wants || effect.inflicts?.jolts);
};

const abilities = EDITIONS.flatMap((ruleset) =>
  bestiary[ruleset].flatMap((m) =>
    [...m.actions, ...(m.bonusActions ?? []), ...(m.legendary ?? []), ...(m.reactions ?? [])]
      // §255: as the monster's menu sees them, each breath by itself and a swallow as a bite.
      .flatMap((one) => breathsOf(asSwing(m, one)))
      .map((ability) => ({
        ruleset,
        name: `${ruleset} ${m.name} | ${ability.name}`,
        ability,
        hit: ability.toHit !== undefined,
        // §256: what only a run brings is read there.
        charge: chargeOf(m, ability.name)?.prone,
        read: readOf(ability),
        // §258: what it needs of them first, or an effect that is no condition.
        // §261: and what a Multiattack brings when both of them land.
        needs: needsOf(m, ability) || (!!ability.multiattack && !!pairOf(m)),
      })),
  ),
);

const named = (name: string) => {
  const found = abilities.find((a) => a.name === name);
  if (!found) throw new Error(`no ability ${name}`);
  return found;
};

/** One read on one line, so that a change to any of them shows in a diff. */
const line = ({ name, read }: { name: string; read: Rider | null }) => {
  const { conditions, concentration: _, save, ...held } = read!.hold;
  const rest = { ...held, ...(read!.bites ? { bites: read!.bites } : {}), ...(read!.drains ? { drains: read!.drains } : {}), ...(read!.fells ? { fells: true } : {}), ...(read!.moves ? { moves: read!.moves } : {}) };
  const said = read!.dc === undefined ? 'no save' : `DC ${read!.dc} ${save}`;
  const more = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
  return `${name}: ${conditions.join('+')}, ${said}${more}`;
};

describe('the conditions read off monster stat blocks', () => {
  it('pins how many are read and how many are left to the DM', () => {
    const counted = Object.fromEntries(
      EDITIONS.flatMap((ruleset) =>
        [true, false].map((hit) => {
          const mine = abilities.filter(
            (a) => a.ruleset === ruleset && a.hit === hit && NAMES_A_CONDITION.test(a.ability.desc ?? ''),
          );
          const read = mine.filter((a) => a.read || a.charge || a.needs).length;
          return [`${ruleset} ${hit ? 'attacks' : 'save attacks'}`, { read, left: mine.length - read }];
        }),
      ),
    );
    expect(counted).toEqual({
      '2014 attacks': { read: 80, left: 0 },
      '2014 save attacks': { read: 85, left: 10 },
      '2024 attacks': { read: 96, left: 0 },
      '2024 save attacks': { read: 92, left: 8 },
    });
  });

  it('names every one still left, so that none slips off the list', () => {
    const left = abilities.filter((a) => NAMES_A_CONDITION.test(a.ability.desc ?? '') && !a.read && !a.charge && !a.needs);
    expect(left.map((a) => a.name).sort()).toMatchSnapshot();
  });

  it('reads each of them as it did when it was checked by eye', () => {
    expect(abilities.filter((a) => a.read).map(line).sort()).toMatchSnapshot();
  });

  it('only ever says what the words say', () => {
    const wrong = abilities.flatMap(({ name, read, ability }) => {
      if (!read) return [];
      const desc = (ability.desc ?? '').toLowerCase();
      const all = [...read.hold.conditions, ...(read.hold.worsens ?? []), ...(read.hold.badly?.conditions ?? [])];
      const bad = all.filter((id) => !CONDITIONS_BY_ID[id] || !desc.includes(id));
      if (read.dc !== undefined && !desc.includes(`dc ${read.dc}`)) bad.push(`DC ${read.dc}`);
      // A shambling mound's Engulf keeps the grip it had, whose DC is in the Multiattack.
      if (read.hold.escape && !read.hold.gripped && !desc.includes(`escape dc ${read.hold.escape}`)) bad.push('escape DC');
      return bad.length ? [`${name}: ${bad.join()}`] : [];
    });
    expect(wrong).toEqual([]);
  });

  it('reads a ghoul in both editions, elves and all', () => {
    expect(named('2014 Ghoul | Claws').read).toEqual({
      dc: 10,
      hold: { conditions: ['paralyzed'], spares: ['elf', 'undead'], rounds: 10, repeat: 'end', save: 'con', concentration: false },
    });
    expect(named('2024 Ghoul | Claw').read).toEqual({
      dc: 10,
      hold: { conditions: ['paralyzed'], spares: ['undead', 'elf'], theirs: true, save: 'con', concentration: false },
    });
  });

  it('counts a condition on whose turn the words say', () => {
    expect(named('2014 Mummy Lord | Blinding Dust').read?.hold).toMatchObject({ conditions: ['blinded'], theirs: true });
    expect(named('2014 Mummy Lord | Blinding Dust').read?.hold.lasts).toBeUndefined();
    expect(named('2024 Kraken | Toxic Ink').read?.hold).toMatchObject({ lasts: 'your next turn ends' });
  });

  it('reads two saves deep', () => {
    expect(named('2014 Cockatrice | Bite').read?.hold).toMatchObject({ need: 1, worsens: ['petrified'] });
    expect(named('2024 Adult Silver Dragon | Paralyzing Breath').read?.hold).toMatchObject({
      conditions: ['incapacitated'],
      worsens: ['paralyzed'],
      after: { repeat: 'end', rounds: 10 },
    });
    expect(named('2024 Brass Dragon Wyrmling | Sleep Breath').read?.hold).toMatchObject({
      worsens: ['unconscious'],
      after: { rounds: 10, onDamage: 'ends' },
    });
  });

  it('leaves to the DM what it cannot be sure of', () => {
    for (const name of [
      '2024 Boar | Gore', // only after a charge
      '2024 Sea Hag | Death Glare', // drops them to 0
      '2024 Elephant | Trample', // needs them prone already
      '2024 Mummy Lord | Whirlwind of Sand',
    ]) {
      expect(named(name).read, name).toBeNull();
    }
  });

  it('reads what failing by five brings, and a save that came to five or less', () => {
    expect(named('2014 Drow | Hand Crossbow').read?.hold.badly).toEqual({ by: 5, conditions: ['unconscious'], onDamage: 'ends' });
    expect(named('2014 Sprite | Shortbow').read?.hold.badly).toEqual({ under: 5, conditions: ['unconscious'], onDamage: 'ends' });
    expect(named('2024 Homunculus | Bite').read?.hold).toMatchObject({
      conditions: ['poisoned'], lasts: 'your next turn ends', badly: { conditions: ['unconscious'], rounds: 10 },
    });
  });

  it('refuses a sentence it has not been taught, and a number that disagrees', () => {
    const claws = named('2014 Ghoul | Claws').ability;
    expect(riderOf({ ...claws, desc: `${claws.desc} It also turns them inside out.` })).toBeNull();
    const roar = named('2024 Lion | Roar').ability;
    expect(saveRiderOf({ ...roar, save: { ...roar.save!, dc: roar.save!.dc + 1 } })).toBeNull();
  });
});

/** The spells that hit and leave something behind, straight from their text. */
describe('the conditions a spell attack brings', () => {
  const words = {
    '2014': (text2014 as unknown as { records: { spells: Record<string, string[]> } }).records.spells,
    '2024': (text2024 as unknown as { records: { spells: Record<string, string[]> } }).records.spells,
  };

  it('has exactly the ones each SRD describes', () => {
    for (const ruleset of EDITIONS) {
      const said = Object.entries(words[ruleset]).flatMap(([key, prose]) => {
        const found = /On a hit, [^.]*\bhas the (\w+) condition until the (start|end) of your next turn/.exec(prose.join(' '));
        return found
          ? [[key.replace(/ /g, '-'), { conditions: [found[1].toLowerCase()], lasts: `your next turn ${found[2]}s` }]]
          : [];
      });
      const ours = onHitSpells(ruleset).map((id) => [id, onHitOf({ id }, ruleset)]);
      expect(Object.fromEntries(ours), ruleset).toEqual(Object.fromEntries(said));
    }
  });
});
