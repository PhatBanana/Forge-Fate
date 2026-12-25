import { useState } from 'react';
import {
  MOST_TABLES,
  TABLE_NAME_LIMIT,
  TABLE_TEXT_LIMIT,
  blankTable,
  exampleTables,
  inPieces,
  loadTables,
  readTable,
  rollTable,
  saveTables,
} from '../randomTables';
import type { RandomTable } from '../randomTables';
import { CHAT_LIMIT } from '../tableTalk';
import type { TableTalkHandle } from './useTableTalk';

/**
 * §228: the DM's tables, one press to a roll. What comes up is the DM's until
 * they say it: it goes in their own log as a secret line, and "Tell the table"
 * puts the words in the chat.
 */
export function RandomTables({ talk }: { talk: Pick<TableTalkHandle, 'chat' | 'jot'> }) {
  const [tables, setTables] = useState(loadTables);
  const [editing, setEditing] = useState<string | null>(null);
  const [came, setCame] = useState<{ id: string; name: string; total: number; text: string; told?: true } | null>(null);
  const [removed, setRemoved] = useState<{ table: RandomTable; at: number } | null>(null);

  const keep = (next: RandomTable[]) => {
    setTables(next);
    saveTables(next);
  };
  const change = (id: string, to: Partial<RandomTable>) =>
    keep(tables.map((t) => (t.id === id ? { ...t, ...to } : t)));

  const roll = (table: RandomTable) => {
    const { total, text } = rollTable(table, tables);
    const name = table.name.trim() || 'Unnamed';
    setCame({ id: table.id, name, total, text });
    talk.jot(`${name}, ${total}: ${text}`);
  };
  const tell = () => {
    if (!came) return;
    for (const piece of inPieces(came.text, CHAT_LIMIT)) talk.chat(piece);
    setCame({ ...came, told: true });
  };

  const table = tables.find((t) => t.id === editing);
  if (table) {
    const { rows, label, problem } = readTable(table);
    return (
      <div className="talk-table">
        <label>
          Name
          <input
            type="text"
            autoFocus
            maxLength={TABLE_NAME_LIMIT}
            value={table.name}
            onChange={(e) => change(table.id, { name: e.target.value })}
          />
        </label>
        <label>
          Rows, one to a line
          <textarea
            rows={8}
            maxLength={TABLE_TEXT_LIMIT}
            value={table.text}
            placeholder={'1-3: 2d4 wolves\n4-5: A locked gate\n6: [In their pockets]'}
            onChange={(e) => change(table.id, { text: e.target.value })}
          />
        </label>
        <label>
          Dice, if not one die
          <input
            type="text"
            maxLength={20}
            placeholder={label || 'd6'}
            value={table.dice ?? ''}
            onChange={(e) => change(table.id, { dice: e.target.value })}
          />
        </label>
        <p className="hint talk-hint" role="status">
          {problem ?? (rows.length ? `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}, rolled on ${label}.` : 'No rows yet.')}
        </p>
        <p className="hint talk-hint">
          Numbers in front are optional. Dice in a row are thrown for you, and another table’s name in [brackets] is rolled too.
        </p>
        <div className="talk-row">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setEditing(null)}>
            Done
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setRemoved({ table, at: tables.indexOf(table) });
              keep(tables.filter((t) => t !== table));
              setEditing(null);
            }}
          >
            Delete table
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {came && (
        <div className="talk-came">
          <p role="status">
            <b>
              {came.name}, {came.total}
            </b>{' '}
            {came.text}
          </p>
          <button type="button" className="btn btn-sm" disabled={came.told} onClick={tell}>
            {came.told ? 'Told' : 'Tell the table'}
          </button>
        </div>
      )}
      {tables.length > 0 && (
        <ul className="talk-tables">
          {tables.map((t) => (
            <li key={t.id}>
              <button type="button" className="btn btn-sm" aria-label={`Roll ${t.name || 'Unnamed'}`} onClick={() => roll(t)}>
                <span>{t.name || 'Unnamed'}</span>
                <i>{readTable(t).label}</i>
              </button>
              <button type="button" className="btn btn-sm" aria-label={`Edit ${t.name || 'Unnamed'}`} onClick={() => setEditing(t.id)}>
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
      {removed && (
        <p className="talk-row" role="status">
          {removed.table.name || 'Unnamed'} is deleted.
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              keep([...tables.slice(0, removed.at), removed.table, ...tables.slice(removed.at)]);
              setRemoved(null);
            }}
          >
            Put it back
          </button>
        </p>
      )}
      <div className="talk-row">
        <button
          type="button"
          className="btn btn-sm"
          disabled={tables.length >= MOST_TABLES}
          onClick={() => {
            const fresh = blankTable();
            keep([...tables, fresh]);
            setEditing(fresh.id);
          }}
        >
          New table
        </button>
        {!tables.length && (
          <button type="button" className="btn btn-sm" onClick={() => keep(exampleTables())}>
            Start with three of ours
          </button>
        )}
      </div>
      <p className="hint talk-hint">Rolls stay on this screen until you tell the table.</p>
    </>
  );
}
