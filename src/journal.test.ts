// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TEXT_LIMIT,
  changeEntry,
  emptyJournal,
  hydrateJournal,
  isJournalNews,
  journalSender,
  newEntry,
  sharedIn,
  takeNews,
  writeDown,
} from './journal';
import type { HeldJournal, JournalEntry, JournalNews } from './journal';
import { activeCampaign, changeJournal, emptyCampaigns, loadCampaigns, saveCampaigns } from './campaign';
import { isTableMessage, pairedWires, tableSession } from './sync';
import type { SessionEvents, SessionWorld } from './sync';
import { fighter, rosterOf } from './test/factories';

/** §191. */
const PIC = 'a'.repeat(20);
const JPEG = 'data:image/jpeg;base64,AAAA';
const entry = (id: string, over: Partial<JournalEntry> = {}): JournalEntry => ({
  id, kind: 'handout', title: `Title ${id}`, text: 'words', at: 5, shared: true, ...over,
});

describe('what the party is given', () => {
  it('is what was shared, and never the DM’s own words or a field nobody named', () => {
    const extra = { ...entry('a', { secret: 'It is forged', picture: PIC }), later: 'PRIVATE' } as JournalEntry;
    expect(sharedIn([extra, entry('b', { shared: undefined })])).toEqual([
      { id: 'a', kind: 'handout', title: 'Title a', text: 'words', picture: PIC },
    ]);
    expect(sharedIn(undefined)).toEqual([]);
  });

  it('starts as the DM’s alone', () => {
    expect(sharedIn([newEntry('quest', '  Find the bell ')])).toEqual([]);
    expect(newEntry('quest', '  Find the bell ').title).toBe('Find the bell');
  });
});

describe('a player writing something down', () => {
  it('is shared under their name, and heard twice is written once', () => {
    const once = writeDown([], 'Wren', { id: 'n1', rosterId: 'a', text: 'Ask the miller\nabout the bell' });
    expect(once[0]).toMatchObject({ kind: 'note', by: 'Wren', shared: true, title: 'Ask the miller', text: 'Ask the miller\nabout the bell' });
    expect(writeDown(once, 'Wren', { id: 'n1', rosterId: 'a', text: 'Ask the miller\nabout the bell' })).toBe(once);
    expect(writeDown([], 'Wren', { id: 'n2', rosterId: 'a', text: 'Short' })[0]).toMatchObject({ title: 'Short', text: '' });
  });

  it('cannot write over an entry that is there', () => {
    const mine = [entry('a')];
    expect(writeDown(mine, 'Wren', { id: 'a', rosterId: 'a', text: 'mine now' })).toBe(mine);
  });
});

describe('keeping it', () => {
  beforeEach(() => localStorage.clear());

  it('goes with the campaign, and a table with none gets one', () => {
    const file = changeJournal(emptyCampaigns(), (now) => [entry('a', { secret: 'x' }), ...now]);
    expect(activeCampaign(file)?.name).toBe('Our campaign');
    saveCampaigns(file);
    expect(activeCampaign(loadCampaigns())?.journal).toEqual([entry('a', { secret: 'x' })]);
    expect(changeJournal(file, (now) => now)).toBe(file);
    expect(activeCampaign(changeJournal(file, () => []))?.journal).toBeUndefined();
  });

  it('reads back what it can and drops the rest', () => {
    expect(hydrateJournal([entry('a', { picture: 'javascript:x' }), { id: 'b' }, null, entry('c', { text: 'x'.repeat(TEXT_LIMIT + 1) })]))
      .toEqual([entry('a')]);
    expect(hydrateJournal('no')).toBeUndefined();
  });

  it('dates a change', () => {
    expect(changeEntry([entry('a')], 'a', { title: 'New' })[0].at).toBeGreaterThan(5);
  });
});

