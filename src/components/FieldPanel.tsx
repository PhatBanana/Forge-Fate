import { Panel } from './shared';
import type { Tool } from './TableTab';
import type { Monster } from '../data/monsters';
import { applyDungeon } from '../dungeons';
import type { SavedDungeon } from '../dungeons';
import { appendLog, placeCombatant } from '../encounter';
import type { Combatant, EncounterState } from '../encounter';
import { addLight, removeLight, setAmbientLight, toggleLightOut } from '../encounterLights';
import { DEFAULT_SEED } from '../engine/dungeon';
import type { Dungeon } from '../engine/dungeon';
import { packSquares } from '../squares';
import { revealRoom, secretRooms } from '../engine/furniture';
import { LIGHT_KINDS } from '../engine/light';
import type { LightLevel } from '../engine/light';
import { COVER_AC } from '../engine/sight';
import type { Cover } from '../engine/sight';
import { placeShort } from '../engine/storeys';
import { HOUSE_RULE_INFO } from '../houseRules';
import type { HouseRules } from '../houseRules';
import type { Say } from '../toast';
import { WEATHERS } from '../weather';

/**
 * What the field is: the ground under the fight, and how it is being looked at.
 *
 * §268: its own file, fetched when the Field drawer opens.
 */
export function FieldPanel({
  encounter,
  setEncounter,
  nameOf,
  selected,
  say,
  tool,
  setTool,
  putDownTools,
  setPlacingLight,
  authored,
  dungeon,
  dungeonLibrary,
  byId,
  deploy,
  ambient,
  houseRules,
  setHouseRules,
  showSight,
  setShowSight,
  sightLines,
}: {
  encounter: EncounterState;
  setEncounter: (next: EncounterState) => void;
  nameOf: (c: Combatant) => string;
  selected: Combatant | null;
  say?: Say;
  tool: Tool | null;
  setTool: (next: Tool) => void;
  putDownTools: () => void;
  setPlacingLight: (kind: string | null) => void;
  /** What the DM built, secret rooms and all. `dungeon` is what the table sees. */
  authored: Dungeon;
  dungeon: Dungeon;
  dungeonLibrary: SavedDungeon[];
  byId: Map<string, Monster>;
  deploy: () => void;
  ambient: LightLevel;
  houseRules: HouseRules;
  setHouseRules: (next: HouseRules) => void;
  showSight: boolean;
  setShowSight: (on: boolean) => void;
  sightLines: { name: string; visible: boolean; cover: Cover }[];
}) {
  const layout = encounter.mapLayout;
  const seed = encounter.mapSeed ?? DEFAULT_SEED;
  const tokens = encounter.combatants.filter((c) => c.at);
  return (
    <Panel
      title="The field"
      subtitle="The ground you are fighting on, and how the table is looking at it."
    >
      {/*
        §75: the panel leads with its verbs - load a place, seat everyone -
        and the switches follow. The picker is the Dungeons tab's drawer,
        read-only from here; loading copies the saved map's fields onto the
        live encounter in one write, and tokens come off, because the rooms
        they stood in are gone.
      */}
      {dungeonLibrary.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          <label className="checkbox">
            <span>Replace this map</span>
            <select
              aria-label="Load a saved dungeon"
              value=""
              onChange={(e) => {
                const saved = dungeonLibrary.find((d) => d.id === e.target.value);
                if (saved) {
                  setEncounter(applyDungeon(encounter, saved.map, (id) => byId.get(id)));
                  // Same reason as the deployment: the map changed behind the
                  // drawer this select is in.
                  say?.(`Loaded ${saved.name}.`);
                }
              }}
            >
              <option value="">— saved on the Dungeons screen —</option>
              {dungeonLibrary.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <p className="muted" style={{ margin: '0 0 8px' }}>
        {dungeon.rooms.length === 0
          ? 'A blank grid. Each square is 5 ft.'
          : layout
            ? `Hand-built · ${dungeon.rooms.length} ${dungeon.rooms.length === 1 ? 'room' : 'rooms'} · each square is 5 ft.`
            : `Seed ${seed} · ${dungeon.rooms.length} rooms · each square is 5 ft.`}
        {' '}Rooms, corridors and denizens are drawn on the Dungeons screen; this drawer
        loads what it saves.
      </p>

      {/*
        §81: the secret rooms, and the DM's hand on the reveal.

        The reveal is deliberately a button rather than something the walk
        does by itself. A hidden room is found by a search, a spoken
        description, a lever somebody pulled - none of which this app sees.
        What it can do is make the moment one click, and then be honest
        everywhere at once: the floor appears, the pathing allows it, the
        fog re-derives, both renderers draw it.
      */}
      {secretRooms(authored, encounter.revealed).length > 0 && (
        <div className="btl-secrets">
          <span className="k">Not yet found</span>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {secretRooms(authored, encounter.revealed).map((room) => (
              <button
                key={room.id}
                className="btn btn-sm"
                title={`Put room ${room.id} on the map - ${room.w}×${room.h} squares at ${room.x},${room.y}`}
                onClick={() =>
                  setEncounter(
                    appendLog(
                      revealRoom(encounter, room.id),
                      `The party finds a hidden room (room ${room.id}).`,
                    ),
                  )
                }
              >
                Reveal room {room.id}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <button
          className="btn btn-sm"
          disabled={!encounter.combatants.length}
          onClick={deploy}
        >
          Put everyone on the map
        </button>
        {tokens.length > 0 && (
          <button
            className="btn btn-sm"
            onClick={() =>
              setEncounter(
                encounter.combatants.reduce(
                  (acc, c) => placeCombatant(acc, c.id, undefined),
                  encounter,
                ),
              )
            }
          >
            Take them off
          </button>
        )}
      </div>


            {/*
        The optional rules, where the rule applies. Off is the book: the
        app's claim is that it plays fifth edition, and a number quietly
        disagreeing with it would make every other number harder to trust.
        The log names each one either way, so a fight can be read back and
        understood whichever way the switch was set.
      */}
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', margin: '8px 0' }}>
        {HOUSE_RULE_INFO.map((rule) => (
          <label className="checkbox" key={rule.id} title={rule.hint}>
            <input
              type="checkbox"
              checked={houseRules[rule.id]}
              onChange={(e) => setHouseRules({ ...houseRules, [rule.id]: e.target.checked })}
            />
            <span>{rule.label}</span>
          </label>
        ))}
      </div>

      <div className="row" style={{ alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        <label className="checkbox" style={{ margin: 0 }}>
          <input
            type="checkbox"
            checked={showSight}
            onChange={(e) => setShowSight(e.target.checked)}
          />
          <span>Sight lines from whoever is selected</span>
        </label>
        <label className="checkbox" style={{ margin: 0 }}>
          <input
            type="checkbox"
            checked={!!encounter.fog}
            onChange={(e) => setEncounter({ ...encounter, fog: e.target.checked || undefined })}
          />
          <span>Fog of war</span>
        </label>
        {encounter.fog && (
          <label className="checkbox" style={{ margin: 0 }} title="Each phone shows what that character sees and has seen. Off, everybody has the party's map.">
            <input
              type="checkbox"
              checked={!!encounter.apart}
              onChange={(e) => setEncounter({ ...encounter, apart: e.target.checked || undefined })}
            />
            <span>Each player has their own map</span>
          </label>
        )}
        {encounter.fog && encounter.apart && (
          <button
            className="btn btn-sm"
            title="They meet, and tell each other what they found. Everybody gets the party's map."
            onClick={() => {
              const all = packSquares(encounter.explored ?? [], dungeon);
              setEncounter({
                ...encounter,
                mapped: Object.fromEntries(
                  encounter.combatants.flatMap((c) => (c.kind === 'character' ? [[c.rosterId, all]] : [])),
                ),
              });
            }}
          >
            They compare maps
          </button>
        )}
      </div>


      {/*
        The lines in words, because a DM narrates: "the archer cannot see
        Goblin B" is a sentence before it is a dashed line. Cover is a note
        rather than a modifier - whether that pillar counts is a ruling.
      */}
      {showSight && selected?.at && sightLines.length > 0 && (
        <p className="muted sight-report" style={{ marginTop: 8 }}>
          <b>{selected ? nameOf(selected) : ''}</b> sees{' '}
          {sightLines.filter((l) => l.visible).length
            ? sightLines
                .filter((l) => l.visible)
                .map((l) =>
                  l.cover === 'none'
                    ? l.name
                    : `${l.name} (${l.cover} cover, +${COVER_AC[l.cover]} AC)`,
                )
                .join(', ')
            : 'nobody'}
          {sightLines.some((l) => !l.visible) && (
            <>
              {' '}
              — cannot see{' '}
              {sightLines
                .filter((l) => !l.visible)
                .map((l) => l.name)
                .join(', ')}
            </>
          )}
          .
        </p>
      )}
      {showSight && !selected?.at && (
        <p className="muted" style={{ marginTop: 8 }}>
          Select somebody who is on the map to see their sight lines.
        </p>
      )}

      {!!encounter.mapLayout?.gates?.length && (
        <>
          <h4 className="panel-sub" style={{ marginTop: 16 }}>Doors</h4>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {([['Open and shut doors', {}], ['Lock doors', { lock: true }]] as const).map(([label, more]) => {
              const on = tool?.kind === 'door' && !!tool.lock === ('lock' in more);
              return (
                <button
                  key={label}
                  type="button"
                  className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    putDownTools();
                    if (!on) setTool({ kind: 'door', ...more });
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <p className="muted">Players open the unlocked ones themselves, from the square beside.</p>
        </>
      )}

      {/*
        Light, §40. The one control that matters is the first: a dungeon is
        dark, and that single field is what makes darkvision - a trait the
        Builder rates and the battle had never once read - change anything.
      */}
      <h4 className="panel-sub" style={{ marginTop: 16 }}>Light</h4>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <label className="field field-sm" style={{ margin: 0 }}>
          <span>Where no light reaches</span>
          <select
            aria-label="Ambient light"
            value={ambient}
            onChange={(e) => setEncounter(setAmbientLight(encounter, e.target.value as LightLevel))}
          >
            <option value="bright">Bright — daylight</option>
            <option value="dim">Dim — dusk, or a lit hall beyond the lamps</option>
            <option value="dark">Dark — an unlit dungeon</option>
          </select>
        </label>
        <label className="field field-sm" style={{ margin: 0 }} title="Everybody sees it on the 3D board. It changes no rolls.">
          <span>Weather, on the 3D board</span>
          <select
            aria-label="Weather"
            value={encounter.weather ?? ''}
            onChange={(e) => setEncounter({ ...encounter, weather: e.target.value || undefined })}
          >
            <option value="">None</option>
            {WEATHERS.map(({ id, label }) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {LIGHT_KINDS.map((kind) => (
          <button
            key={kind.id}
            type="button"
            className={`btn btn-sm ${tool?.kind === 'light' && tool.lightKind === kind.id ? 'btn-primary' : ''}`}
            title={kind.hint}
            aria-pressed={tool?.kind === 'light' && tool.lightKind === kind.id}
            onClick={() => {
              const same = tool?.kind === 'light' && tool.lightKind === kind.id;
              putDownTools();
              if (!same) setPlacingLight(kind.id);
            }}
          >
            {kind.label}
          </button>
        ))}
      </div>
      {tool?.kind === 'light' && (
        <p className="hint" style={{ marginTop: 0 }}>
          Click the map to put it down — Esc puts it back.
          {selected && ' Or hand it to whoever is selected, and it walks with them.'}
        </p>
      )}
      {tool?.kind === 'light' && selected && (
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <button
            className="btn btn-sm"
            onClick={() => {
              const kind = LIGHT_KINDS.find((k) => k.id === tool.lightKind);
              setPlacingLight(null);
              if (!kind) return;
              setEncounter(
                appendLog(
                  addLight(encounter, {
                    label: kind.label,
                    carriedBy: selected.id,
                    bright: kind.bright,
                    dim: kind.dim,
                    // Darkness cast on a held object is the way the spell is
                    // actually used - a pebble in a fist - and dropping this
                    // would hand somebody a light with no radius at all.
                    ...(kind.darkness ? { darkness: kind.darkness } : {}),
                  }),
                  kind.darkness
                    ? `${nameOf(selected)} carries the darkness with them.`
                    : `${nameOf(selected)} lights a ${kind.label.toLowerCase()}.`,
                ),
              );
            }}
          >
            Give it to {nameOf(selected)}
          </button>
        </div>
      )}

      {(encounter.lights ?? []).length > 0 && (
        <ul className="light-list">
          {(encounter.lights ?? []).map((light) => {
            const bearer = light.carriedBy
              ? encounter.combatants.find((c) => c.id === light.carriedBy)
              : undefined;
            return (
              <li key={light.id} className={light.out ? 'is-out' : ''}>
                <b>{light.label}</b>
                <span className="muted">
                  {' '}
                  {light.darkness ? `${light.darkness} ft sphere` : `${light.bright}/${light.dim} ft`} ·{' '}
                  {bearer
                    ? `carried by ${nameOf(bearer)}`
                    : light.at
                      ? `at ${placeShort(light.at)}`
                      : 'nowhere'}
                  {light.out ? ' · out' : ''}
                </span>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    setEncounter(
                      appendLog(
                        toggleLightOut(encounter, light.id),
                        `The ${light.label.toLowerCase()} is ${light.out ? 'lit again' : 'snuffed'}.`,
                      ),
                    )
                  }
                >
                  {light.out ? 'Light it' : 'Snuff'}
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setEncounter(removeLight(encounter, light.id))}
                  aria-label={`Remove the ${light.label}`}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}

    </Panel>
  );
}
