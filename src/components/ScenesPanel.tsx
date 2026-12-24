import { useState } from 'react';
import { ConfirmButton, Panel } from './shared';
import { isRunning } from '../encounter';
import type { EncounterState } from '../encounter';
import { placeName } from '../engine/storeys';
import type { Scene } from '../scenes';
import type { WayHere } from '../ways';
import type { SavedDungeon } from '../dungeons';
import type { SavedEncounter } from '../encounters';

/** What a new scene is made of. */
export type SceneFrom =
  | { kind: 'blank' | 'rooms' }
  | { kind: 'dungeon'; saved: SavedDungeon }
  | { kind: 'fight'; saved: SavedEncounter };

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** Who is there, in the few words a DM picks by. */
function saysOf(encounter: EncounterState): string {
  const people = encounter.combatants.filter((c) => c.kind === 'character').length;
  const monsters = encounter.combatants.length - people;
  return [
    people && count(people, 'character'),
    monsters && count(monsters, 'monster'),
    isRunning(encounter) && `a fight in round ${encounter.round}`,
  ].filter(Boolean).join(', ') || 'nobody there';
}

/** §189: the maps this table has, and going from one to another. */
export function ScenesPanel({
  scenes,
  here,
  encounter,
  dungeons,
  fights,
  ways,
  onWay,
  onRemoveWay,
  onGo,
  onAdd,
  onRename,
  onRemove,
}: {
  scenes: Scene[];
  here: string;
  /** The map on the table, which its own scene has no copy of. */
  encounter: EncounterState;
  dungeons: SavedDungeon[];
  fights: SavedEncounter[];
  /** §190: the ways out of the map on the table. */
  ways: WayHere[];
  onWay: (to: string, wayId?: string) => void;
  onRemoveWay: (id: string) => void;
  onGo: (id: string, withParty: boolean) => void;
  onAdd: (name: string, from: SceneFrom) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('rooms');
  const [bring, setBring] = useState(true);

  const add = () => {
    const [kind, id] = from.split(/:(.*)/);
    const dungeon = kind === 'dungeon' && dungeons.find((d) => d.id === id);
    const fight = kind === 'fight' && fights.find((f) => f.id === id);
    const made: SceneFrom = dungeon
      ? { kind: 'dungeon', saved: dungeon }
      : fight
        ? { kind: 'fight', saved: fight }
        : { kind: kind === 'blank' ? 'blank' : 'rooms' };
    onAdd(name.trim() || ('saved' in made ? made.saved.name : 'A new scene'), made);
    setName('');
  };

  return (
    <Panel
      title="Scenes"
      subtitle="Every map stays as you leave it: who is there, what has been found, a fight half way through."
    >
      <ul className="scene-list">
        {scenes.map((scene) => (
          <li key={scene.id} className={scene.id === here ? 'is-here' : ''} aria-current={scene.id === here || undefined}>
            <span className="scene-name">
              <input
                key={scene.name}
                type="text"
                aria-label={`Name of ${scene.name}`}
                defaultValue={scene.name}
                maxLength={60}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (!next) e.target.value = scene.name;
                  else if (next !== scene.name) onRename(scene.id, next);
                }}
              />
              <span className="src">{saysOf(scene.encounter ?? encounter)}</span>
            </span>
            {scene.id === here ? (
              <b className="scene-here">On the table</b>
            ) : (
              <>
                <button className="btn btn-sm btn-primary" aria-label={`Go to ${scene.name}`} onClick={() => onGo(scene.id, bring)}>
                  Go
                </button>
                <button
                  className="btn btn-sm"
                  aria-label={`Put a way to ${scene.name} on this map`}
                  title="Then click the square on this map it leaves from: a stair, a door, the edge of the road"
                  onClick={() => onWay(scene.id)}
                >
                  Way there
                </button>
                <ConfirmButton
                  label="Delete"
                  confirmLabel="Really delete"
                  ariaLabel={`Delete ${scene.name}`}
                  onConfirm={() => onRemove(scene.id)}
                />
              </>
            )}
          </li>
        ))}
      </ul>
      {scenes.length > 1 && (
        <label className="checkbox">
          <input type="checkbox" checked={bring} onChange={(e) => setBring(e.target.checked)} />
          <span>The party comes along</span>
        </label>
      )}
      {ways.length > 0 && (
        <ul className="scene-ways" aria-label="Ways out of this map">
          {ways.map(({ id, to, at }) => (
            <li key={id}>
              <span>
                Way to <b>{to.name}</b>: {at ? placeName(at) : 'not on this map yet'}
              </span>
              <button
                className="btn btn-sm"
                aria-label={`${at ? 'Move' : 'Place'} the way to ${to.name}`}
                onClick={() => onWay(to.id, id)}
              >
                {at ? 'Move' : 'Place'}
              </button>
              <button className="btn btn-sm" aria-label={`Remove the way to ${to.name}`} onClick={() => onRemoveWay(id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="row scene-new"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          type="text"
          placeholder="The cellar, the road north…"
          aria-label="Name of the new scene"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
        <select aria-label="What the new scene is made of" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="rooms">New rooms</option>
          <option value="blank">A blank grid</option>
          {dungeons.length > 0 && (
            <optgroup label="Saved dungeons">
              {dungeons.map((d) => <option key={d.id} value={`dungeon:${d.id}`}>{d.name}</option>)}
            </optgroup>
          )}
          {fights.length > 0 && (
            <optgroup label="Saved fights">
              {fights.map((f) => <option key={f.id} value={`fight:${f.id}`}>{f.name}</option>)}
            </optgroup>
          )}
        </select>
        <button type="submit" className="btn btn-sm">Add scene</button>
      </form>
    </Panel>
  );
}
