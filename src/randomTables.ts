import { defaultRng, parseNotation, rollNotation } from './engine/dice';
import type { Notation, Rng } from './engine/dice';
import { read, write } from './persist';
import { newId } from './storage';

/**
 * §228: the DM's own random tables.
 *
 * A table is kept as the words it was typed or pasted as, one row to a line,
 * and read when it is rolled. So it can be mended like any text, and one copied
 * out of a book the DM owns needs no form filled in. The app ships a few of its
 * own writing and nobody else's.
 */
export interface RandomTable {
  id: string;
  name: string;
  /** What to roll, when it is not one die the size of the table. */
  dice?: string;
  text: string;
}

export const TABLE_NAME_LIMIT = 60;
export const TABLE_TEXT_LIMIT = 20_000;
export const MOST_TABLES = 200;
/** A table that names a table that names a table, and there it stops. */
const DEEPEST = 4;
const MOST_THROWN = 100;
const BIGGEST_DIE = 1000;

interface Row {
  from: number;
  to: number;
  text: string;
}

export interface ReadTable {
  rows: Row[];
  dice: Notation | null;
  /** How it will be rolled: `d20`, `2d6`. */
  label: string;
  /** What is wrong with it, for whoever is writing it. */
  problem: string | null;
}

// `7`, `1-3`, `01–05`, `96-00`, and a mark after it or none.
const NUMBERED = /^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?(?:\s*([.:)|])\s*|\s+)(\S.*)$/;
/** The way a d100 table writes a hundred. */
const place = (digits: string) => (/^0+$/.test(digits) ? 10 ** digits.length : Number(digits));

const fair = ({ terms }: Notation) =>
  terms.length > 0 && terms.every((t) => t.count >= 1 && t.count <= MOST_THROWN && t.die >= 1 && t.die <= BIGGEST_DIE);

function gapIn(rows: Row[], least: number, most: number): string | null {
  let next = least;
  for (const row of [...rows].sort((a, b) => a.from - b.from)) {
    if (row.to < row.from) return `${row.from} to ${row.to} runs backwards.`;
    if (row.from > next) return `Nothing is written for ${next}${row.from - 1 > next ? ` to ${row.from - 1}` : ''}.`;
    if (row.from < next) return row.from < least ? `The dice never come to ${row.from}.` : `${row.from} is on two rows.`;
    next = row.to + 1;
  }
  if (next <= most) return `Nothing is written for ${next}${most > next ? ` to ${most}` : ''}.`;
  return next > most + 1 ? `The dice never come to ${next - 1}.` : null;
}

/** The rows, and the dice that pick one. */
export function readTable({ text, dice: asked = '' }: Pick<RandomTable, 'text' | 'dice'>): ReadTable {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const given = asked.trim() ? parseNotation(asked) : null;
  const dice = given && fair(given) ? given : null;
  const least = dice ? dice.terms.reduce((n, t) => n + t.count, dice.modifier) : 1;
  const most = dice ? dice.terms.reduce((n, t) => n + t.count * t.die, dice.modifier) : 0;
  const unread = asked.trim() && !dice ? `"${asked.trim()}" is not dice this can roll. Try d20 or 2d6.` : null;

  const found = lines.map((line) => NUMBERED.exec(line));
  if (lines.length && found.every((m) => m !== null)) {
    const rows = found.map(([, a, b, , words]) => ({ from: place(a), to: place(b ?? a), text: words }));
    const top = dice ? most : Math.max(...rows.map((r) => r.to));
    const gap = gapIn(rows, least, top);
    // "3 goblins" and "2 wolves" are rows that begin with a number, and no
    // numbering. A range or a mark after the number says that it is one.
    if (!gap || found.some(([, , b, mark]) => b || mark)) {
      return {
        rows,
        dice: dice ?? { terms: [{ count: 1, die: Math.min(top, BIGGEST_DIE) }], modifier: 0 },
        label: dice ? asked.trim() : `d${top}`,
        problem: unread ?? gap,
      };
    }
  }
  const rows = lines.map((words, i) => ({ from: least + i, to: least + i, text: words }));
  return {
    rows,
    dice: dice ?? (rows.length ? { terms: [{ count: 1, die: rows.length }], modifier: 0 } : null),
    label: dice ? asked.trim() : rows.length ? `d${rows.length}` : '',
    problem: unread ?? (dice && rows.length ? gapIn(rows, least, most) : null),
  };
}

const DICE_IN_TEXT = /(?<![\w+-])(\d{0,3}d\d{1,4}(?:[+-](?:\d{0,3}d\d{1,4}|\d{1,4}))*)(?:\s*[x×*]\s*(\d{1,6}))?(?!\w)/gi;
const TABLE_IN_TEXT = /\[([^[\]]+)\]/g;
const called = (name: string) => name.trim().toLowerCase();

