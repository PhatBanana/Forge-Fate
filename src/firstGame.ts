import { addCampaign, updateCampaign } from './campaign';
import type { CampaignFile } from './campaign';
import type { Monster } from './data/monsters';
import { applyDungeon } from './dungeons';
import type { DungeonMapFields } from './dungeons';
import { addCharacter as addFighter, emptyEncounter, placeCombatant } from './encounter';
import type { EncounterState, Square } from './encounter';
import { addLight } from './encounterLights';
import { blankBuild } from './engine/character';
import type { JournalEntry, JournalKind } from './journal';
import { addScene, enterScene, removeScene, scenesOf } from './scenes';
import { setDormant } from './monsterInstance';
import { activeEncounter, addCharacter, isPristine, newId } from './storage';
import type { Roster } from './storage';
import type { ElevationMap, TerrainKind, TerrainMap } from './terrain';
import type { Build, Ruleset } from './types';
import { groundOf } from './ways';

/**
 * §221: a first game, for a table that has never had one.
 *
 * An evening's adventure, four people to play it with, two maps and what is on
 * them. The words are this project's own. The monsters are the SRD's and are
 * looked up by id, so the numbers are never copied here.
 *
 * `ADVENTURE` is the one telling of it: the screen prints it, and the journal
 * is made from the same parts, so the two cannot come to disagree.
 *
 * Only the lazy screen may import this. None of it belongs in first paint.
 */
export const TITLE = 'The bell under the mill';

// ------------------------------------------------------------------ the words

/** One part of the evening, in the order it is played. */
export interface Part {
  title: string;
  /** What the journal files it under. A part without one is only for the DM. */
  kind?: JournalKind;
  /** Said to the players, and what the journal hands them. */
  read?: string;
  /** For the DM. */
  notes: string[];
  /** The short of it, for the journal's private notes. */
  secret?: string;
}

