import { isPicture } from './mapArt';
import { newId } from './storage';

/**
 * §191: what the party has found, who it has met and what it is meant to be
 * doing about it.
 *
 * It is kept with the campaign, on the DM's device. An entry is the DM's until
 * they hand it over, and then its words and its picture go to every seat and
 * its private notes stay. `sharedOf` is the only way from one to the other and
 * names what goes, so a field added next month is private until somebody
 * decides otherwise: the rule the players' board has kept since §170.
 */
export const JOURNAL_KINDS = [
  { id: 'handout', label: 'Handout', many: 'Found' },
  { id: 'quest', label: 'Quest', many: 'Quests' },
  { id: 'person', label: 'Person', many: 'People' },
  { id: 'place', label: 'Place', many: 'Places' },
  { id: 'note', label: 'Note', many: 'Notes' },
] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number]['id'];

/** An entry as the players have it. */
export interface SharedEntry {
  id: string;
  kind: JournalKind;
  title: string;
  text: string;
  /** Names a picture. The picture itself is sent to whoever asks for it. */
  picture?: string;
  /** A quest that is over. */
  done?: true;
  /** The character whose player wrote it. */
  by?: string;
}

export interface JournalEntry extends SharedEntry {
  /** Last changed. */
  at: number;
  /** The party has it. */
  shared?: true;
  /** The DM's own, whoever has the rest of it. */
  secret?: string;
}

export const TITLE_LIMIT = 80;
export const TEXT_LIMIT = 4000;
export const NOTE_LIMIT = 500;
export const MOST_ENTRIES = 300;
/** Characters of entries to one message: under a frame in any alphabet. */
const BATCH = 200_000;

const KINDS = new Set<string>(JOURNAL_KINDS.map((k) => k.id));
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

export function sharedOf({ id, kind, title, text, picture, done, by }: SharedEntry): SharedEntry {
  return { id, kind, title, text, ...(picture && { picture }), ...(done && { done }), ...(by && { by }) };
}

/** What the party has, newest first like the DM's own list. */
export const sharedIn = (entries: JournalEntry[] | undefined): SharedEntry[] =>
  (entries ?? []).filter((e) => e.shared).map(sharedOf);

// ---------------------------------------------------------------- keeping it

export const newEntry = (kind: JournalKind, title: string): JournalEntry => ({
  id: newId(),
  kind,
  title: title.trim().slice(0, TITLE_LIMIT),
  text: '',
  at: Date.now(),
});

export const changeEntry = (entries: JournalEntry[], id: string, change: Partial<JournalEntry>): JournalEntry[] =>
  entries.map((e) => (e.id === id ? { ...e, ...change, at: Date.now() } : e));

/** Said by a player. The id is theirs, so hearing it twice writes it once. */
export function writeDown(entries: JournalEntry[], by: string, { id, text }: Jotting): JournalEntry[] {
  if (entries.length >= MOST_ENTRIES || entries.some((e) => e.id === id)) return entries;
  const words = text.trim();
  const first = words.split('\n')[0];
  const title = first.length > 60 ? `${first.slice(0, 57).trimEnd()}…` : first;
  return [{ id, kind: 'note', title, text: words === title ? '' : words, by, shared: true, at: Date.now() }, ...entries];
}

export function readEntry(raw: unknown): SharedEntry | null {
  if (!isObject(raw) || !isId(raw.id) || !KINDS.has(raw.kind as string)) return null;
  if (!isText(raw.title, TITLE_LIMIT) || !isText(raw.text, TEXT_LIMIT)) return null;
  return sharedOf({
    id: raw.id,
    kind: raw.kind as JournalKind,
    title: raw.title,
    text: raw.text,
    ...(typeof raw.picture === 'string' && /^[0-9a-f]{20}$/.test(raw.picture) && { picture: raw.picture }),
    ...(raw.done === true && { done: true }),
    ...(isText(raw.by, 200) && { by: raw.by }),
  });
}

export const readEntries = (raw: unknown): SharedEntry[] =>
  (Array.isArray(raw) ? raw : []).map(readEntry).filter((e): e is SharedEntry => e !== null);

/** From storage. */
export function hydrateJournal(raw: unknown): JournalEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries = raw.flatMap((one): JournalEntry[] => {
    const entry = readEntry(one);
    if (!entry) return [];
    const { at, shared, secret } = one as Partial<JournalEntry>;
    return [{
      ...entry,
      at: typeof at === 'number' ? at : 0,
      ...(shared === true && { shared }),
      ...(typeof secret === 'string' && secret && { secret }),
    }];
  });
  return entries.length ? entries : undefined;
}

