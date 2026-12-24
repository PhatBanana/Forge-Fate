import { describe, expect, it } from 'vitest';
import { addScene, enterScene, leaveScene, removeScene, renameScene, scenesOf } from './scenes';
import { addCharacter, addMonster, currentCombatant, emptyEncounter, nextTurn, placeCombatant, removeCombatant } from './encounter';
import type { EncounterState } from './encounter';
import { addLight } from './encounterLights';
import { fixtureMonster } from './test/fight';
import { activeEncounter, hydrateRoster, removeCharacter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { fighter, rosterOf, wizard } from './test/factories';

const goblin = fixtureMonster('goblin');
const cellar: EncounterState = { ...emptyEncounter(), mapSeed: 'CELLAR', fog: true };

/** Two characters and a goblin upstairs, a cellar underneath. */
const table = () => {
  let up: EncounterState = { ...emptyEncounter(), mapSeed: 'HALL', explored: ['1,1', '1,2'], terrain: { '5,5': 'pillar' } as never };
  up = addCharacter(addCharacter(up, 'c0', { initiative: 15 }), 'c1', { initiative: 5 });
  up = addMonster(up, goblin, { rng: () => 0.5 });
  up = placeCombatant(placeCombatant(up, 'c0', { x: 2, y: 2 }), 'm2', { x: 6, y: 6 });
  return addScene(updateEncounter(rosterOf(fighter(), wizard()), up), 'The cellar', cellar);
};
const go = (roster: Roster, id: string) => {
  const { roster: left, gone } = leaveScene(roster);
  return enterScene(left, id, gone);
};
const who = (roster: Roster) => activeEncounter(roster).combatants.map((c) => (c.kind === 'character' ? c.rosterId : c.monsterId));

describe('§189: scenes', () => {
  it('puts a map aside whole and brings it back', () => {
    const { roster, id } = table();
    const first = scenesOf(roster).here;
    const below = go(roster, id);
    expect(activeEncounter(below)).toMatchObject({ mapSeed: 'CELLAR', fog: true });
    expect(who(below)).toEqual(['c0', 'c1']);
    const back = activeEncounter(go(below, first));
    expect(back).toMatchObject({ mapSeed: 'HALL', explored: ['1,1', '1,2'], terrain: { '5,5': 'pillar' } });
    // Where they stood, and the goblin as it was.
    expect(back.combatants.find((c) => c.kind === 'character' && c.rosterId === 'c0')).toMatchObject({ at: { x: 2, y: 2 }, initiative: 15 });
    expect(back.combatants.find((c) => c.kind === 'monster')).toMatchObject({ at: { x: 6, y: 6 } });
  });

  it('leaves nobody in two places, and can be looked at alone', () => {
    const { roster, id } = table();
    const gone = go(roster, id);
    expect(scenesOf(gone).scenes[0].encounter!.combatants.map((c) => c.kind)).toEqual(['monster']);
    const looked = enterScene(roster, id);
    expect(who(looked)).toEqual([]);
    expect(who(enterScene(looked, scenesOf(roster).here))).toEqual(['c0', 'c1', 'goblin']);
  });

  it('has exactly one scene without a copy: the one on the table', () => {
    const { roster, id } = table();
    const below = go(roster, id);
    for (const at of [roster, below]) {
      expect(scenesOf(at).scenes.filter((s) => !s.encounter).map((s) => s.id)).toEqual([scenesOf(at).here]);
    }
    expect(enterScene(below, id)).toBe(below);
    expect(removeScene(below, id)).toBe(below);
    expect(scenesOf(removeScene(roster, id)).scenes).toHaveLength(1);
    expect(scenesOf(renameScene(roster, id, 'Crypt')).scenes[1].name).toBe('Crypt');
  });

  it('does not stand anybody on somebody else', () => {
    const { roster, id } = table();
    const first = scenesOf(roster).here;
    let below = go(roster, id);
    below = {
      ...below,
      scenes: below.scenes!.map((s) => (s.id === first ? { ...s, encounter: placeCombatant(s.encounter!, 'm2', { x: 2, y: 2 }) } : s)),
    };
    const back = activeEncounter(go(below, first));
    expect(back.combatants.find((c) => c.kind === 'character' && c.rosterId === 'c0')!.at).toBeUndefined();
  });

  it('carries a torch along, and leaves the lamp', () => {
    const { roster, id } = table();
    let lit = addLight(activeEncounter(roster), { label: 'Torch', carriedBy: 'c0', bright: 20, dim: 20 });
    lit = addLight(lit, { label: 'Lamp', at: { x: 1, y: 1 }, bright: 20, dim: 20 });
    const below = go(updateEncounter(roster, lit), id);
    const [torch] = activeEncounter(below).lights!;
    expect(torch.label).toBe('Torch');
    expect(activeEncounter(below).combatants.find((c) => c.id === torch.carriedBy)).toMatchObject({ rosterId: 'c0' });
    expect(scenesOf(below).scenes[0].encounter!.lights!.map((l) => l.label)).toEqual(['Lamp']);
  });

  it('picks a fight up at whoever was up', () => {
    const { roster, id } = table();
    const first = scenesOf(roster).here;
    // c0 has gone, and it is the goblin's turn.
    let fight = nextTurn(activeEncounter(roster)).encounter;
    while (currentCombatant(fight)?.kind !== 'monster') fight = nextTurn(fight).encounter;
    const back = activeEncounter(go(go(updateEncounter(roster, fight), id), first));
    expect(back.round).toBe(fight.round);
    expect(currentCombatant(back)?.kind).toBe('monster');
  });

  it('lets go of a grapple, and forgets whose fear it was', () => {
    const { roster, id } = table();
    const held = {
      ...roster,
      entries: roster.entries.map((e, i) =>
        i ? e : { ...e, play: { ...e.play, conditions: ['grappled', 'frightened'], conditionSources: { grappled: 'm2', frightened: 'm2' } } },
      ),
    };
    const { play } = go(held, id).entries[0];
    expect(play.conditions).toEqual(['frightened']);
    expect(play.conditionSources).toBeUndefined();
  });

  it('comes back from storage, and mends a list that lost its place', () => {
    const { roster, id } = table();
    const below = go(roster, id);
    const kept = hydrateRoster(JSON.parse(JSON.stringify(below)))!;
    expect(JSON.parse(JSON.stringify(kept.scenes))).toEqual(JSON.parse(JSON.stringify(below.scenes)));
    expect(kept.sceneId).toBe(id);
    const lost = hydrateRoster({ ...below, sceneId: 'nowhere' })!;
    expect(scenesOf(lost).scenes).toHaveLength(3);
    expect(scenesOf(lost).scenes.filter((s) => !s.encounter)).toHaveLength(1);
    expect(hydrateRoster({ ...below, scenes: 'junk' })!.scenes).toBeUndefined();
  });

  it('takes a deleted character out of every map', () => {
    const { roster, id } = table();
    const looked = enterScene(roster, id);
    const without = removeCharacter(looked, 'c0');
    expect(JSON.stringify(scenesOf(without).scenes.map((s) => s.encounter?.combatants))).not.toContain('"c0"');
  });

  it('keeps the ground when the last one steps off it', () => {
    const alone = addCharacter({ ...cellar }, 'c0');
    expect(removeCombatant(alone, alone.combatants[0].id)).toMatchObject({ mapSeed: 'CELLAR', combatants: [], round: 0 });
  });
});