export const ADVENTURE: Part[] = [
  {
    title: 'What is going on',
    notes: [
      'Ninety years ago the village of Low Sallow dammed its stream to make a millpond. The water covered an old chapel, and Osk, the sexton, who would not leave it. He has been down there since, dead, and kept quiet by the water.',
      'Five days ago four hungry kobolds saw something silver shining at the bottom of the pond. They opened the sluice at the mill and let the water out. Now the chapel is dry. Every day at dusk Osk rings his bell, and the dead of the chapel get up to hear the service.',
      'Wilmot Crake, the miller, went down with a candle to see. The dead got up behind him. He has been locked in the vestry for two days with half a cheese. The kobolds are too frightened to go down for the silver and too hungry to leave, so they have barred themselves into the mill.',
      'Nobody in this story is very wicked. Most of it can be talked through, and the players should be allowed to try.',
    ],
  },
  {
    title: 'Find the miller',
    kind: 'quest',
    read: 'The stream at Low Sallow stopped five days ago. Two days ago the miller, Wilmot Crake, went to find out why and did not come home. Reeve Anselma Pike will pay 10 gold pieces to each of you to bring him back and get the water running.',
    notes: [
      'Begin here, on the road, with the job already taken. Read the box, let everybody say who they are and what they look like, and ask each player one question: what do you need the money for?',
      'The mill is on the table when the game opens, with the party on the road west of it.',
    ],
    secret: 'Mark this done when Crake is home and the water is back, or the players have settled it some other way. 10 gp each from Pike.',
  },
  {
    title: 'Reeve Anselma Pike',
    kind: 'person',
    read: 'The reeve of Low Sallow. Short of sleep, short of patience, and fond of the miller, though she would not say so.',
    notes: [
      'Pike walked the party as far as the bend in the road and will go no further. She knows that the pond is empty, that a bell has been ringing at dusk, and that there is no bell in Low Sallow.',
      'If she is asked about the pond, she remembers her grandmother saying there was a chapel under it. She has torn a page out of the parish book and brought it with her. Give the players the page.',
    ],
    secret: 'Knows about the bell at dusk. Has the torn page. Will go up to 15 gp each if somebody asks nicely.',
  },
  {
    title: 'A page from the parish book',
    kind: 'handout',
    read: 'The water was let in upon St. Aldith\'s this morning. All was carried out that could be carried, save the bell, which Osk the sexton would not give up. He says the service is not finished and he will ring until it is. We called to him until the water was at the door. God forgive us, we could still hear it at supper.',
    notes: ['This is how the players learn Osk\'s name and what he wants. It matters at the end. If they never ask Pike, let them find a copy pinned up in the mill.'],
    secret: 'Osk wants the service finished. Anybody who works that out can end the last fight without a fight.',
  },
  {
    title: 'The mill',
    kind: 'place',
    read: 'The road ends at a timber mill with its wheel standing still. Behind it, where there ought to be a pond, there is a wide bowl of cracked mud, and in the middle of the mud a flight of stone steps goes down into the dark. The mill door is shut. Something inside knocks over a bucket, and something else tells it to hush.',
    notes: [
      'The front door is barred from the inside, and the app keeps it locked until you unlock it in the Field drawer. Ask how they get in. Breaking it down is a DC 12 Strength check. There is a back door on the pond side that is only shut, for anybody who walks round to look.',
      'Listening at the wall, DC 10 Wisdom (Perception): four small voices arguing in Draconic about a cheese.',
      'Four kobolds are inside. They stay out of the turn order until somebody can see them. If they are attacked they fight, badly, and once two have fallen the rest drop their weapons and ask to be let go.',
      'If they are talked to, they are glad of it. DC 12 Charisma (Persuasion), or no roll at all if somebody offers them food. Snik does the talking.',
      'The sluice is a wheel on the back wall. Turning it is a DC 12 Strength check, and the pond takes an hour to fill. Crake is still down there, so doing it now is a bad idea. Say so if the players do not know it.',
    ],
    secret: 'Front door barred: DC 12 Strength, then unlock it in the Field drawer. Back door is only shut. Kobolds: DC 12 Persuasion, or food. The sluice wheel is on the back wall, DC 12 Strength, an hour to fill the pond.',
  },
  {
    title: 'Snik',
    kind: 'person',
    read: 'A kobold with one good eye and a miller\'s apron, worn as a cloak. Speaks for the other three whether they like it or not.',
    notes: [
      'Snik speaks Draconic and enough Common to haggle. What Snik wants is something to eat and a way out of the valley that does not go past the chapel.',
      'For that, Snik tells them three true things. The miller shut himself behind the little door on the north side. The floor drops away in the passage before the bell. One of the carved walls on the south side is not a wall.',
      'Snik\'s three friends are Pip, Old Marrow and the other Pip.',
    ],
    secret: 'Trades for food: Crake is behind the north door, the floor drops in the passage, one carved wall on the south side is a door.',
  },
  {
    title: 'A breath before the steps',
    notes: [
      'If the party fought in the mill, this is the place for a short rest. The button is in the Prep drawer, and there is no hurry until dusk.',
      'When they are ready, walk one of them onto the steps in the mud. Take the party through comes up, and the second map opens with everybody at the foot of the stairs.',
    ],
  },
  {
    title: 'The drowned chapel',
    kind: 'place',
    read: 'It smells of the bottom of a pond. At the foot of the steps there is a small bare room, and a passage leads out of it into a long hall of green stone, with pillars down both sides and rows of benches grown over with weed. Water drips. Two people are sitting on the front benches with their backs to you, quite still. Somewhere past them there is a light the colour of old ice.',
    notes: [
      'It is dark down here. The first of the party is already carrying a lit torch. You can light one for anybody else in the Field drawer.',
      'The two on the benches are skeletons. They get up when somebody comes near, and they fight until they are broken.',
      'The north door is the vestry, and it is locked from the inside.',
      'The carved wall on the south side, DC 13 Intelligence (Investigation), or no roll if Snik told them: it swings in on a small room. Reveal room 4 in the Field drawer. Inside, in a chest, are two potions of healing and 30 gold pieces in old coin.',
      'In the passage to the east, one flagstone is loose. Anybody going along it carefully who makes a DC 12 Wisdom (Perception) check sees it, and can step over. The app calls out when somebody stands on it: DC 12 Dexterity saving throw, or 1d6 bludgeoning damage from the drop.',
    ],
    secret: 'Two skeletons on the front benches. South wall, DC 13 Investigation: reveal room 4 (2 potions of healing, 30 gp). Loose flagstone in the east passage: DC 12 Perception to see, DC 12 Dex save or 1d6.',
  },
  {
    title: 'Wilmot Crake',
    kind: 'person',
    read: 'The miller of Low Sallow. A large, floury man, who has had two days in the dark to think about what he would say if somebody came.',
    notes: [
      'Crake opens the vestry when somebody living knocks. Unlock the north door in the Field drawer. He has no token, because he is staying exactly where he is until the hall is clear.',
      'He has heard the bell twice now and says the same thing each time he is asked: the one ringing it is not angry. He sounds as if he is waiting for somebody.',
      'He knows how the sluice works, and with his help it needs no roll.',
    ],
    secret: 'In the vestry, unhurt and very hungry. Says the ringer sounds as if he is waiting. Works the sluice without a roll.',
  },
  {
    title: 'The bell',
    kind: 'place',
    read: 'The passage opens on a round room, and the cold light is coming from the bell. It is silver, no bigger than a bucket, and it is hanging over an altar from nothing at all. A thin man in a rotted cassock has both hands on the rope. He turns round. He has been dead for a long time. He looks past you, at the door, as if there ought to be more of you.',
    notes: [
      'This is Osk, and he is a ghoul. Give the players a moment to speak before anybody rolls initiative.',
      'If they fight him, his claws can paralyze anybody who is not an elf. If somebody goes down, he drags the body to a bench and sits it up straight, and goes back for the next. He is filling the church. That gives the others a round to help.',
      'If they finish the service, he stops. Anybody can do it who thinks of it: a prayer, a hymn, the last line of the parish page, or only sitting down on a bench and saying amen. DC 12 Intelligence (Religion) or Charisma (Performance), and no roll at all if it was a good idea well said. Osk lets go of the rope, says "Mind the step", and is bones.',
      'The bell can be taken. It is worth 100 gold pieces, and it will ring at dusk wherever it is.',
    ],
    secret: 'Osk is a ghoul. A finished service ends it: DC 12 Religion or Performance, or no roll for a good idea. He sits the fallen on a bench instead of killing them. The bell is worth 100 gp and rings at dusk.',
  },
  {
    title: 'How it ends',
    notes: [
      'Bring Crake up, turn the sluice, and watch the water come back over the steps. Pike pays. If the kobolds are still about, the mill could use four more pairs of hands.',
      'If the bell went back under the water, that is the end of it. If it is in somebody\'s pack, stop the evening at dusk, with everybody at the inn, and let them hear it ring. That is the start of the second game.',
      'End the fight, then open After and pay out the experience. Then ask everybody at the table what they liked best. It is the most useful thing you will hear as a DM.',
    ],
  },
];

