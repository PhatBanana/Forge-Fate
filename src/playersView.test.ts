import { mapNameOf } from './mapArt';
import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { EncounterState, MonsterCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { dungeonFrom, corridorSquares, MAP_SIZES } from './engine/dungeon';
import type { DungeonLayout } from './engine/dungeon';
import { seen } from './engine/furniture';
import { eachSees, lightingOf, together } from './fightSight';
import { fixtureMonster, viewOf } from './test/fight';
import { addScene } from './scenes';
import { addWay } from './ways';
import { fighter, rosterOf, wizard } from './test/factories';
import type { PlayersBoard } from './playersView';
import {
  boardDungeon,
  boardToSend,
  encounterFor,
  knownFor,
  ownBoard,
  isStepAsk,
  ownFight,
  playersView,
  readBoard,
  whoSteps,
} from './playersView';
import { mapsWith, packSquares, unpackSquares } from './squares';
import { squaresOf } from './engine/storeys';
import { keyOf } from './terrain';
import type { Token } from './components/DungeonMap';

/**
 * §170. What leaves the DM's screen.
 *
 * Two rooms and a hall: the party in the west one, an ogre in the east one
 * round a corner, a secret vault, and a trap in each room.
 */
const LAYOUT: DungeonLayout = {
  rooms: [
    { id: 1, x: 1, y: 1, w: 6, h: 6 },
    { id: 2, x: 20, y: 15, w: 6, h: 6 },
    { id: 3, x: 1, y: 20, w: 3, h: 3, hidden: true },
  ],
  corridors: [{ points: [{ x: 6, y: 3 }, { x: 22, y: 3 }, { x: 22, y: 15 }] }],
  doors: [
    { x: 6, y: 3 },
    { x: 22, y: 15, locked: true },
  ],
  traps: [
    { x: 5, y: 5, note: 'SECRET-NOTE poison dart' },
    { x: 21, y: 16, note: 'SECRET-NOTE pit' },
  ],
};

const tokenOf = (enc: EncounterState): Token[] =>
  enc.combatants
    .filter((c) => c.at)
    .map((c) => ({
      id: c.id,
      label: 'T',
      at: c.at!,
      kind: c.kind,
      title: c.kind === 'monster' ? `${c.label} — ${c.hp}/${c.maxHp}` : 'Somebody — 9/9',
      odds: '65%',
      targetable: true,
    }));

function fight(change: (enc: EncounterState) => EncounterState = (e) => e, fog = true): Roster {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 5 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  enc = addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.5 });
  const [a, b, ogre, goblin] = enc.combatants;
  enc = placeCombatant(enc, a.id, { x: 2, y: 2 });
  enc = placeCombatant(enc, b.id, { x: 3, y: 5 });
  enc = placeCombatant(enc, ogre.id, { x: 23, y: 18 });
  enc = placeCombatant(enc, goblin.id, { x: 4, y: 2 });
  enc = { ...enc, mapSize: 'small', mapSeed: 'SECRET-SEED', mapLayout: LAYOUT, ...(fog ? { fog } : {}) };
  return updateEncounter(rosterOf(fighter(), wizard()), change(enc));
}

function share(roster: Roster, moves = true, dress: (token: Token) => Token = (t) => t) {
  const view = viewOf(roster);
  const enc = view.encounter;
  const dungeon = seen(dungeonFrom('x', 'small', 0, enc.mapLayout), enc.revealed);
  const sight = { dungeon, terrain: enc.terrain ?? {}, elevation: enc.elevation ?? {} };
  const { litAt, gloom } = lightingOf(enc, dungeon);
  const each = eachSees(view, sight, dungeon, litAt);
  return playersView({
    view,
    sight,
    visible: together(each),
    each,
    gloom,
    tokens: tokenOf(enc).map(dress),
    moves,
    secret: new Set(['1,20', '2,21']),
  });
}

const running = (enc: EncounterState) => nextTurn(enc).encounter;
const named = (enc: EncounterState, label: string) =>
  enc.combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.label === label)!;
const change = (enc: EncounterState, label: string, to: Partial<MonsterCombatant>) => ({
  ...enc,
  combatants: enc.combatants.map((c) => (c === named(enc, label) ? { ...c, ...to } : c)),
});