// --------------------------------------------------------------- on the wire

/** A note on its way up from a seat. */
export interface Jotting {
  id: string;
  rosterId: string;
  text: string;
}

export type JournalNews =
  /** DM → seats: everything there is, by id and in order, and those of them
      that are new or have changed. */
  | { t: 'list'; ids: string[]; entries: SharedEntry[] }
  /** DM → seats: a picture somebody asked for. */
  | { t: 'picture'; id: string; src: string }
  /** DM → seats: look at this. */
  | { t: 'hold'; id: string }
  /** Seat → DM: an entry here names a picture this device has not got. */
  | { t: 'want'; id: string }
  /** Seat → DM: write this down for all of us. */
  | ({ t: 'write' } & Jotting);

export function isJournalNews(raw: unknown): raw is JournalNews {
  if (!isObject(raw)) return false;
  switch (raw.t) {
    case 'list':
      return Array.isArray(raw.ids) && raw.ids.every(isId) && Array.isArray(raw.entries);
    case 'picture':
      return isId(raw.id) && isPicture(raw.src);
    case 'hold':
    case 'want':
      return isId(raw.id);
    case 'write':
      return isId(raw.id) && isId(raw.rosterId) && isText(raw.text, NOTE_LIMIT) && !!raw.text.trim();
    default:
      return false;
  }
}

/**
 * The DM's side. Each entry goes when it changes and not otherwise, so a line
 * typed into one is not the whole journal sent again. A picture waits to be
 * asked for, because five phones that rejoin do not each need all of them.
 */
export function journalSender(
  send: (news: JournalNews) => void,
  pictureOf: (id: string) => string | null,
  { wait = 400, rest = 3000, now = Date.now } = {},
) {
  let sent = new Map<string, string>();
  let order = '';
  let have: SharedEntry[] | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pictures = new Map<string, number>();

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!have) return;
    const ids = have.map((e) => e.id);
    const said = new Map(have.map((e) => [e.id, JSON.stringify(e)]));
    const batches: SharedEntry[][] = [[]];
    let size = 0;
    for (const entry of have) {
      const words = said.get(entry.id)!;
      if (sent.get(entry.id) === words) continue;
      if (size && size + words.length > BATCH) {
        batches.push([]);
        size = 0;
      }
      batches[batches.length - 1].push(entry);
      size += words.length;
    }
    if (!batches[0].length && ids.join() === order) return;
    order = ids.join();
    sent = said;
    for (const entries of batches) send({ t: 'list', ids, entries });
  };

  return {
    show(entries: SharedEntry[] | null) {
      have = entries;
      clearTimeout(timer);
      timer = setTimeout(flush, wait);
    },
    /** Everything, for somebody who has just come. Said even when there is
        nothing, so a phone from another table forgets what it had. */
    again() {
      sent = new Map();
      order = '?';
      flush();
    },
    hold(id: string) {
      flush();
      if (have?.some((e) => e.id === id)) send({ t: 'hold', id });
    },
    want(id: string) {
      // By id and only if it is in something handed over: ids can be guessed at.
      if (!have?.some((e) => e.picture === id)) return;
      if (now() - (pictures.get(id) ?? -Infinity) < rest) return; // everybody got the last one
      const src = pictureOf(id);
      if (!src) return;
      pictures.set(id, now());
      send({ t: 'picture', id, src });
    },
    close: () => clearTimeout(timer),
  };
}

/** What a seat holds. */
export interface HeldJournal {
  entries: SharedEntry[];
  pictures: Record<string, string>;
  /** The entry the DM is holding up. A new object each time. */
  up: { id: string } | null;
}

export const emptyJournal = (): HeldJournal => ({ entries: [], pictures: {}, up: null });

export function takeNews(held: HeldJournal, news: JournalNews): HeldJournal {
  switch (news.t) {
    case 'list': {
      const by = new Map([...held.entries, ...readEntries(news.entries)].map((e) => [e.id, e]));
      const entries = news.ids.flatMap((id) => by.get(id) ?? []);
      const named = new Set(entries.map((e) => e.picture));
      return {
        entries,
        pictures: Object.fromEntries(Object.entries(held.pictures).filter(([id]) => named.has(id))),
        up: held.up && news.ids.includes(held.up.id) ? held.up : null,
      };
    }
    case 'picture':
      return held.entries.some((e) => e.picture === news.id)
        ? { ...held, pictures: { ...held.pictures, [news.id]: news.src } }
        : held;
    case 'hold':
      return held.entries.some((e) => e.id === news.id) ? { ...held, up: { id: news.id } } : held;
    default:
      return held;
  }
}
