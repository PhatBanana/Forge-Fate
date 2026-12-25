import { describe, expect, it } from 'vitest';
import { emptyCampaigns, hydrateCampaigns } from './campaign';
import { waitingChoices } from './components/sections';
import { loadMonsters } from './data/monsters';
import { analyze } from './engine/analyze';
import { blankBuild, deriveBuild } from './engine/character';
import { dungeonFrom } from './engine/dungeon';
import { forecast } from './engine/forecast';
import { overspends } from './engine/legality';
import { walkMap } from './engine/path';
import { walkable } from './engine/sight';
import type { EncounterState } from './encounter';
import { ADVENTURE, ROAD, STEPS, TITLE, journalOf, places, pregens, setTable } from './firstGame';
import { TEXT_LIMIT, TITLE_LIMIT } from './journal';
import { enterScene, scenesOf } from './scenes';
import { hydrateRoster } from './storage';
import { fighter, rosterOf, wizard } from './test/factories';
import { waysHere } from './ways';

/* §221. The evening has to work the first time: nobody running it will know
   how to mend it. */
/** What a new user has: one sheet with nothing on it. */
const starter = () => rosterOf(blankBuild('2014'));
const all = await loadMonsters();
const RULES = ['2014', '2024'] as const;
const finder = (ruleset: '2014' | '2024') => (id: string) => all[ruleset].find((m) => m.id === id);
const key = ({ x, y }: { x: number; y: number }) => `${x},${y}`;
const ground = (e: EncounterState, open: boolean) => ({
  dungeon: dungeonFrom(e.mapSeed!, e.mapSize!, e.mapRooms!, open ? { ...e.mapLayout!, gates: [] } : e.mapLayout),
  terrain: e.terrain ?? {},
  elevation: e.elevation ?? {},
});

describe.each(RULES)('the ready-made characters, %s', (ruleset) => {
  it.each(pregens(ruleset).map(({ build }) => [build.name, build] as const))('%s is finished and legal', (_, build) => {
    const ctx = deriveBuild(build);
    expect(waitingChoices(ctx)).toEqual([]);
    expect(overspends(ctx)).toEqual([]);
    expect(analyze(ctx).filter((f) => f.severity === 'error')).toEqual([]);
  });
});

describe.each(RULES)('the two places, %s', (ruleset) => {
  const [mill, chapel] = places(ruleset, finder(ruleset));

  it('has every monster, waiting, on ground it can stand on', () => {
    expect([mill.combatants.length, chapel.combatants.length]).toEqual([4, 3]);
    for (const place of [mill, chapel]) {
      const squares = place.combatants.map((c) => key(c.at!));
      expect(new Set(squares).size).toBe(squares.length);
      for (const c of place.combatants) {
        expect(c.kind === 'monster' && c.dormant).toBe(true);
        expect(walkable(ground(place, true), c.at!)).toBe(true);
      }
    }
  });

  it('lets the party walk to all of it once the doors are open', () => {
    const outside = walkMap(ground(mill, true), ROAD[0], 2000).cost;
    const inside = walkMap(ground(chapel, true), STEPS[1], 2000).cost;
    for (const at of [...ROAD.slice(1), STEPS[0], ...mill.combatants.map((c) => c.at!)]) expect(outside.has(key(at))).toBe(true);
    for (const at of [{ x: 15, y: 3 }, { x: 23, y: 13 }, ...chapel.combatants.map((c) => c.at!)]) expect(inside.has(key(at))).toBe(true);
  });

  it('keeps the kobolds and the miller shut in until then, and the steps free', () => {
    const outside = walkMap(ground(mill, false), ROAD[0], 2000).cost;
    expect(outside.has(key(STEPS[0]))).toBe(true);
    for (const c of mill.combatants) expect(outside.has(key(c.at!))).toBe(false);
    expect(walkMap(ground(chapel, false), STEPS[1], 2000).cost.has('15,3')).toBe(false);
  });

  it('is winnable, one fight at a time', () => {
    const party = pregens(ruleset).map(({ build }) => {
      const ctx = deriveBuild(build);
      return {
        name: build.name,
        ac: ctx.ac.total,
        hp: ctx.hp.total,
        dprAt: (ac: number) => ctx.dpr.curve.find((p) => p.ac === ac)?.sustained ?? ctx.dpr.sustained,
      };
    });
    const find = finder(ruleset);
    const fights = [mill.combatants, chapel.combatants.slice(0, 2), chapel.combatants.slice(2)];
    for (const fight of fights) {
      const monsters = fight.flatMap((c) => (c.kind === 'monster' ? [{ monster: find(c.monsterId)!, hp: c.maxHp }] : []));
      const seen = forecast({ party, monsters })!;
      expect(seen.roundsToClear!).toBeLessThan(seen.roundsToDrop!);
    }
  });
});