/** What to press, for somebody who has not run one of these before. */
export const RUNNING: { title: string; text: string }[] = [
  {
    title: 'Read it through once.',
    text: 'You do not have to remember it. Every part the players meet is in the Journal, with your notes under it.',
  },
  {
    title: 'Set the table.',
    text: 'Use a laptop or a tablet, because the battle screen does not fit a phone held upright. The button above puts both maps, the monsters, the characters and the journal where they belong. A fight you already have on the table is set aside with your other scenes.',
  },
  {
    title: 'Let the players in.',
    text: 'If they have phones, open Prep on the battle screen, find The table, and open one. They scan the code and pick a character. If they do not, print the character sheets and roll real dice.',
  },
  {
    title: 'Read the box, then ask what they do.',
    text: 'The words in a box are for reading out. Then stop talking. When somebody tries something that might fail, pick the ability that fits and ask for a roll. DC 10 is easy, 12 is fair, 15 is hard.',
  },
  {
    title: 'Hand things over as they find them.',
    text: 'In the Journal, Give it to the party puts the words on every phone. Your notes stay with you.',
  },
  {
    title: 'When a fight starts, let the app keep the turns.',
    text: 'Press Start the fight, and End turn when each one is done. If you do not know a rule, decide something fair, say it out loud and look it up tomorrow.',
  },
];