describe('§229: weather', () => {
  it('goes to every phone, and to each on a map of its own', () => {
    const { board } = share(fight((enc) => ({ ...running(enc), apart: true, weather: 'rain' })));
    const read = readBoard(JSON.parse(JSON.stringify(board)))!;
    expect(read.weather).toBe('rain');
    expect(ownBoard(read, 'c0').weather).toBe('rain');
    expect(readBoard({ ...board, weather: { id: 'rain' } })!.weather).toBeUndefined();
  });
});

describe('§227: drawings', () => {
  const ink = (id: string, from: string | null, ...squares: number[]) => ({
    id, from, by: 'x', tint: 0, line: squares.map((n) => n * 16 + 8),
  });
  const sent = (...drawings: ReturnType<typeof ink>[]) => share(fight((enc) => ({ ...running(enc), drawings }))).board;
  const ids = (board: ReturnType<typeof sent>) => (board.drawings ?? []).map((s) => s.id);

  it('sends lines on ground the party knows, and not the ones round the ogre', () => {
    const board = sent(ink('here', null, 2, 2, 5, 3), ink('there', null, 21, 17, 24, 19), ink('across', 'c0', 2, 2, 24, 19));
    expect(ids(board)).toEqual(['here']);
    expect(ids(readBoard(JSON.parse(JSON.stringify(board)))!)).toEqual(['here']);
  });

  it('keeps the DM’s line in a secret room back even with no fog', () => {
    const vault = (from: string | null) => ink(from ?? 'dm', from, 1, 20, 2, 21);
    const roster = fight((enc) => ({ ...enc, drawings: [vault(null), vault('c0')] }), false);
    expect(ids(share(roster).board)).toEqual(['c0']);
  });

  it('keeps one player’s ground from another when the maps are apart', () => {
    const enc = fight((e) => {
      const far = placeCombatant(e, e.combatants[1].id, { x: 21, y: 18 });
      return { ...running(far), apart: true, drawings: [ink('west', null, 2, 2, 5, 3), ink('east', null, 21, 17, 24, 19)] };
    });
    const { board } = share(enc);
    expect(ids(board)).toEqual(['west', 'east']);
    expect(ids(ownBoard(board, 'c0'))).toEqual(['west']);
    expect(ids(ownBoard(board, 'c1'))).toEqual(['east']);
  });

  it('takes an ask to draw or rub out, and no forged one', () => {
    const ask = (draw: unknown) => isStepAsk({ rosterId: 'c0', to: { x: 1, y: 1 }, draw });
    expect([undefined, {}, { id: 'a' }, { id: 'a', line: [1, 2, 3, 4] }].map(ask)).toEqual([true, true, true, true]);
    expect([null, 'x', { id: 4 }, { line: [1, 2, 3, 4] }, { id: 'a', line: [1, 2, 3] }].some(ask)).toBe(false);
  });
});

