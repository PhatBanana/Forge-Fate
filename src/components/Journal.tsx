import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ConfirmButton, Panel } from './shared';
import {
  JOURNAL_KINDS,
  MOST_ENTRIES,
  NOTE_LIMIT,
  TEXT_LIMIT,
  TITLE_LIMIT,
  changeEntry,
  newEntry,
} from '../journal';
import type { HeldJournal, JournalEntry, JournalKind, SharedEntry } from '../journal';
import { pictureOf } from '../mapArt';
import { takePicture } from '../mapArtTake';

const labelOf = (kind: JournalKind) => JOURNAL_KINDS.find((k) => k.id === kind)!.label;
/** A search is one more thing on the screen until there is something to search. */
const WORTH_SEARCHING = 8;
const matches = (entry: JournalEntry | SharedEntry, query: string) => {
  const words = [entry.title, entry.text, entry.by, 'secret' in entry && entry.secret].filter(Boolean).join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => words.includes(word));
};

const Search = ({ value, onChange }: { value: string; onChange: (to: string) => void }) => (
  <input
    type="search"
    className="journal-search"
    aria-label="Search the journal"
    placeholder="Search…"
    value={value}
    onChange={(e) => onChange(e.target.value)}
  />
);

/**
 * §191: the DM's journal, in the battle and on the Campaign screen. Everything
 * in it is theirs until it is given.
 */
