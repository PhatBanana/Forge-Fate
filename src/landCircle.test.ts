import { describe, expect, it } from 'vitest';
import { spellsFor } from './casting';
import { deriveBuild } from './engine/character';
import { sourceForSpell } from './engine/spellcasting';
import { defencesOf } from './fightFacts';
import { addCharacter, emptyEncounter } from './encounter';
import { longRest } from './play';
import { hydrateRoster } from './storage';
import { buildOf, rosterOf } from './test/factories';
import { charOf, viewOf } from './test/fight';

describe('Circle of the Land', () => {
  it('uses the 2014 build choice and gates the spells by Druid level', () => {
    const build = buildOf({
      ruleset: '2014',
      classes: [{ classId: 'druid', level: 3, subclassId: 'land' }],
      spellIds: ['hold-person'],
    });
    expect(deriveBuild(build).spellcasting.granted).toEqual([]);
    const { spellcasting } = deriveBuild({ ...build, landCircle: 'arctic' });
    expect(spellcasting.granted.map((spell) => spell.id)).toEqual(['hold-person', 'spike-growth']);
    expect(spellcasting.castable).toEqual(spellcasting.granted);
    expect(spellcasting.openSpells).toBe(spellcasting.spellsPrepared);
  });

  it('changes the 2024 action list on a long rest and keeps that choice through another rest', () => {
    const build = buildOf({
      ruleset: '2024',
      classes: [
        { classId: 'wizard', level: 3 },
        { classId: 'druid', level: 3, subclassId: 'land' },
      ],
      spellIds: ['fire-bolt'],
      spellSources: { 'fire-bolt': 'wizard' },
    });
    const roster = rosterOf(build);
    const { play } = roster.entries[0];
    expect(spellsFor(deriveBuild(build), 'action').map((spell) => spell.id)).toContain('shocking-grasp');
    const rested = longRest(play, { druid: 3, wizard: 3 }, [], 'arid');
    expect(longRest(rested, { druid: 3, wizard: 3 }).landCircle).toBe('arid');
    const ctx = deriveBuild(build, rested.landCircle);
    const actions = spellsFor(ctx, 'action');
    expect(actions.map((spell) => spell.id)).not.toContain('shocking-grasp');
    const bolts = actions.filter((spell) => spell.id === 'fire-bolt');
    expect(bolts).toHaveLength(1);
    expect(sourceForSpell(bolts[0], ctx.spellcasting.sources, 'wizard').source?.classId).toBe('druid');
  });

  it('hydrates a bad land safely and uses the current land for ward resistance', () => {
    const roster = rosterOf(buildOf({
      ruleset: '2024',
      classes: [{ classId: 'druid', level: 10, subclassId: 'land' }],
    }));
    const entry = roster.entries[0];
    const bad = { ...roster, entries: [{ ...entry, play: { ...entry.play, landCircle: '__proto__' } }] };
    expect(hydrateRoster(bad)?.entries[0].play.landCircle).toBe('temperate');

    const rested = longRest(entry.play, { druid: 10 }, [], 'polar');
    const table = {
      ...roster,
      entries: [{ ...entry, play: rested }],
      encounter: addCharacter(emptyEncounter(), entry.id),
    };
    const view = viewOf(table, '2024');
    expect(defencesOf(view, charOf(view, entry.id))).toEqual({ resist: ['cold'] });
  });
});