describe('§218: a map for each player', () => {
  // The wizard goes round to the ogre's room; the fighter stays with the goblin.
  const split = (enc: EncounterState): EncounterState => {
    const [, b] = enc.combatants;
    return { ...running(placeCombatant(enc, b.id, { x: 21, y: 18 })), apart: true };
  };
  const names = (board: ReturnType<typeof share>['board']) => board.tokens.map((t) => t.title.split(' ')[0]);
  const size = MAP_SIZES.small;

  it('is not sent at all until the DM asks for it', () => {
    const { board } = share(fight((enc) => ({ ...split(enc), apart: undefined })));
    expect(board.own).toBeUndefined();
    expect(ownBoard(board, 'c0')).toBe(board);
  });

  it('shows each the monsters and rooms in their own sight', () => {
    const { board, roster } = share(fight(split));
    expect(names(board)).toEqual(expect.arrayContaining(['Goblin', 'Ogre']));
    const [near, far] = ['c0', 'c1'].map((id) => ownBoard(board, id));
    expect(names(near)).toContain('Goblin');
    expect(names(near)).not.toContain('Ogre');
    expect(names(far)).toContain('Ogre');
    expect(names(far)).not.toContain('Goblin');
    expect(near.tokens).toHaveLength(2);
    expect(far.tokens).toHaveLength(2);
    expect(near.layout.rooms).not.toEqual(far.layout.rooms);
    expect(Object.keys(near.own!)).toEqual(['c0']);
    // And the turn order beside it.
    const order = JSON.stringify(ownFight(near, activeEncounter(roster)));
    expect(order).toContain('Goblin');
    expect(order).not.toContain('Ogre');
  });

  it('survives the wire, and cutting it twice is cutting it once', () => {
    const { board } = share(fight(split));
    const read = readBoard(JSON.parse(JSON.stringify(board)))!;
    const mine = ownBoard(read, 'c0');
    expect(read.own).toEqual(board.own);
    expect(mine.fog).toEqual(ownBoard(board, 'c0').fog);
    expect(ownBoard(mine, 'c0')).toEqual(mine);
  });

  it('remembers ground, and keeps it from the friend who was not there', () => {
    const board = share(fight((enc) => ({ ...split(enc), mapped: { c0: packSquares(['12,12'], size) } }))).board;
    const has = (id: string) => unpackSquares(ownBoard(board, id).fog!.explored, size);
    expect(has('c0').has('12,12')).toBe(true);
    expect(has('c1').has('12,12')).toBe(false);
  });

  it('leaves somebody who is down their own square, and a stranger nothing', () => {
    const up = fight(split);
    const roster = updatePlay(up, 'c1', { ...up.entries[1].play, currentHp: 0 });
    const { board } = share(roster);
    const down = ownBoard(board, 'c1');
    expect([...unpackSquares(down.fog!.visible, size)]).toEqual(['21,18']);
    expect(down.tokens).toHaveLength(1);
    expect(ownBoard(board, 'nobody').tokens).toEqual([]);
  });

  it('knows its own ground or the party’s, as the DM has it', () => {
    const enc = { ...fight().encounter!, explored: ['1,1'], mapped: { c0: packSquares(['2,2'], size) } };
    const dungeon = dungeonFrom('x', 'small', 0, LAYOUT);
    const seenNow = new Set(['3,3']);
    expect([...knownFor(enc, dungeon, seenNow, 'c0')!].sort()).toEqual(['1,1', '3,3']);
    expect([...knownFor({ ...enc, apart: true }, dungeon, seenNow, 'c0')!].sort()).toEqual(['2,2', '3,3']);
    expect(knownFor(enc, dungeon, null, 'c0')).toBeNull();
  });
});

describe('§218: what each has mapped', () => {
  const size = { width: 10, height: 10 };
  const sees = (of: Record<string, string[]>) => new Map(Object.entries(of).map(([id, keys]) => [id, new Set(keys)]));
  const read = (maps: Record<string, string> | undefined, id: string) => [...unpackSquares(maps![id], size)].sort();

  it('starts an old save from the party’s map, and a latecomer from nothing', () => {
    const first = mapsWith(undefined, sees({ a: ['1,1'], b: ['2,2'] }), size, ['5,5']);
    expect(read(first, 'a')).toEqual(['1,1', '5,5']);
    expect(read(first, 'b')).toEqual(['2,2', '5,5']);
    const next = mapsWith(first, sees({ c: ['3,3'] }), size, ['5,5']);
    expect(read(next, 'c')).toEqual(['3,3']);
    expect(read(next, 'a')).toEqual(['1,1', '5,5']);
  });

  it('is the same object when nothing is new, or the effect would never rest', () => {
    const maps = mapsWith(undefined, sees({ a: ['1,1'] }), size);
    expect(mapsWith(maps, sees({ a: ['1,1'] }), size)).toBe(maps);
    expect(mapsWith(undefined, sees({}), size, ['5,5'])).toBeUndefined();
  });
});