export function JournalPanel({
  entries,
  onChange,
  onType = onChange,
  onHold,
}: {
  entries: JournalEntry[];
  onChange: (next: JournalEntry[]) => void;
  /** The same for a box being typed in, where that is undone as one step. */
  onType?: (next: JournalEntry[]) => void;
  /** Put it in front of everybody. Only where there is a table to do it at. */
  onHold?: (id: string) => void;
}) {
  const [kind, setKind] = useState<JournalKind>('handout');
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<{ id: string; why: string } | null>(null);
  // A picture takes a moment to read, and the list may have changed by then.
  const latest = useRef({ entries, onChange });
  latest.current = { entries, onChange };

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const entry = newEntry(kind, title);
    onChange([entry, ...entries]);
    setTitle('');
    setQuery('');
    setOpen(entry.id);
  };
  const setPicture = async (id: string, file: File | undefined) => {
    if (!file) return;
    setTrouble({ id, why: 'Reading the picture…' });
    const taken = await takePicture(file);
    setTrouble(taken.ok ? null : { id, why: taken.error });
    if (taken.ok) latest.current.onChange(changeEntry(latest.current.entries, id, { picture: taken.id }));
  };

  const shown = query.trim() ? entries.filter((e) => matches(e, query.trim())) : entries;
  return (
    <Panel title="Journal" subtitle="Letters, maps, quests and people. An entry is yours alone until you give it to the party.">
      <form className="row journal-new" onSubmit={add}>
        <select aria-label="Kind of entry" value={kind} onChange={(e) => setKind(e.target.value as JournalKind)}>
          {JOURNAL_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <input
          type="text"
          aria-label="Title of the new entry"
          placeholder="A letter sealed in black wax"
          maxLength={TITLE_LIMIT}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={!title.trim() || entries.length >= MOST_ENTRIES}>
          Add
        </button>
      </form>
      {entries.length > WORTH_SEARCHING && <Search value={query} onChange={setQuery} />}
      {query.trim() && !shown.length && <p className="muted">Nothing says that.</p>}
      <ul className="journal-list">
        {shown.map((entry) => {
          const type = (change: Partial<JournalEntry>) => onType(changeEntry(entries, entry.id, change));
          const set = (change: Partial<JournalEntry>) => onChange(changeEntry(entries, entry.id, change));
          const src = open === entry.id && entry.picture ? pictureOf(entry.picture) : null;
          return (
            <li key={entry.id} className={entry.shared ? 'is-shared' : ''}>
              <button
                type="button"
                className="journal-head"
                aria-expanded={open === entry.id}
                onClick={() => setOpen(open === entry.id ? null : entry.id)}
              >
                <b className={entry.done ? 'is-done' : ''}>{entry.title || 'Untitled'}</b>
                <span className="src">
                  {labelOf(entry.kind)}
                  {entry.by && ` by ${entry.by}`} · {entry.shared ? 'the party has it' : 'only you'}
                </span>
              </button>
              {open === entry.id && (
                <div className="journal-edit">
                  <input
                    type="text"
                    aria-label="Title"
                    maxLength={TITLE_LIMIT}
                    value={entry.title}
                    onChange={(e) => type({ title: e.target.value })}
                  />
                  <textarea
                    aria-label="What the party reads"
                    placeholder="What the party reads"
                    rows={4}
                    maxLength={TEXT_LIMIT}
                    value={entry.text}
                    onChange={(e) => type({ text: e.target.value })}
                  />
                  {src && <img className="journal-thumb" src={src} alt={`Picture for ${entry.title}`} />}
                  {entry.picture && open === entry.id && !src && <p className="hint">Its picture is not on this device.</p>}
                  <div className="row journal-does">
                    <label className="btn btn-sm journal-file">
                      {entry.picture ? 'Change the picture' : 'Add a picture'}
                      <input
                        type="file"
                        accept="image/*"
                        aria-label={`Picture for ${entry.title}`}
                        onChange={(e) => {
                          void setPicture(entry.id, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {entry.picture && (
                      <button type="button" className="btn btn-sm" onClick={() => set({ picture: undefined })}>
                        Take it off
                      </button>
                    )}
                    {entry.kind === 'quest' && (
                      <label className="checkbox">
                        <input type="checkbox" checked={!!entry.done} onChange={(e) => set({ done: e.target.checked || undefined })} />
                        <span>Done</span>
                      </label>
                    )}
                  </div>
                  {trouble?.id === entry.id && <p className="hint" role="status">{trouble.why}</p>}
                  <textarea
                    className="journal-secret"
                    aria-label="Your own notes, never sent"
                    placeholder="Your own notes, never sent to anybody"
                    rows={2}
                    value={entry.secret ?? ''}
                    onChange={(e) => type({ secret: e.target.value || undefined })}
                  />
                  <div className="row journal-does">
                    <button
                      type="button"
                      className={`btn btn-sm${entry.shared ? '' : ' btn-primary'}`}
                      onClick={() => set({ shared: entry.shared ? undefined : true })}
                    >
                      {entry.shared ? 'Take it back' : 'Give it to the party'}
                    </button>
                    {onHold && entry.shared && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        title="Opens it on every player’s screen"
                        onClick={() => onHold(entry.id)}
                      >
                        Hold it up
                      </button>
                    )}
                    <ConfirmButton
                      label="Delete"
                      confirmLabel="Really delete"
                      ariaLabel={`Delete ${entry.title}`}
                      onConfirm={() => onChange(entries.filter((e) => e.id !== entry.id))}
                    />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** A picture this device was not sent asks for itself while it is looked at. */
function Picture({ id, src, title, onWant }: { id: string; src?: string; title: string; onWant?: (id: string) => void }) {
  const want = useRef(onWant);
  want.current = onWant;
  useEffect(() => {
    if (src) return;
    want.current?.(id);
    const timer = setInterval(() => want.current?.(id), 5000);
    return () => clearInterval(timer);
  }, [id, src]);
  if (src) return <img src={src} alt={`Picture: ${title}`} />;
  return <p className="hint">{onWant ? 'The picture is on its way…' : 'Its picture is with the DM.'}</p>;
}

/** §191: what the party has, at a seat, and a line of their own to add to it. */
export function SeatJournal({
  held,
  onWant,
  onLook,
  onWrite,
  linkUp = true,
}: {
  held: HeldJournal;
  onWant?: (id: string) => void;
  /** Open one over the whole screen. */
  onLook?: (id: string) => void;
  /** Returns the id it was sent under. Absent while there is nobody to send to. */
  onWrite?: (text: string) => string;
  linkUp?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const { entries, pictures } = held;
  const arrived = sent !== null && entries.some((e) => e.id === sent);
  // The words stay in the box until they are in the journal for everybody.
  useEffect(() => {
    if (!sent) return;
    if (arrived) {
      setSent(null);
      setText('');
      return;
    }
    const timer = setTimeout(() => {
      setSent(null);
      setLate(true);
    }, 6000);
    return () => clearTimeout(timer);
  }, [sent, arrived]);

  const shown = query.trim() ? entries.filter((e) => matches(e, query.trim())) : entries;
  return (
    <Panel title="Journal">
      {!entries.length && <p className="muted">Nothing yet. What the DM hands out is kept here.</p>}
      {entries.length > WORTH_SEARCHING && <Search value={query} onChange={setQuery} />}
      {query.trim() && !shown.length && <p className="muted">Nothing says that.</p>}
      {JOURNAL_KINDS.map((kind) => {
        const some = shown.filter((e) => e.kind === kind.id);
        if (!some.length) return null;
        return (
          <section key={kind.id} className="journal-kind" aria-label={kind.many}>
            <h3>{kind.many}</h3>
            {some.map((entry) => (
              <Read key={entry.id} entry={entry} src={entry.picture && pictures[entry.picture]} onWant={onWant} onLook={onLook} />
            ))}
          </section>
        );
      })}
      {onWrite && (
        <form
          className="journal-write"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || sent || !linkUp) return;
            setLate(false);
            setSent(onWrite(text.trim()));
          }}
        >
          <textarea
            aria-label="Write something down for the party"
            placeholder="Write something down for the party…"
            rows={2}
            maxLength={NOTE_LIMIT}
            value={text}
            readOnly={sent !== null}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm" disabled={!text.trim() || sent !== null || !linkUp}>
            {sent ? 'Writing…' : 'Write it down'}
          </button>
          {late && <p className="hint" role="status">The DM’s screen did not take that. Their battle screen has to be open.</p>}
        </form>
      )}
    </Panel>
  );
}

function Read({ entry, src, onWant, onLook }: {
  entry: SharedEntry;
  src?: string;
  onWant?: (id: string) => void;
  onLook?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className={entry.done ? 'is-done' : ''}>{entry.title || 'Untitled'}</span>
        {(entry.done || entry.by) && <span className="src"> {entry.done ? 'done' : entry.by}</span>}
      </summary>
      {open && (
        <div className="journal-read">
          {entry.text && <p>{entry.text}</p>}
          {entry.picture && <Picture id={entry.picture} src={src} title={entry.title} onWant={onWant} />}
          {entry.picture && src && onLook && (
            <button type="button" className="btn btn-sm" onClick={() => onLook(entry.id)}>Look closer</button>
          )}
          {!entry.text && !entry.picture && <p className="muted">Only a title so far.</p>}
        </div>
      )}
    </details>
  );
}

/** One entry over the whole screen: held up by the DM, or looked at closely. */
export function HandoutOver({ entry, src, onWant, onClose }: {
  entry: SharedEntry;
  src?: string;
  onWant?: (id: string) => void;
  onClose: () => void;
}) {
  const closer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closer.current?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div
      className="handout-over"
      role="dialog"
      aria-modal="true"
      aria-label={entry.title || 'Handout'}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
        // The one thing here to land on, so Tab stays on it.
        if (e.key === 'Tab') e.preventDefault();
      }}
    >
      <div className="handout">
        <h2>{entry.title || 'Untitled'}</h2>
        {entry.picture && <Picture id={entry.picture} src={src} title={entry.title} onWant={onWant} />}
        {entry.text && <p>{entry.text}</p>}
        <button ref={closer} type="button" className="btn btn-primary" onClick={onClose}>Put it away</button>
      </div>
    </div>
  );
}
