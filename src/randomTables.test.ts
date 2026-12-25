// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { exampleTables, inPieces, loadTables, readTable, rollTable, saveTables } from './randomTables';
import type { RandomTable } from './randomTables';

const table = (text: string, dice?: string, name = 'T'): RandomTable => ({ id: name, name, text, ...(dice ? { dice } : {}) });
/** Dice that come up as asked: `[face, sides]`. */
const faces = (...list: [number, number][]) => {
  let at = 0;
  return () => {
    const [face, sides] = list[at++];
    return (face - 0.5) / sides;
  };
};

describe('§228 reading a table', () => {
  it('gives plain rows an even chance each', () => {
    const read = readTable(table('Fog\n\n  Rain \r\nSun'));
    expect(read.label).toBe('d3');
    expect(read.rows.map((r) => r.text)).toEqual(['Fog', 'Rain', 'Sun']);
    expect(read.problem).toBeNull();
  });

  it('reads the numbers in front, however a book writes them', () => {
    for (const text of ['1-3: a\n4: b', '1–3 a\n4 b', '1. a\n2) b\n3-4 | c', '01-03 a\n04 b']) {
      expect(readTable(table(text)).label).toBe('d4');
      expect(readTable(table(text)).problem).toBeNull();
    }
    expect(readTable(table('01-95 a\n96-00 b')).label).toBe('d100');
  });

  it('does not take a count of goblins for a number on the table', () => {
    const read = readTable(table('3 goblins\n2 wolves'));
    expect(read.label).toBe('d2');
    expect(read.rows[0].text).toBe('3 goblins');
  });

  it('says what is missing, doubled or out of reach', () => {
    expect(readTable(table('1-3: a\n6: b')).problem).toBe('Nothing is written for 4 to 5.');
    expect(readTable(table('1-3: a\n3-4: b')).problem).toBe('3 is on two rows.');
    expect(readTable(table('3-1: a')).problem).toBe('3 to 1 runs backwards.');
    expect(readTable(table('1: a\n2-12: b', '2d6')).problem).toBe('The dice never come to 1.');
    expect(readTable(table('2-13: b', '2d6')).problem).toBe('The dice never come to 13.');
    expect(readTable(table('2-11: b', '2d6')).problem).toBe('Nothing is written for 12.');
    expect(readTable(table('a\nb', 'lots')).problem).toMatch(/not dice/);
    expect(readTable(table('a\nb', '900d6')).problem).toMatch(/not dice/);
  });
});

describe('§228 rolling one', () => {
  it('finds the row, and throws the dice in it', () => {
    const t = table('1-3: nothing\n4-6: 2d4+1 wolves and 1d6 x 10 gold, DC 12');
    expect(rollTable(t, [t], faces([5, 6], [2, 4], [3, 4], [4, 6]))).toEqual({
      total: 5,
      text: '6 wolves and 40 gold, DC 12',
    });
  });

  it('adds dice to dice in a row', () => {
    const t = table('1d4+1d6+2 rats');
    expect(rollTable(t, [t], faces([1, 1], [2, 4], [3, 6])).text).toBe('7 rats');
  });

  it('adds up the dice it was given', () => {
    const t = table('2-6: low\n7: seven\n8-12: high', '2d6');
    expect(rollTable(t, [t], faces([3, 6], [4, 6]))).toEqual({ total: 7, text: 'seven' });
  });

  it('rolls a table named in brackets, and leaves a name it does not know', () => {
    const loot = table('a ring', undefined, 'Loot');
    const t = table('A chest: [loot], [who?]');
    expect(rollTable(t, [t, loot], () => 0).text).toBe('A chest: a ring, [who?]');
  });

  it('stops when a table names itself', () => {
    const t = table('again [T]');
    expect(rollTable(t, [t], () => 0).text).toBe('again again again again again [T]');
  });

  it('says so when it lands in a gap or on an empty table', () => {
    const t = table('1: a\n3: b');
    expect(rollTable(t, [t], faces([2, 3])).text).toBe('Nothing is written for 2.');
    expect(rollTable(table(''), []).text).toMatch(/no rows/);
  });
});

describe('§228 keeping them', () => {
  beforeEach(() => localStorage.clear());

  it('comes back as it was saved, and shrugs off nonsense', () => {
    const tables = exampleTables();
    saveTables(tables);
    expect(loadTables()).toEqual(tables);
    localStorage.setItem('dnd-forge:random-tables:v1', '{"tables":[null,4,{"id":"x"}]}');
    expect(loadTables()).toEqual([]);
    localStorage.setItem('dnd-forge:random-tables:v1', 'no');
    expect(loadTables()).toEqual([]);
  });

  it('ships examples with nothing wrong in them', () => {
    const tables = exampleTables();
    expect(tables.map((t) => readTable(t).problem)).toEqual([null, null, null]);
    expect(tables.map((t) => readTable(t).label)).toEqual(['d20', 'd8', '2d6']);
    for (const t of tables) for (let i = 0; i < 60; i++) expect(rollTable(t, tables).text).not.toMatch(/\dd\d|\[|Nothing is written/);
  });

  it('cuts long words into lines of chat between words', () => {
    const pieces = inPieces('word '.repeat(100), 300);
    expect(pieces).toHaveLength(2);
    expect(pieces.every((p) => p.length <= 300 && !/^\s|\s$/.test(p))).toBe(true);
    expect(pieces.join(' ')).toBe('word '.repeat(100).trim());
  });
});