describe('what never leaves the DM’s screen', () => {
  it('§189: the maps they are not on, by name or otherwise', () => {
    const { roster: all } = addScene(fight(), 'SECRET-LAIR', { ...emptyEncounter(), mapSeed: 'SECRET-SEED-2' });
    const { roster } = share(all);
    expect(JSON.stringify(roster)).not.toContain('SECRET');
    expect(Object.keys(roster).sort()).toEqual(['activeId', 'encounter', 'entries']);
  });

  it('the seed, notes, log, afflictions, unsprung traps and unseen monsters', () => {
    const { roster, board } = share(
      fight((enc) => ({
        ...change(enc, 'Goblin', { note: 'SECRET-NOTE the spy', usesSpent: { x: 1 } }),
        log: [{ id: 1, text: 'SECRET-LOG' }],
        delve: { name: 'SECRET-DELVE' } as never,
        objective: { kind: 'SECRET-OBJECTIVE' } as never,
        tally: { 'SECRET-TALLY': {} as never },
      })),
    );
    const sent = JSON.stringify({ encounter: roster.encounter, board });
    expect(sent).not.toContain('SECRET');
    expect(sent).not.toContain('Ogre');
    expect(sent).not.toContain('ogre');
    expect(sent).toContain('Goblin');
  });

  it('§197: keeps monster turn slots on the DM’s screen', () => {
    const { roster } = share(fight((enc) => change(enc, 'Goblin', { actionSpent: true, bonusActionSpent: true })));
    const goblin = named(roster.encounter!, 'Goblin');
    expect(goblin).not.toHaveProperty('actionSpent');
    expect(goblin).not.toHaveProperty('bonusActionSpent');
  });

  it('a field nobody has thought about yet', () => {
    const { roster } = share(fight((enc) => ({ ...enc, somethingNew: 'SECRET' }) as EncounterState));
    expect(Object.keys(roster.encounter!).sort()).toEqual([
      'combatants',
      'nextSeq',
      'round',
      'turnIndex',
    ]);
  });

  it('how many hit points a monster has', () => {
    const wounded = (hp: number) =>
      named(encounterFor(activeEncounter(fight((e) => change(e, 'Goblin', { hp }))), null), 'Goblin').hp;
    const { maxHp } = named(activeEncounter(fight()), 'Goblin');
    expect([maxHp, Math.floor(maxHp / 2), 1, 0].map(wounded)).toEqual([2, 1, 1, 0]);
    const { board } = share(fight());
    expect(board.tokens.find((t) => t.kind === 'monster')!.title).toBe('Goblin');
  });

  it('somebody hiding in plain sight, with the fog on or off', () => {
    for (const fog of [true, false]) {
      const { roster, board } = share(fight((e) => change(e, 'Goblin', { hidden: 17 }), fog));
      expect(JSON.stringify([roster.encounter, board])).not.toContain('Goblin');
    }
  });

  it('whose turn it is, when it is somebody unseen', () => {
    const { roster } = share(fight((e) => running(change(e, 'Ogre', { initiative: 30 }))));
    expect(roster.encounter!.round).toBe(1);
    expect(roster.encounter!.turnIndex).toBe(-1);
  });
});

describe('the picture under the map (§175)', () => {
  const art = [{ id: 'abcdef12', x: 0, y: 0, w: 30, h: 24 }];
  const withArt = (enc: EncounterState) => ({ ...enc, mapArt: art });

  it('is named on the board, and kept off the wire', () => {
    const { board, roster, art: found } = share(fight(withArt));
    expect(board.art).toBe(mapNameOf(art));
    expect(board.art).not.toContain('abcdef12');
    expect(activeEncounter(roster)).not.toHaveProperty('mapArt');
    expect(found!.squares.has('2,2')).toBe(true);
    // Round the corner, and in the vault.
    expect(found!.squares.has('23,18')).toBe(false);
    expect(readBoard(JSON.parse(JSON.stringify(board)))!.art).toBe(board.art);
  });

  it('still leaves out a room nobody has found with the fog off', () => {
    const { squares } = share(fight(withArt, false)).art!;
    expect(squares.has('23,18')).toBe(true);
    expect(squares.has('1,20') || squares.has('2,21')).toBe(false);
  });

  it('is absent from a map without one', () => {
    expect(share(fight())).not.toHaveProperty('art');
  });
});