function fill(text: string, tables: RandomTable[], rng: Rng, depth: number): string {
  // The pieces around a named table are filled in before it is rolled into
  // them, so its own numbers are never read as dice a second time.
  let out = '';
  let last = 0;
  const dice = (words: string) =>
    words.replace(DICE_IN_TEXT, (whole, notation: string, by?: string) => {
      const thrown = parseNotation(notation);
      if (!thrown || !fair(thrown)) return whole;
      return String(Math.max(0, rollNotation(thrown, rng).total) * Number(by ?? 1));
    });
  for (const m of text.matchAll(TABLE_IN_TEXT)) {
    const other = depth < DEEPEST ? tables.find((t) => called(t.name) === called(m[1])) : undefined;
    if (!other) continue;
    out += dice(text.slice(last, m.index)) + pick(other, tables, rng, depth + 1).text;
    last = m.index + m[0].length;
  }
  return out + dice(text.slice(last));
}

function pick(table: RandomTable, tables: RandomTable[], rng: Rng, depth: number): { total: number; text: string } {
  const { rows, dice } = readTable(table);
  if (!dice || !rows.length) return { total: 0, text: 'This table has no rows yet.' };
  const { total } = rollNotation(dice, rng);
  const row = rows.find((r) => total >= r.from && total <= r.to);
  return { total, text: row ? fill(row.text, tables, rng, depth) : `Nothing is written for ${total}.` };
}

/** One roll: the row it came to, with its own dice thrown and tables rolled. */
export const rollTable = (table: RandomTable, tables: RandomTable[], rng: Rng = defaultRng) =>
  pick(table, tables, rng, 0);

/** Words cut to fit a line of chat, between words where there is a gap. */
export function inPieces(text: string, most: number): string[] {
  const pieces: string[] = [];
  let rest = text.trim();
  while (rest.length > most) {
    const gap = rest.lastIndexOf(' ', most);
    const cut = gap > most / 2 ? gap : most;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return rest ? [...pieces, rest] : pieces;
}

// ------------------------------------------------------------- where they live

const KEY = 'dnd-forge:random-tables:v1';

export function loadTables(): RandomTable[] {
  try {
    const list = (JSON.parse(read(KEY) ?? '{}') as { tables?: unknown } | null)?.tables;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (t): t is RandomTable =>
          !!t && typeof t === 'object' && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.text === 'string',
      )
      .slice(0, MOST_TABLES)
      .map(({ id, name, dice, text }) => ({
        id,
        name: name.slice(0, TABLE_NAME_LIMIT),
        text: text.slice(0, TABLE_TEXT_LIMIT),
        ...(typeof dice === 'string' && dice ? { dice: dice.slice(0, 20) } : {}),
      }));
  } catch {
    return [];
  }
}

export const saveTables = (tables: RandomTable[]): void => write(KEY, JSON.stringify({ tables }));

export const blankTable = (): RandomTable => ({ id: newId(), name: '', text: '' });

/** Three to start from, written for this app. They show each thing a row can do. */
export const exampleTables = (): RandomTable[] =>
  [
    {
      name: 'On the road',
      text: `1-6: Nothing but weather
7-9: 1d4+1 pilgrims, going the other way in a hurry
10-12: A cart with a broken wheel. Its owner says it was not an accident
13-14: Fresh tracks of 2d4 riders, leaving the road
15-16: A shrine somebody has cleaned this morning
17-18: A toll gate that was not here last month. They want 2d6 silver each
19: A camp, still warm. Left behind: [In their pockets]
20: Whoever has been following the party for 1d3 days makes a mistake`,
    },
    {
      name: 'In their pockets',
      text: `2d6 copper and a button that matches nothing they wear
A key with a paper tag. The ink has run
Half a letter that asks for more time
A carved bone whistle. Dogs hate it
3d6 silver, sewn into a hem
A list of 1d4+2 names, one of them crossed out
Dried apple and a very good knife
A pressed flower that only grows underground`,
    },
    {
      name: 'What they heard',
      dice: '2d6',
      text: `2: The well has been dry for a year, and somebody still draws water from it
3-4: A bell rings under the lake when it freezes
5-6: The miller pays in old coins and will not say where he digs
7: There is work for anybody with a sword and no questions
8-9: Nobody has seen the ferryman without his hood since spring
10-11: Two families have both buried the same man
12: The party's own names, and what they are said to have done`,
    },
  ].map((t) => ({ id: newId(), ...t }));