describe('the journal', () => {
  it('keeps every part inside its limits, with the secret apart from the words', () => {
    const entries = journalOf(1);
    expect(entries).toHaveLength(ADVENTURE.filter((p) => p.kind).length);
    for (const { title, text, secret } of entries) {
      expect(title.length).toBeLessThanOrEqual(TITLE_LIMIT);
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(TEXT_LIMIT);
      expect(secret).toBeTruthy();
      expect(text).not.toContain(secret);
    }
  });
});

describe('setting the table', () => {
  it('starts a new user with four characters, two scenes and nothing else', () => {
    const { roster, campaigns } = setTable(starter(), emptyCampaigns(), '2014', [], finder('2014'));
    expect(roster.entries.map((e) => e.build.name)).toEqual(pregens('2014').map((p) => p.build.name));
    expect(roster.activeId).toBe(roster.entries[0].id);
    expect(scenesOf(roster).scenes.map((s) => s.name)).toEqual(['The mill at Low Sallow', 'The drowned chapel']);
    expect(roster.encounter!.combatants.filter((c) => c.kind === 'character').map((c) => c.at)).toEqual(ROAD.slice(0, 4));
    const campaign = campaigns.campaigns.find((c) => c.id === campaigns.activeId)!;
    expect(campaign.name).toBe(TITLE);
    expect(campaign.partyIds).toEqual(roster.entries.map((e) => e.id));
    expect(campaign.journal).toHaveLength(journalOf().length);
  });

  it('joins the steps at both ends', () => {
    const { roster } = setTable(starter(), emptyCampaigns(), '2024', [], finder('2024'));
    const [down] = waysHere(roster);
    expect([down.to.name, down.at]).toEqual(['The drowned chapel', STEPS[0]]);
    const [up] = waysHere(enterScene(roster, down.to.id));
    expect([up.to.name, up.at]).toEqual(['The mill at Low Sallow', STEPS[1]]);
  });

  it('comes back from storage as it went in', () => {
    const { roster, campaigns } = setTable(starter(), emptyCampaigns(), '2024', [], finder('2024'));
    const again = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
    // Storage writes an empty list of boons on every sheet, and nothing else.
    for (const e of roster.entries) e.build.awardedBoonIds = [];
    expect(again(hydrateRoster(again(roster)))).toEqual(again(roster));
    expect(again(hydrateCampaigns(again(campaigns)))).toEqual(again(campaigns));
  });

  it('plays with your own characters and keeps the fight you had', () => {
    const before = rosterOf(fighter(), wizard());
    const old = setTable(before, emptyCampaigns(), '2014', [], finder('2014'));
    const who = [before.entries[1].id];
    const { roster } = setTable(old.roster, old.campaigns, '2014', who, finder('2014'));
    expect(roster.entries).toHaveLength(6);
    expect(roster.activeId).toBe(who[0]);
    expect(scenesOf(roster).scenes).toHaveLength(4);
    expect(roster.encounter!.combatants.filter((c) => c.kind === 'character')).toHaveLength(1);
  });
});