describe('the place, as far as it is known', () => {
  it('leaves out rooms, halls and doors nobody has found', () => {
    const { board } = share(fight());
    expect(board.layout.rooms.map((r) => r.id)).toEqual([1]);
    expect(board.layout.doors).toEqual([{ x: 6, y: 3, locked: undefined }]);
    // The hall turns south out of sight; its far leg is not sent.
    const hall = board.layout.corridors.flatMap(corridorSquares);
    expect(hall.length).toBeGreaterThan(0);
    expect(hall.every((s) => s.y === 3)).toBe(true);
  });

  it('cuts a half-seen room to the part that was seen', () => {
    const explored = ['20,15', '21,15', '20,16'];
    const { board } = share(fight((e) => ({ ...e, explored })));
    expect(board.layout.rooms.find((r) => r.id === 2)).toEqual({ id: 2, x: 20, y: 15, w: 2, h: 2 });
  });

  it('sends the whole place with the fog off, secrets still out', () => {
    const { board } = share(fight(undefined, false));
    expect(board.layout.rooms.map((r) => r.id)).toEqual([1, 2]);
    expect(board.layout.traps).toEqual([]);
    expect(board.fog).toBeNull();
    expect(board.tokens).toHaveLength(4);
  });

  it('shows a sprung trap, without the DM’s words for it', () => {
    const { board } = share(fight((e) => ({ ...e, sprung: ['5,5'] })));
    expect(board.layout.traps).toEqual([{ x: 5, y: 5, note: undefined }].map(({ x, y }) => ({ x, y })));
  });

  it('§190: shows a way out they have found, and not where it goes', () => {
    const { roster, id } = addScene(fight(), 'SECRET-CRYPT', emptyEncounter());
    const found = addWay(addWay(addWay(roster, id, { x: 3, y: 2 }), id, { x: 22, y: 17 }), id, { x: 2, y: 21 });
    const { board, roster: sent } = share(found);
    expect(board.ways).toEqual([{ x: 3, y: 2 }]);
    expect(JSON.stringify([board, sent])).not.toMatch(/SECRET-CRYPT/);
    expect(readBoard(JSON.parse(JSON.stringify(board)))!.ways).toEqual(board.ways);
    // The one in the vault nobody has found stays out with the fog off too.
    const open = updateEncounter(found, { ...activeEncounter(found), fog: false });
    expect(share(open).board.ways).toEqual([{ x: 3, y: 2 }, { x: 22, y: 17 }]);
  });

  it('gives each character their own eyes', () => {
    // A wall between them: the fighter cannot see what the wizard sees.
    const terrain = Object.fromEntries([1, 2, 3, 4, 5, 6].map((x) => [`${x},4`, 'wall' as const]));
    const { board } = share(fight((e) => ({ ...e, terrain })));
    const { width, height } = boardDungeon(board);
    const [mine, theirs] = ['c0', 'c1'].map((id) => unpackSquares(board.eyes[id], { width, height }));
    expect(mine.has('4,2')).toBe(true);
    expect(theirs.has('4,2')).toBe(false);
    expect(theirs.has('2,6')).toBe(true);
    expect(mine.has('2,6')).toBe(false);
  });
});

describe('where they may walk', () => {
  const tilesOf = (roster: Roster, moves = true) => share(roster, moves).board.steps?.tiles;

  it('lights the active character’s ground, and only what is explored', () => {
    const steps = share(fight(running)).board.steps!;
    expect(steps.combatantId).toBe(activeEncounter(fight(running)).combatants[0].id);
    expect(steps.tiles.length).toBeGreaterThan(10);
    expect(steps.tiles.some((t) => t.at.y > 7)).toBe(false);
    expect(steps.tiles.some((t) => t.at.x === 4 && t.at.y === 2)).toBe(false); // the goblin's
  });

  it('does not leave a goblin-shaped hole where one is hiding', () => {
    const tiles = tilesOf(fight((e) => running(change(e, 'Goblin', { hidden: 17 }))))!;
    expect(tiles.some((t) => t.at.x === 4 && t.at.y === 2)).toBe(true);
  });

  it('offers no Dash once the action is spent', () => {
    const roster = fight(running);
    const play = roster.entries[0].play;
    const spent = updatePlay(roster, 'c0', { ...play, turn: { ...play.turn, action: true, moved: 20 } });
    expect(tilesOf(updatePlay(roster, 'c0', { ...play, turn: { ...play.turn, moved: 20 } }))!.some((t) => t.dash)).toBe(true);
    expect(tilesOf(spent)!.some((t) => t.dash)).toBe(false);
  });

  it('nothing at all when the DM is moving the tokens, or on a monster’s turn', () => {
    expect(tilesOf(fight(running), false)).toBeUndefined();
    expect(tilesOf(fight((e) => running(change(e, 'Goblin', { initiative: 30 }))))).toBeUndefined();
  });

  it('says who may step and why not', () => {
    const enc = activeEncounter(fight(running));
    const ask = (rosterId: string, moves = true) => whoSteps(enc, { rosterId, to: { x: 1, y: 1 } }, moves);
    expect(ask('c0')).toHaveProperty('mover');
    expect(ask('c1')).toEqual({ why: 'It is not your turn.' });
    expect(ask('nobody')).toEqual({ why: 'You are not on the map yet.' });
    expect(ask('c0', false)).toHaveProperty('why');
    // Outside a fight nobody waits for a turn.
    expect(whoSteps(activeEncounter(fight()), { rosterId: 'c1', to: { x: 1, y: 1 } }, true)).toHaveProperty('mover');
  });
});