// ----------------------------------------------------------------- the people

const PEOPLE: Record<Ruleset, Partial<Build>[]> = {
  '2014': [
    {
      name: 'Marrek Thorn',
      raceId: 'human',
      backgroundId: 'soldier',
      classes: [{ classId: 'fighter', level: 1 }],
      baseScores: { str: 15, dex: 13, con: 13, int: 8, wis: 13, cha: 11 },
      weapons: { mainHandId: 'longsword', magicBonus: {} },
      skillIds: ['perception', 'survival'],
      classOptionIds: ['defense'],
      languages: ['Dwarvish'],
    },
    {
      name: 'Ysolde Kettleblack',
      raceId: 'dwarf-hill',
      backgroundId: 'acolyte',
      classes: [{ classId: 'cleric', level: 1, subclassId: 'life' }],
      baseScores: { str: 14, dex: 10, con: 14, int: 8, wis: 15, cha: 10 },
      weapons: { mainHandId: 'mace', magicBonus: {} },
      skillIds: ['medicine', 'persuasion'],
      languages: ['Celestial', 'Giant'],
      spellIds: ['sacred-flame', 'guidance', 'light', 'guiding-bolt', 'healing-word', 'sanctuary', 'shield-of-faith'],
    },
    {
      name: 'Tam Quickwater',
      raceId: 'halfling-lightfoot',
      backgroundId: 'criminal',
      classes: [{ classId: 'rogue', level: 1 }],
      baseScores: { str: 8, dex: 15, con: 14, int: 13, wis: 12, cha: 10 },
      weapons: { mainHandId: 'shortsword', offHandId: 'dagger', magicBonus: {} },
      skillIds: ['acrobatics', 'investigation', 'perception', 'sleight-of-hand'],
      expertiseIds: ['stealth', 'investigation'],
    },
    {
      name: 'Ilvane Ashgrove',
      raceId: 'elf-high',
      backgroundId: 'sage',
      classes: [{ classId: 'wizard', level: 1 }],
      baseScores: { str: 8, dex: 14, con: 14, int: 15, wis: 12, cha: 8 },
      weapons: { mainHandId: 'quarterstaff', magicBonus: {} },
      skillIds: ['investigation', 'insight'],
      languages: ['Draconic', 'Dwarvish', 'Sylvan'],
      spellIds: ['fire-bolt', 'mage-hand', 'light', 'magic-missile', 'sleep', 'shield', 'mage-armor', 'detect-magic', 'burning-hands'],
      preparedIds: ['magic-missile', 'sleep', 'shield', 'mage-armor'],
    },
  ],
  '2024': [
    {
      name: 'Marrek Thorn',
      raceId: 'human-2024',
      backgroundId: 'soldier-2024',
      classes: [{ classId: 'fighter', level: 1 }],
      baseScores: { str: 15, dex: 12, con: 15, int: 8, wis: 13, cha: 8 },
      backgroundAsi: { mode: '2+1', picks: ['str', 'con'] },
      originFeatIds: ['savage-attacker', 'tough'],
      weapons: { mainHandId: 'longsword', magicBonus: {} },
      skillIds: ['perception', 'survival', 'insight'],
      classOptionIds: ['defense'],
      masteryIds: ['longsword', 'shortsword', 'light-crossbow'],
      languages: ['Dwarvish', 'Giant'],
    },
    {
      name: 'Ysolde Kettleblack',
      raceId: 'dwarf-2024',
      backgroundId: 'acolyte-2024',
      classes: [{ classId: 'cleric', level: 1 }],
      baseScores: { str: 14, dex: 10, con: 14, int: 8, wis: 15, cha: 10 },
      backgroundAsi: { mode: '2+1', picks: ['wis', 'cha'] },
      originFeatIds: ['magic-initiate'],
      weapons: { mainHandId: 'mace', magicBonus: {} },
      skillIds: ['medicine', 'persuasion'],
      classOptionIds: ['protector'],
      languages: ['Dwarvish', 'Giant'],
      spellIds: ['sacred-flame', 'guidance', 'light', 'guiding-bolt', 'healing-word', 'bless', 'cure-wounds'],
    },
    {
      name: 'Tam Quickwater',
      raceId: 'halfling-2024',
      backgroundId: 'criminal-2024',
      classes: [{ classId: 'rogue', level: 1 }],
      baseScores: { str: 8, dex: 15, con: 14, int: 13, wis: 12, cha: 10 },
      backgroundAsi: { mode: '2+1', picks: ['dex', 'int'] },
      originFeatIds: ['alert'],
      weapons: { mainHandId: 'shortsword', offHandId: 'dagger', magicBonus: {} },
      skillIds: ['acrobatics', 'investigation', 'perception', 'persuasion'],
      expertiseIds: ['stealth', 'investigation'],
      masteryIds: ['shortsword', 'dagger'],
      languages: ['Halfling', 'Goblin'],
    },
    {
      name: 'Ilvane Ashgrove',
      raceId: 'elf-high-2024',
      backgroundId: 'sage-2024',
      classes: [{ classId: 'wizard', level: 1 }],
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      backgroundAsi: { mode: '2+1', picks: ['int', 'con'] },
      originFeatIds: ['magic-initiate'],
      weapons: { mainHandId: 'quarterstaff', magicBonus: {} },
      skillIds: ['investigation', 'insight', 'perception'],
      languages: ['Elvish', 'Draconic'],
      spellIds: ['fire-bolt', 'mage-hand', 'light', 'magic-missile', 'sleep', 'shield', 'mage-armor', 'detect-magic', 'burning-hands'],
      preparedIds: ['magic-missile', 'sleep', 'shield', 'mage-armor'],
    },
  ],
};