describe('the sender', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const make = () => {
    const said: JournalNews[] = [];
    let time = 0;
    const sender = journalSender((n) => said.push(n), (id) => (id === PIC ? JPEG : null), { now: () => time });
    const show = (entries: JournalEntry[]) => { sender.show(sharedIn(entries)); vi.advanceTimersByTime(1000); };
    return { said, sender, show, tick: (ms: number) => (time += ms) };
  };

  it('sends an entry when it changes and not otherwise', () => {
    const { said, show } = make();
    show([entry('a'), entry('b')]);
    show([entry('a'), entry('b')]);
    show([entry('a', { secret: 'only mine' }), entry('b')]);
    expect(said).toHaveLength(1);
    show([entry('a', { text: 'more' }), entry('b')]);
    expect(said[1]).toMatchObject({ t: 'list', ids: ['a', 'b'], entries: [{ id: 'a', text: 'more' }] });
    show([entry('b')]);
    expect(said[2]).toEqual({ t: 'list', ids: ['b'], entries: [] });
  });

  it('tells a newcomer everything, even that there is nothing', () => {
    const { said, sender, show } = make();
    show([]);
    said.length = 0;
    sender.again();
    expect(said).toEqual([{ t: 'list', ids: [], entries: [] }]);
  });

  it('splits what would not fit in a message', () => {
    const { said, show } = make();
    show(Array.from({ length: 120 }, (_, i) => entry(`e${i}`, { text: 'x'.repeat(TEXT_LIMIT) })));
    expect(said.length).toBeGreaterThan(1);
    expect(said.every((n) => JSON.stringify(n).length < 300_000)).toBe(true);
    const held = said.reduce(takeNews, emptyJournal());
    expect(held.entries).toHaveLength(120);
  });

  it('gives out a picture only if it has been handed over, and once for all who ask together', () => {
    const { said, sender, show, tick } = make();
    show([entry('a', { picture: PIC, shared: undefined })]);
    said.length = 0;
    sender.want(PIC);
    sender.hold('a');
    expect(said).toEqual([]);
    show([entry('a', { picture: PIC })]);
    said.length = 0;
    sender.want(PIC);
    sender.want(PIC);
    expect(said).toEqual([{ t: 'picture', id: PIC, src: JPEG }]);
    tick(5000);
    sender.want(PIC);
    expect(said).toHaveLength(2);
  });

  it('holding one up sends it first, if it was only just given', () => {
    const { said, sender } = make();
    sender.show(sharedIn([entry('a')]));
    sender.hold('a');
    expect(said.map((n) => n.t)).toEqual(['list', 'hold']);
  });
});

describe('a seat', () => {
  const with1 = (): HeldJournal =>
    takeNews(emptyJournal(), { t: 'list', ids: ['a'], entries: sharedIn([entry('a', { picture: PIC })]) });

  it('forgets what is taken back, picture and all', () => {
    let held = takeNews(with1(), { t: 'picture', id: PIC, src: JPEG });
    held = takeNews(held, { t: 'hold', id: 'a' });
    expect(held.up).toEqual({ id: 'a' });
    expect(held.pictures[PIC]).toBe(JPEG);
    expect(takeNews(held, { t: 'list', ids: [], entries: [] })).toEqual(emptyJournal());
  });

  it('takes no picture and opens no entry it was not told of', () => {
    const held = with1();
    expect(takeNews(held, { t: 'picture', id: 'b'.repeat(20), src: JPEG })).toBe(held);
    expect(takeNews(held, { t: 'hold', id: 'zz' })).toBe(held);
  });
});

describe('on the wire', () => {
  it('is read for what it is', () => {
    expect(isTableMessage({ kind: 'journal', news: { t: 'hold', id: 'a' } })).toBe(true);
    expect(isJournalNews({ t: 'picture', id: PIC, src: 'https://x.example/a.jpg' })).toBe(false);
    expect(isJournalNews({ t: 'write', id: 'a', rosterId: 'c0', text: '   ' })).toBe(false);
    expect(isJournalNews({ t: 'write', id: 'a', rosterId: 'c0', text: 'x'.repeat(501) })).toBe(false);
    expect(isJournalNews({ t: 'other' })).toBe(false);
  });

  it('each side hears only what the other may say', () => {
    const [hostWire, seatWire] = pairedWires();
    const world = { roster: () => rosterOf(fighter()), plans: () => [], seats: () => [], seatId: () => 'c0', tableRoster: () => null, call: () => null, view: () => null } as unknown as SessionWorld;
    const events = (heard: JournalNews[]) =>
      ({ onRoster() {}, onPlans() {}, onSeats() {}, onCall() {}, onAnswer() {}, onJournal: (n: JournalNews) => heard.push(n) }) as unknown as SessionEvents;
    const atHost: JournalNews[] = [];
    const atSeat: JournalNews[] = [];
    const host = tableSession(null, world, events(atHost), hostWire)!;
    const seat = tableSession(null, world, events(atSeat), seatWire)!;
    host.setRole('host');
    seat.setRole('seat');
    const all: JournalNews[] = [{ t: 'want', id: PIC }, { t: 'write', id: 'n', rosterId: 'c0', text: 'hi' }, { t: 'hold', id: 'a' }, { t: 'list', ids: [], entries: [] }];
    for (const news of all) { host.say({ kind: 'journal', news }); seat.say({ kind: 'journal', news }); }
    expect(atHost.map((n) => n.t)).toEqual(['want', 'write']);
    expect(atSeat.map((n) => n.t)).toEqual(['hold', 'list']);
    host.close();
    seat.close();
  });
});