describe('the board off the wire', () => {
  it('survives the trip', () => {
    const { board } = share(fight(running));
    expect(readBoard(JSON.parse(JSON.stringify(board)))).toEqual(
      readBoard(board),
    );
    expect(readBoard(JSON.parse(JSON.stringify(board)))!.tokens).toHaveLength(board.tokens.length);
  });

  it('§224: a small board goes as it always has, and a full one is packed', () => {
    const { board } = share(fight());
    expect(boardToSend(board)).toBe(board);
    const every = <T>(value: (i: number) => T) =>
      Object.fromEntries(
        Array.from(squaresOf({ ...MAP_SIZES.giant, storeys: 8 }), (at, i) => [keyOf(at), value(i)]),
      ) as Record<string, T>;
    const kinds = ['floor', 'pillar', 'water', 'rubble'] as const;
    const full: PlayersBoard = {
      ...board,
      size: 'giant',
      layout: { ...board.layout, storeys: 8 },
      terrain: every((i) => kinds[i % 4]),
      elevation: every((i) => (i % 5) + 1),
      gloom: every((i) => (i % 2 ? 'dim' : 'dark')),
    };
    // Half of what a relay carries, `MAX_FRAME` in relay/limits.mjs.
    const sent = JSON.stringify(boardToSend(full));
    expect(sent.length).toBeLessThan(500_000);
    const back = readBoard(JSON.parse(sent))!;
    expect(back.terrain).toEqual(full.terrain);
    expect(back.elevation).toEqual(full.elevation);
    expect(back.gloom).toEqual(full.gloom);
    expect(readBoard({ ...JSON.parse(sent), packed: { terrain: { floor: 7, lava2: 'AAAA' } } })!.terrain).toEqual({});
  });

  it('packs squares and gives them back', () => {
    const keys = new Set(['0,0', '7,0', '8,0', '35,26', '12,13']);
    expect(unpackSquares(packSquares(keys, { width: 36, height: 27 }), { width: 36, height: 27 })).toEqual(keys);
    expect(unpackSquares('not base64!', { width: 36, height: 27 })).toEqual(new Set());
  });

  it('refuses what is not a board, and drops the parts that are not', () => {
    const { board } = share(fight());
    expect(readBoard(null)).toBeNull();
    expect(readBoard({ ...board, size: 'toString' })).toBeNull();
    expect(readBoard({ ...board, layout: 7 })).toBeNull();
    const poisoned = readBoard({
      ...board,
      tokens: [{ id: 'x' }, null, ...board.tokens],
      zones: [{ id: 'z', squares: 'all' }],
      gloom: { '1,1': 'pitch' },
      eyes: { c0: 4 },
      steps: { combatantId: 'a', tiles: [{ at: null }] },
    })!;
    expect(poisoned.tokens).toHaveLength(board.tokens.length);
    expect(poisoned.zones).toEqual([]);
    expect(poisoned.gloom).toEqual({});
    expect(poisoned.eyes).toEqual({});
    expect(poisoned.steps!.tiles).toEqual([]);
  });
});