/** By place in the list, and the same under both sets of rules. */
const KIT: { armorId: string; shield: boolean; gear: string[]; blurb: string; notes: string }[] = [
  {
    armorId: 'chain-mail',
    shield: true,
    gear: ['pack-explorers'],
    blurb: 'Fighter. Stands in front and is hard to move.',
    notes: 'Ten years a soldier, and good at the parts that were not fighting: finding water, reading a road, knowing when to leave. Owes money to somebody patient.',
  },
  {
    armorId: 'scale-mail',
    shield: true,
    gear: ['pack-priests', 'amulet'],
    blurb: 'Cleric. Puts people back on their feet.',
    notes: 'Kept the lamps in a mountain temple until it ran out of people to keep them for. Believes the dead are owed good manners. Hums when frightened.',
  },
  {
    armorId: 'leather',
    shield: false,
    gear: ['pack-burglars', 'thieves-tools'],
    blurb: 'Rogue. Goes first, quietly, and has a look.',
    notes: 'Has never stolen from anybody who would miss it, and has a long and detailed opinion on who that is. Cannot leave a locked door alone.',
  },
  {
    armorId: 'none',
    shield: false,
    gear: ['pack-scholars', 'spellbook', 'component-pouch'],
    blurb: 'Wizard. Fragile, and worth protecting.',
    notes: 'Left the college over a footnote. Writes everything down. Would rather understand the thing at the end of the corridor than be safe from it.',
  },
];

export interface Pregen {
  build: Build;
  blurb: string;
}

export function pregens(ruleset: Ruleset): Pregen[] {
  return PEOPLE[ruleset].map((person, i) => {
    const blank = blankBuild(ruleset);
    const { armorId, shield, gear, blurb, notes } = KIT[i];
    return {
      blurb,
      build: {
        ...blank,
        ...person,
        defenses: { ...blank.defenses, armorId, shield },
        gear: gear.map((gearId) => ({ gearId, quantity: 1 })),
        notes,
      },
    };
  });
}

// ----------------------------------------------------------------- the ground

type Rect = [x: number, y: number, w: number, h: number];

function fill(into: Record<string, TerrainKind>, kind: TerrainKind, ...rects: Rect[]): void {
  for (const [x, y, w, h] of rects)
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) into[`${x + i},${y + j}`] = kind;
}
const spots = (into: Record<string, TerrainKind>, kind: TerrainKind, ...at: [number, number][]) =>
  fill(into, kind, ...at.map(([x, y]): Rect => [x, y, 1, 1]));

const at = (x: number, y: number): Square => ({ x, y });

/** Where the steps are: the mud outside, and the foot of the stairs. */
export const STEPS: [Square, Square] = [at(30, 12), at(2, 13)];
/** Up to eight of them, on the road. */
export const ROAD: Square[] = [at(7, 12), at(7, 13), at(6, 12), at(6, 13), at(5, 12), at(5, 13), at(4, 12), at(4, 13)];

function theMill(kobold: string): DungeonMapFields {
  const terrain: Record<string, TerrainKind> = {};
  fill(terrain, 'grass', [3, 3, 30, 21]);
  fill(terrain, 'earth', [3, 12, 13, 2], [25, 13, 2, 1], [27, 7, 6, 12]);
  fill(terrain, 'planks', [16, 8, 9, 8]);
  spots(terrain, 'tree', [4, 4], [7, 6], [11, 4], [5, 18], [9, 21], [14, 20], [21, 21], [25, 4], [18, 4], [30, 21]);
  spots(terrain, 'bush', [6, 5], [12, 6], [8, 19], [13, 18], [22, 19], [28, 4]);
  fill(terrain, 'fence', [6, 10, 6, 1], [6, 15, 6, 1]);
  spots(terrain, 'cart', [13, 10]);
  spots(terrain, 'well', [12, 16]);
  spots(terrain, 'rubble', [28, 9], [31, 16], [29, 17], [32, 8]);
  spots(terrain, 'pillar', [18, 10]);
  spots(terrain, 'crates', [16, 8], [17, 8], [16, 15]);
  spots(terrain, 'barrel', [22, 15], [23, 15], [16, 9]);
  spots(terrain, 'bed', [24, 8]);
  spots(terrain, 'table', [22, 8]);
  const elevation: Record<string, number> = {};
  for (let x = 27; x < 33; x++) for (let y = 7; y < 19; y++) elevation[`${x},${y}`] = -1;
  // Down the bank from the back door, and down again into the dark.
  spots(terrain, 'stairs', [27, 13], [STEPS[0].x, STEPS[0].y]);
  return {
    mapSeed: 'low-sallow-mill',
    mapSize: 'small',
    mapRooms: 0,
    terrain: terrain as TerrainMap,
    elevation: elevation as ElevationMap,
    layout: {
      rooms: [{ id: 1, x: 3, y: 3, w: 30, h: 21 }],
      corridors: [],
      doors: [],
      traps: [],
      walls: [
        { x: 16, y: 8, w: 9, h: 0 },
        { x: 16, y: 16, w: 9, h: 0 },
        { x: 16, y: 8, w: 0, h: 4 },
        { x: 16, y: 14, w: 0, h: 2 },
        { x: 25, y: 8, w: 0, h: 5 },
        { x: 25, y: 14, w: 0, h: 2 },
        // The miller's own room.
        { x: 21, y: 8, w: 0, h: 2 },
        { x: 21, y: 11, w: 0, h: 1 },
        { x: 21, y: 12, w: 4, h: 0 },
      ],
      gates: [
        { x: 16, y: 12, w: 0, h: 2, locked: true },
        { x: 25, y: 13, w: 0, h: 1 },
        { x: 21, y: 10, w: 0, h: 1 },
      ],
    },
    denizens: [at(19, 13), at(18, 14), at(20, 10), at(23, 10)].map((where) => ({ monsterId: kobold, at: where })),
  };
}