describe('§178: more than one storey', () => {
  /** A cellar under the west room, stairs at 4,4, and the ogre down there. */
  const storeyed = (flights: { x: number; y: number }[], fog = true) =>
    fight((enc) => {
      const deep = placeCombatant(enc, named(enc, 'Ogre').id, { x: 1005, y: 5 });
      return {
        ...deep,
        mapLayout: {
          ...LAYOUT,
          rooms: [...LAYOUT.rooms, { id: 4, x: 1002, y: 2, w: 6, h: 6 }],
          storeys: 3,
          flights,
        },
      };
    }, fog);

  it('says nothing of a storey until its stairs are seen', () => {
    const { board, roster } = share(storeyed([{ x: 22, y: 18 }]));
    expect(board.layout).not.toHaveProperty('storeys');
    expect(board.layout).not.toHaveProperty('flights');
    expect(JSON.stringify([board, roster.encounter])).not.toMatch(/"x":1\d\d\d/);
  });

  it('seeing stairs is knowing where they come out, and nothing around it', () => {
    const { board } = share(storeyed([{ x: 4, y: 4 }]));
    // Two, not three: the deepest is nobody's business yet.
    expect(board.layout).toMatchObject({ storeys: 2, flights: [{ x: 4, y: 4 }] });
    expect(board.layout.rooms.find((r) => r.id === 4)).toEqual({ id: 4, x: 1004, y: 4, w: 1, h: 1 });
    expect(board.tokens.some((t) => /Ogre/.test(t.title))).toBe(false);
    const { explored, visible } = readBoard(JSON.parse(JSON.stringify(board)))!.fog!;
    const size = { width: 36, height: 27, storeys: 2 };
    expect([...unpackSquares(explored, size)].filter((key) => key.startsWith('10'))).toEqual(
      expect.arrayContaining(['1004,4']),
    );
    expect(unpackSquares(visible, size).has('1004,4')).toBe(false);
  });

  it('and the first step onto it can be asked for', () => {
    const roster = storeyed([{ x: 4, y: 4 }]);
    const { board } = share(updateEncounter(roster, running(activeEncounter(roster))));
    expect(board.steps!.tiles.map((t) => `${t.at.x},${t.at.y}`)).toContain('1004,4');
    expect(board.steps!.tiles.some((t) => t.at.x > 1004)).toBe(false);
  });
});

describe('faces on the shared board (§216)', () => {
  const src = (id: string) => `data:image/jpeg;base64,${id}`;
  const dress = (token: Token) => ({ ...token, portrait: src(token.title.split(' ')[0]) });

  it('go by a made-up name, and only for a token they can see', () => {
    const roster = fight();
    const { board, faces } = share(roster, true, dress);
    // The ogre is round the corner, so neither it nor its picture is there.
    expect(Object.values(faces).sort()).toEqual([src('Goblin'), src('Somebody')].sort());
    expect(JSON.stringify(board)).not.toContain('data:image');
    const goblin = board.tokens.find((t) => t.kind === 'monster')!;
    expect(faces[goblin.face!]).toBe(src('Goblin'));
    expect(goblin.face).toMatch(/^[a-z0-9]{1,12}$/);
    // The same picture keeps its name, or every step would send it again.
    expect(share(roster, true, dress).faces).toEqual(faces);
  });

  it('are nothing for a token without one', () => {
    const { board, faces } = share(fight());
    expect(faces).toEqual({});
    expect(board.tokens.some((t) => 'face' in t)).toBe(false);
  });

  it('never come in the board itself', () => {
    const { board } = share(fight());
    const forged = { ...board, tokens: board.tokens.map((t) => ({ ...t, portrait: 'https://example.com/x.png' })) };
    expect(readBoard(JSON.parse(JSON.stringify(forged)))!.tokens.some((t) => t.portrait)).toBe(false);
    const shaped = { ...board, tokens: board.tokens.map((t) => ({ ...t, figure: 'data:model/x-forge-mini;base64,AAAA', miniSource: 'private-model' })) };
    expect(readBoard(JSON.parse(JSON.stringify(shaped)))!.tokens.some((t) => t.figure || t.miniSource)).toBe(false);
  });

  it('and a miniature goes the same way, after the pictures (§274)', () => {
    const model = (id: string) => `data:model/x-forge-mini;base64,${id}`;
    const both = (token: Token) => ({ ...dress(token), figure: model(token.title.split(' ')[0]), miniSource: 'private-model' });
    const { board, faces } = share(fight(), true, both);
    // Nobody can see the ogre, so nobody is sent what it looks like.
    expect(Object.values(faces).slice(0, 2).sort()).toEqual([src('Goblin'), src('Somebody')].sort());
    expect(Object.values(faces).slice(2).sort()).toEqual([model('Goblin'), model('Somebody')].sort());
    expect(JSON.stringify(board)).not.toContain('data:');
    expect(JSON.stringify(board)).not.toContain('private-model');
    const goblin = readBoard(JSON.parse(JSON.stringify(board)))!.tokens.find((t) => t.kind === 'monster')!;
    expect(faces[goblin.shape!]).toBe(model('Goblin'));
    expect(faces[goblin.face!]).toBe(src('Goblin'));
  });
});