function theChapel(skeleton: string, ghoul: string): DungeonMapFields {
  const terrain: Record<string, TerrainKind> = {};
  spots(terrain, 'stairs', [2, 12], [2, 13], [2, 14]);
  for (const x of [11, 14, 17]) spots(terrain, 'pillar', [x, 9], [x, 17]);
  for (const x of [12, 15, 18]) fill(terrain, 'bench', [x, 10, 1, 2], [x, 15, 1, 2]);
  spots(terrain, 'water', [9, 7], [10, 7], [9, 8], [20, 18], [20, 19], [19, 19], [10, 16]);
  spots(terrain, 'rubble', [4, 11], [16, 13], [9, 19], [26, 9], [31, 17]);
  spots(terrain, 'bookcase', [12, 2], [13, 2]);
  spots(terrain, 'table', [16, 2]);
  spots(terrain, 'chest', [13, 23]);
  spots(terrain, 'altar', [30, 13]);
  spots(terrain, 'pillar', [27, 9], [27, 17]);
  spots(terrain, 'statue', [31, 9], [32, 17]);
  fill(terrain, 'bench', [26, 11, 1, 2], [26, 15, 1, 2]);
  const elevation: Record<string, number> = {};
  for (let x = 29; x < 32; x++) for (let y = 11; y < 16; y++) elevation[`${x},${y}`] = 1;
  spots(terrain, 'stairs', [29, 13]);
  return {
    mapSeed: 'st-aldiths',
    mapSize: 'small',
    mapRooms: 0,
    terrain: terrain as TerrainMap,
    elevation: elevation as ElevationMap,
    layout: {
      // The notes call the hidden one room 4, so the order matters.
      rooms: [
        { id: 1, x: 2, y: 11, w: 4, h: 5 },
        { id: 2, x: 9, y: 7, w: 12, h: 13 },
        { id: 3, x: 12, y: 2, w: 6, h: 3 },
        { id: 4, x: 12, y: 20, w: 3, h: 4, hidden: true },
        { id: 5, x: 25, y: 8, w: 8, h: 11 },
      ],
      corridors: [
        { points: [at(5, 13), at(9, 13), at(9, 13)] },
        { points: [at(14, 4), at(14, 7), at(14, 7)] },
        { points: [at(20, 13), at(25, 13), at(25, 13)] },
      ],
      doors: [],
      traps: [{ x: 23, y: 13, note: 'a loose flagstone. DC 12 Dexterity saving throw, or 1d6 bludgeoning damage from the drop.' }],
      gates: [{ x: 14, y: 6, w: 1, h: 0, locked: true }],
    },
    lights: [
      { label: 'The bell', at: at(30, 13), bright: 5, dim: 15 },
      { label: 'Crake\'s candle', at: at(15, 3), bright: 5, dim: 5 },
    ],
    denizens: [
      { monsterId: skeleton, at: at(19, 10) },
      { monsterId: skeleton, at: at(19, 16) },
      { monsterId: ghoul, at: at(30, 12) },
    ],
  };
}

const MONSTERS: Record<Ruleset, { kobold: string; skeleton: string; ghoul: string }> = {
  '2014': { kobold: 'kobold', skeleton: 'skeleton', ghoul: 'ghoul' },
  '2024': { kobold: '2024:kobold-warrior', skeleton: '2024:skeleton', ghoul: '2024:ghoul' },
};

/** Both places, as they are before anybody comes. */
export function places(ruleset: Ruleset, monsterOf: (id: string) => Monster | undefined): [EncounterState, EncounterState] {
  const { kobold, skeleton, ghoul } = MONSTERS[ruleset];
  const laid = (map: DungeonMapFields, ambientLight: 'bright' | 'dark') => {
    const ground = applyDungeon({ ...emptyEncounter(), fog: true, ambientLight }, map, monsterOf);
    return ground.combatants.reduce((now, c) => setDormant(now, c.id, true), ground);
  };
  return [laid(theMill(kobold), 'bright'), laid(theChapel(skeleton, ghoul), 'dark')];
}

// ---------------------------------------------------------- setting the table

/** The parts the journal keeps, in the order they come up. */
export const journalOf = (now = Date.now()): JournalEntry[] =>
  ADVENTURE.flatMap(({ title, kind, read, secret }) =>
    kind ? [{ id: newId(), kind, title, text: read ?? '', at: now, ...(secret && { secret }) }] : [],
  );

export interface TableSet {
  roster: Roster;
  campaigns: CampaignFile;
}

/**
 * Everything the evening needs, in one go. `who` is the characters already on
 * the roster who are playing. With nobody, the four ready-made ones come.
 * A fight that was on the table is set aside with the other scenes.
 */
export function setTable(
  before: Roster,
  campaigns: CampaignFile,
  ruleset: Ruleset,
  who: string[],
  monsterOf: (id: string) => Monster | undefined,
): TableSet {
  let roster = before;
  let party = who;
  if (!party.length) {
    // The blank sheet every new roster opens with is nobody's character.
    if (isPristine(roster)) roster = { ...roster, entries: [] };
    const already = new Set(roster.entries.map((e) => e.id));
    for (const { build } of pregens(ruleset)) roster = addCharacter(roster, build);
    party = roster.entries.filter((e) => !already.has(e.id)).map((e) => e.id);
  }
  // The table plays by the rules of whoever is open.
  roster = { ...roster, activeId: party[0] };

  const { scenes, here } = scenesOf(roster);
  const old = activeEncounter(roster);
  const bare = scenes.length === 1 && !old.combatants.length && !old.terrain && !old.mapLayout && !old.mapSeed && !old.mapArt;

  const [mill, chapel] = places(ruleset, monsterOf);
  let outside = mill;
  party.forEach((id, i) => {
    const seat = `c${outside.nextSeq}`;
    outside = addFighter(outside, id);
    if (ROAD[i]) outside = placeCombatant(outside, seat, ROAD[i]);
    if (i === 0) outside = addLight(outside, { label: 'Torch', carriedBy: seat, bright: 20, dim: 20 });
  });

  const first = addScene(roster, 'The mill at Low Sallow', mill);
  const second = addScene(first.roster, 'The drowned chapel', chapel);
  roster = { ...enterScene(second.roster, first.id), encounter: outside };
  if (bare) roster = removeScene(roster, here);
  roster = {
    ...roster,
    ways: [
      ...(roster.ways ?? []),
      {
        id: newId(),
        ends: [
          { scene: first.id, at: STEPS[0], ground: groundOf(mill) },
          { scene: second.id, at: STEPS[1], ground: groundOf(chapel) },
        ],
      },
    ],
  };

  const file = addCampaign(campaigns, TITLE);
  return {
    roster,
    campaigns: updateCampaign(file, file.activeId!, (c) => ({ ...c, partyIds: party, journal: journalOf() })),
  };
}
